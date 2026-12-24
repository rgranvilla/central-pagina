// Servidor de mentira para os testes do dados.js: http local em 127.0.0.1, porta livre, só na memória. Nada de rede externa.
import http from 'node:http';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { RAIZ } from './ajuda.mjs';

/* docs: Map caminho -> {conteudo, versao, em}. Páginas de listagem de `pagina` documentos, com `proximo` = índice da próxima. */
export function servidorFalso({ pagina = 2 } = {}) {
  const docs = new Map(), pedidos = [], eventos = { fluxos: [], lista: [] }; let seq = 0;
  const comportamento = { fechaDepoisDeEnviar: true, gone: false, antesDoPut: null, putStatus: null };   // antesDoPut(caminho): outra gravação que passa na frente; putStatus: força a resposta do PUT
  const cfg = { chave: 'k' };
  const srv = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'); pedidos.push({ m: req.method, p: u.pathname + u.search, h: req.headers });
    const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, Idempotency-Key, Last-Event-ID, Accept', 'Access-Control-Allow-Methods': 'GET, PUT, POST, OPTIONS' };   // para a página de um roteiro de navegador, noutra porta
    if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }
    const json = (s, o) => { res.writeHead(s, { 'Content-Type': 'application/json', ...CORS }); res.end(JSON.stringify(o)); };
    if (req.headers.authorization !== `Bearer ${cfg.chave}`) return json(401, { erro: 'chave' });
    if (u.pathname === '/v1/eventos') {
      if (comportamento.gone) return json(410, { erro: 'ponto_perdido' });
      const desde = Number(req.headers['last-event-id'] ?? -1); eventos.fluxos.push({ desde });
      res.writeHead(200, { 'Content-Type': 'text/event-stream', ...CORS });
      for (const e of eventos.lista.filter(e => e.id > desde)) res.write(`id: ${e.id}\ndata: ${JSON.stringify({ caminho: e.caminho })}\n\n`);
      if (comportamento.fechaDepoisDeEnviar) res.end(); else req.on('close', () => res.end());
      return;
    }
    if (u.pathname === '/v1/docs' && req.method === 'GET') {
      const pre = u.searchParams.get('prefixo') || '', todos = [...docs.entries()].filter(([c]) => c.startsWith(pre)).sort(([a], [b]) => a < b ? -1 : 1);
      const ini = Number(u.searchParams.get('cursor') || 0), fatia = todos.slice(ini, ini + pagina);
      return json(200, { seq, docs: fatia.map(([caminho, d]) => ({ caminho, ...d })), proximo: ini + pagina < todos.length ? String(ini + pagina) : null });
    }
    const m = /^\/v1\/docs\/(.+)$/.exec(u.pathname);
    if (m) {
      const c = decodeURIComponent(m[1]).split('/').map(decodeURIComponent).join('/');
      const d = () => docs.get(c);
      if (req.method === 'GET') return d() ? json(200, { caminho: c, ...d() }) : json(404, { erro: 'nao_existe' });
      if (false) return d ? json(200, { caminho: c, ...d }) : json(404, { erro: 'nao_existe' });
      if (req.method === 'PUT') {
        let b = ''; for await (const x of req) b += x; const { conteudo, versao_esperada } = JSON.parse(b);
        if (comportamento.putStatus) return json(comportamento.putStatus, { erro: 'forcado' });
        const f = comportamento.antesDoPut; if (f) { comportamento.antesDoPut = null; f(c); }
        const d0 = d();
        if ((d0 ? d0.versao : null) !== versao_esperada) return json(409, { erro: 'versao' });
        const nv = (d0?.versao ?? 0) + 1; docs.set(c, { conteudo, versao: nv, em: new Date().toISOString() }); seq++;
        return json(200, { versao: nv, seq, autor: 'teste' });
      }
    }
    json(404, { erro: 'rota' });
  });
  return {
    docs, pedidos, eventos, comportamento, cfg,
    poe(caminho, conteudo, versao = 1) { docs.set(caminho, { conteudo, versao, em: new Date().toISOString() }); seq++; return seq; },
    evento(caminho) { const id = ++seq; eventos.lista.push({ id, caminho }); return id; },
    abrir: () => new Promise(r => srv.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${srv.address().port}`))),
    fechar: () => new Promise(r => { srv.closeAllConnections?.(); srv.close(() => r()); }),
  };
}

/* carrega dados.js num contexto isolado, apontado para o servidor falso */
export function carregarDados(endereco, chave = 'k') {
  const mem = new Map(), localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
  localStorage.setItem('central.servidor.endereco', endereco); localStorage.setItem('central.servidor.chave', chave);
  const ctx = vm.createContext({
    localStorage, location: new URL(endereco), navigator: {}, addEventListener() {}, console, fetch, AbortController, AbortSignal, TextDecoder, Blob, URL, performance,
    setTimeout, clearTimeout, Date, Math, JSON, Promise, encodeURIComponent, Set, Map, Object, Array, Number, String, Error, RegExp,
  });
  vm.runInContext(fs.readFileSync(process.env.CENTRAL_DADOS_JS || path.join(RAIZ, 'dados.js'), 'utf8')   // CENTRAL_DADOS_JS: só para provar que o teste pega um defeito reintroduzido
    + '\n;globalThis.Dados = Dados;', ctx, { filename: 'dados.js' });
  return ctx.Dados;
}
