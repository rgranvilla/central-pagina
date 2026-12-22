'use strict';
/* Leitura e gravação no repositório privado. A página grava em respostas/, conversa/, vista.json e projetos.json;
   as sessões gravam em estado/, painel/, pesquisas/ e lidas/. frentes/ é dos dois: a página só muda o `fim` (concluir e
   reabrir), sempre com o sha lido na hora, e repete se outra gravação passar na frente. */
const Dados = (() => {
  // No GitHub Pages o dono do repositório é o primeiro nome do endereço; em outro endereço (o servidor próprio) é fixo.
  const DONO = location.hostname.endsWith('.github.io') ? location.hostname.split('.')[0] : 'rgranvilla', REPO = 'central', RAMO = 'dados';
  const CHAVE = 'central.chave', SAIDA = 'central.saida', VISTA = 'central.vista', DESFAZER = 10000;
  const API = 'https://api.github.com';

  /* Limite de leituras do GitHub: a hora de volta só vem do cabeçalho (X-RateLimit-Reset em segundos, ou Retry-After).
     Se o navegador não deixar ler, `volta` fica nulo e a página diz que não sabe; nunca inventa hora. */
  let ultimoLimite = null;
  const lerLimite = r => {
    const rest = r.headers.get('x-ratelimit-remaining'), reset = r.headers.get('x-ratelimit-reset');
    if (rest !== null && reset !== null) ultimoLimite = { restante: +rest, volta: +reset * 1000, em: Date.now() };
  };
  function limiteDe(r) {
    const ra = r.headers.get('retry-after'), rest = r.headers.get('x-ratelimit-remaining'), reset = r.headers.get('x-ratelimit-reset');
    if (r.status !== 429 && r.status !== 403) return {};
    if (ra && +ra >= 0) return { limite: true, volta: Date.now() + +ra * 1000 };
    if (rest === '0' && reset) return { limite: true, volta: +reset * 1000 };
    return r.status === 429 ? { limite: true, volta: ultimoLimite && ultimoLimite.restante <= 0 && ultimoLimite.volta > Date.now() ? ultimoLimite.volta : null } : {};
  }
  async function pedir(url, opcoes = {}) {
    const r = await fetch(API + url, {
      ...opcoes, cache: 'no-store', signal: AbortSignal.timeout(20000),
      headers: { Authorization: `Bearer ${localStorage.getItem(CHAVE)}`, Accept: 'application/vnd.github+json' },
    });
    lerLimite(r);
    if (!r.ok) throw Object.assign(new Error(`GitHub ${r.status}`), { status: r.status, ...limiteDe(r) });
    // resposta 200 cortada no caminho: é falha de rede (a leitura seguinte repete), não erro da página
    try { return await r.json(); } catch { throw Object.assign(new Error('GitHub: resposta cortada'), { status: 502 }); }
  }
  async function graphql(query) {
    const r = await pedir('/graphql', { method: 'POST', body: JSON.stringify({ query }) });
    if (!r.data || !r.data.repository) {
      // Só é falta de acesso quando o GitHub diz isso. Consulta que estourou o tempo também volta 200 sem dados:
      // tratar como 404 apagava a chave na primeira leitura. Qualquer outro erro é de rede e a leitura repete.
      const tipos = (r.errors || []).map(e => e.type);
      const semAcesso = tipos.some(t => t === 'NOT_FOUND' || t === 'FORBIDDEN') || (r.data && r.data.repository === null && !tipos.length);
      throw Object.assign(new Error(semAcesso ? 'sem acesso' : 'GitHub: consulta sem resposta'), { status: tipos.includes('RATE_LIMITED') ? 429 : semAcesso ? 404 : 502, ...(tipos.includes('RATE_LIMITED') ? { limite: true, volta: ultimoLimite && ultimoLimite.volta > Date.now() ? ultimoLimite.volta : null } : {}) });
    }
    return r.data.repository;
  }
  const b64 = t => { let s = ''; for (const c of new TextEncoder().encode(t)) s += String.fromCharCode(c); return btoa(s); };
  const json = (t, padrao) => { try { return JSON.parse(t) ?? padrao; } catch { return padrao; } };
  const semJson = n => n.replace(/\.json$/, '');

  const repo = corpo => `{repository(owner:${JSON.stringify(DONO)},name:"${REPO}"){${corpo}}}`;
  const versao = async () => (await graphql(repo(`ref(qualifiedName:"refs/heads/${RAMO}"){target{oid}}`))).ref?.target.oid;

  /* A conversa vem em duas etapas: os nomes de todas as mensagens e, só das últimas, o texto que ainda não foi lido
     (guardado pelo oid, que não muda). Ler o texto de todas numa consulta só passou a estourar o tempo do GitHub (504). */
  /* o que a pessoa lê quando o servidor recusa uma mensagem (o texto técnico vai à parte, para o tooltip) */
  function motivoRecusa(e) {
    const tecnico = e.detalhe || `erro ${e.status}`;
    if (e.status === 507) return { motivo: 'O servidor está sem espaço. Esta mensagem não foi enviada.', tecnico };
    if (e.status === 403) {
      const quem = /gravado por ([\w-]+)/.exec(e.detalhe || '')?.[1];
      return { motivo: quem ? `O servidor recusou esta mensagem: ela pertence ao ${quem[0].toUpperCase() + quem.slice(1)}.` : 'O servidor recusou esta mensagem.', tecnico };
    }
    return { motivo: 'O servidor recusou o texto desta mensagem.', tecnico };
  }
  /* ordem da conversa: pela hora do servidor quando a fala veio dele (a sessão escolhe o id, não a hora do servidor) */
  const ordem = (id, m) => `${m.srvEm || m.em || ''} ${id}`;
  const FALAS = 150, POR_PEDIDO = 50, lidos = new Map();
  async function falas(entradas) {
    const ultimas = [...entradas].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)).slice(-FALAS);
    const faltam = ultimas.filter(e => e.oid && !lidos.has(e.oid));
    for (let i = 0; i < faltam.length; i += POR_PEDIDO) {
      const lote = faltam.slice(i, i + POR_PEDIDO);
      const r = await graphql(repo(lote.map((e, n) => `a${n}:object(oid:"${e.oid}"){... on Blob{text}}`).join(' ')));
      lote.forEach((e, n) => lidos.set(e.oid, json(r[`a${n}`]?.text, null)));
    }
    return ultimas.map(e => [semJson(e.name), lidos.get(e.oid)]).filter(e => e[1]);
  }

  async function tudo() {
    const texto = '... on Blob{text}', pasta = dentro => `... on Tree{entries{name object{${dentro}}}}`;
    const o = (nome, caminho, dentro) => `${nome}:object(expression:"${RAMO}:${caminho}"){${dentro}}`;
    const dois = pasta(pasta(texto));
    const r = await graphql(repo([
      `ref(qualifiedName:"refs/heads/${RAMO}"){target{oid}}`,
      o('projetos', 'projetos.json', 'oid ' + texto), o('frentes', 'frentes', pasta(texto)),
      o('vista', 'vista.json', texto), o('topicos', 'topicos', pasta(texto)),
      o('estado', 'estado', dois), o('painel', 'painel', dois), o('respostas', 'respostas', dois), o('pesquisas', 'pesquisas', dois),
      o('lidas', 'lidas', pasta('... on Tree{entries{name}}')), o('conversa', 'conversa', pasta('... on Tree{entries{name oid}}')), o('audio', 'audio', pasta('... on Tree{entries{name}}')),
    ].join(' ')));
    const arquivos = t => (t?.entries || []).map(e => [semJson(e.name), json(e.object?.text, null)]).filter(e => e[1]);
    const conversa = {};
    for (const e of r.conversa?.entries || []) conversa[semJson(e.name)] = await falas(e.object?.entries || []);
    const porProjeto = (t, f) => Object.fromEntries((t?.entries || []).map(e => [semJson(e.name), f(e.object)]));
    const d = {
      versao: r.ref?.target.oid, projetos: json(r.projetos?.text, []), projetosOid: r.projetos?.oid,
      marcas: json(r.vista?.text, {}).marcas || [],
      frentes: porProjeto(r.frentes, x => json(x?.text, [])), topicos: porProjeto(r.topicos, x => json(x?.text, [])),
      estado: porProjeto(r.estado, arquivos), painel: porProjeto(r.painel, x => Object.fromEntries(arquivos(x))),
      respostas: porProjeto(r.respostas, arquivos), pesquisas: porProjeto(r.pesquisas, arquivos), conversa,
      audio: porProjeto(r.audio, x => (x?.entries || []).map(e => e.name)),
      lidas: porProjeto(r.lidas, x => new Set((x?.entries || []).map(e => semJson(e.name)))),
    };
    await Srv.garantir();   // sem servidor configurado, não faz nada; com ele fora do ar, segue só com o GitHub
    return Srv.sobre(d);
  }

  async function arquivo(caminho, tipo) {
    const r = await fetch(`${API}/repos/${DONO}/${REPO}/contents/${caminho.split('/').map(encodeURIComponent).join('/')}?ref=${RAMO}`, {
      cache: 'force-cache', headers: { Authorization: `Bearer ${localStorage.getItem(CHAVE)}`, Accept: 'application/vnd.github.raw' } });
    if (!r.ok) throw Object.assign(new Error(`GitHub ${r.status}`), { status: r.status, ...limiteDe(r) });
    return new Blob([await r.arrayBuffer()], { type: tipo || r.headers.get('content-type') || '' });
  }
  const audio = (projeto, nome) => arquivo(`audio/${projeto}/${nome}`, 'audio/mp4');
  /* anexo da conversa: sobe na hora (não fica na caixa de saída, que mora no localStorage) */
  async function anexar(caminho, file) {
    const b64 = await new Promise((ok, erro) => { const f = new FileReader(); f.onload = () => ok(f.result.split(',')[1]); f.onerror = erro; f.readAsDataURL(file); });
    await pedir(`/repos/${DONO}/${REPO}/contents/${caminho.split('/').map(encodeURIComponent).join('/')}`, {
      method: 'PUT', body: JSON.stringify({ message: `anexo ${caminho}`, branch: RAMO, content: b64 }) });
  }
  const gravar = (caminho, conteudo, mensagem, extra = {}) => pedir(`/repos/${DONO}/${REPO}/contents/${caminho}`, {
    method: 'PUT', ...(extra.keepalive ? { keepalive: true } : {}),
    body: JSON.stringify({ message: mensagem, branch: RAMO, content: b64(JSON.stringify(conteudo)), ...(extra.sha ? { sha: extra.sha } : {}) }),
  });

  /* ---------- Transporte do servidor (só conversa/, respostas/ e lidas/) ----------
     Ligado só quando há endereço e chave do servidor neste aparelho; sem eles, nada daqui roda e a página fala só com o
     GitHub. Carga inicial por GET /v1/docs?prefixo=, depois o fluxo GET /v1/eventos lido com fetch (a chave vai no
     cabeçalho, nunca na URL; por isso não é EventSource). O evento só traz o caminho: o documento é buscado em seguida. */
  const SRV_END = 'central.servidor.endereco', SRV_CHAVE = 'central.servidor.chave', SRV_DESDE = 'central.servidor.desde';
  const Srv = (() => {
    const PASTAS = ['conversa', 'respostas', 'lidas'], VIDA = 60000;   // sem sinal por ~60 s: reconecta (o servidor manda um a cada 25 s)
    const vazio = () => ({ conversa: {}, respostas: {}, lidas: {} });
    let pausaAte = 0, pausaMostra = 0, docs = vazio(), seq = null, carregando = null, primeira = Promise.resolve(), lider = false, esperaLock = null, aviso = '', ciclo = 0, ctl = null, falhas = 0, conexao = 'desligado', aoEvento = () => {}, aoConexao = () => {};
    /* Aberta a partir do próprio servidor (https que não é do GitHub Pages, ou a máquina local), o endereço é "esta mesma origem" e só falta a chave.
       No GitHub Pages nada muda: o endereço continua sendo digitado. */
    const mesmaOrigem = () => (location.protocol === 'https:' && !/\.github\.io$/.test(location.hostname)) || /^(127\.0\.0\.1|localhost)$/.test(location.hostname) ? location.origin : '';
    const endereco = () => localStorage.getItem(SRV_END) || mesmaOrigem(), chave = () => localStorage.getItem(SRV_CHAVE);
    const ativo = () => !!(endereco() && chave());
    const normalizar = t => { try { const u = new URL(t.trim()); return /^https?:$/.test(u.protocol) ? u.origin : null; } catch { return null; } };
    /* várias abas do dono: só uma mantém o fluxo (Web Locks); ela repassa o que lê às outras por BroadcastChannel.
       O servidor aceita 3 fluxos por chave. Sem Web Locks cada aba abre o seu e, no 429, espera sem mostrar "sem conexão". */
    const canal = typeof BroadcastChannel === 'function' ? new BroadcastChannel('central-servidor') : null;
    const mudou = c => { if (c !== conexao) { conexao = c; aoConexao(c); if (lider) canal?.postMessage({ t: 'conexao', c }); } };
    const dormir = ms => new Promise(r => setTimeout(r, ms));

    async function pedir(caminho, opcoes = {}) {
      const { corpo, cabecalhos, ...resto } = opcoes;
      const r = await fetch(endereco() + caminho, {
        cache: 'no-store', signal: AbortSignal.timeout(20000), ...resto, ...(corpo !== undefined ? { body: JSON.stringify(corpo) } : {}),
        headers: { Authorization: `Bearer ${chave()}`, Accept: 'application/json', ...(corpo !== undefined ? { 'Content-Type': 'application/json' } : {}), ...cabecalhos },
      });
      if (!r.ok) { const c = await r.json().catch(() => null); throw Object.assign(new Error(`servidor ${r.status}`), { status: r.status, detalhe: c?.detalhe, erro: c?.erro }); }
      try { return await r.json(); } catch { throw Object.assign(new Error('servidor: resposta cortada'), { status: 502 }); }
    }
    /* O servidor admite 2 leituras ao mesmo tempo por chave (e as abas do dono dividem esse limite): aqui uma por vez, e no
       429 `leituras` espera e repete, sem alarme. */
    let serie = Promise.resolve();
    async function lerComEspera(caminho) {
      for (let t = 0; ; t++) {
        try { return await pedir(caminho); }
        catch (e) { if (e.status === 429 && e.erro === 'leituras' && t < 40) { await dormir(2000 + Math.random() * 1000); continue; } throw e; }
      }
    }
    const ler = caminho => { const r = serie.then(() => lerComEspera(caminho)); serie = r.catch(() => {}); return r; };
    /* guarda o conteúdo e a hora `em` do servidor (a hora do cliente e o id são dela e não valem para ordenar nem para podar) */
    function guardar(doc, onde = docs) {
      const [pasta, proj, a, b, ...resto] = doc.caminho.split('/');
      if (!PASTAS.includes(pasta) || resto.length) return false;
      const id = pasta === 'lidas' ? b : a;   // lidas/PROJETO/NOME/ID (o NOME é de quem leu); as outras: PASTA/PROJETO/ID
      if (!proj || !id || (pasta !== 'lidas' && b !== undefined)) return false;
      ((onde[pasta][proj] ??= {}))[id] = { c: doc.conteudo, em: doc.em }; return true;
    }
    /* Carga paginada: segue `proximo` até o fim (mesmo prefixo, `cursor=`), por pasta e em paralelo. `primeira` resolve quando
       a primeira página de cada pasta chegou: a página já desenha a conversa e as páginas seguintes entram conforme chegam. */
    function carregar() {
      let abrir; primeira = new Promise(r => { abrir = r; });
      return (async () => {
        try {
          const est = PASTAS.map(p => ({ p, cursor: null, seq: null }));
          const pagina = async e => {
            const r = await ler(`/v1/docs?prefixo=${e.p}/${e.cursor ? '&cursor=' + encodeURIComponent(e.cursor) : ''}`);
            e.seq ??= r.seq ?? 0; (r.docs || []).forEach(d => guardar(d)); e.cursor = r.proximo || null;   // todas as páginas trazem o seq da primeira; repetido é inofensivo
          };
          for (const e of est) await pagina(e);   // primeiro a 1ª página de cada pasta: a tela já abre
          abrir();
          for (const e of est) while (e.cursor) { await pagina(e); aoEvento(); }
          seq = Math.min(...est.map(e => e.seq));   // o menor: o que mudou entre uma leitura e outra volta pelo fluxo (aplicar repetido não custa nada)
        } finally { abrir(); }
      })();
    }
    const iniciarCarga = () => (carregando ??= carregar().finally(() => { carregando = null; }));
    const garantir = async () => {
      if (!ativo() || seq !== null) return;
      iniciarCarga().catch(() => { /* o ciclo do fluxo tenta de novo */ }); await primeira;
    };
    /* sobrepõe o que veio do servidor ao que veio do GitHub: união por id, o servidor vale em caso de igualdade */
    const SETE_DIAS = 7 * 86400000;
    function sobre(d) {
      if (!ativo()) return d;
      const corte = Date.now() - SETE_DIAS;
      for (const [proj, m] of Object.entries(docs.lidas)) d.lidas[proj] = new Set([...(d.lidas[proj] || []), ...Object.keys(m)]);
      for (const pasta of ['conversa', 'respostas']) for (const [proj, m] of Object.entries(docs[pasta])) {
        // o servidor poda a fala com mais de 7 dias e não avisa: a página também larga o que passou disso (pela hora do servidor)
        if (pasta === 'conversa') for (const id in m) if (Date.parse(m[id].em) < corte) delete m[id];
        const novos = Object.entries(m).map(([id, x]) => [id, { ...x.c, srvEm: x.em }]);
        const antes = (d[pasta][proj] || []).filter(([id]) => !(id in m));
        d[pasta][proj] = [...antes, ...novos].sort((a, b) => ordem(a[0], a[1]) < ordem(b[0], b[1]) ? -1 : 1).slice(pasta === 'conversa' ? -FALAS : 0);
      }
      return d;
    }
    /* lê o fluxo até ele acabar ou ficar mudo; aplica os eventos de cada pedaço juntos e só então avança o Last-Event-ID */
    async function fluxo(ac, meu) {
      const r = await fetch(endereco() + '/v1/eventos', {
        cache: 'no-store', signal: ac.signal,
        headers: { Authorization: `Bearer ${chave()}`, Accept: 'text/event-stream', ...(seq !== null ? { 'Last-Event-ID': String(seq) } : {}) } });
      if (!r.ok) throw Object.assign(new Error(`servidor ${r.status}`), { status: r.status });
      const leitor = r.body.getReader(), dec = new TextDecoder();
      let resto = '', vivo, primeiro = true;
      const armar = () => { clearTimeout(vivo); vivo = setTimeout(() => ac.abort(), VIDA); };
      armar();
      try {
        for (;;) {
          const { done, value } = await leitor.read();
          if (done) return;
          armar();
          if (primeiro) { primeiro = false; falhas = 0; mudou('ok'); }
          resto += dec.decode(value, { stream: true }).replace(/\r\n?/g, '\n');
          const blocos = resto.split('\n\n'); resto = blocos.pop();
          const evs = [];
          for (const b of blocos) {
            let id = null, dado = '';
            for (const l of b.split('\n')) { if (l.startsWith('id:')) id = parseInt(l.slice(3), 10); else if (l.startsWith('data:')) dado += l.slice(5).trim(); }
            if (id === null || !dado) continue;   // comentário (sinal de vida) ou bloco sem evento
            try { evs.push({ id, ...JSON.parse(dado) }); } catch { /* evento ilegível: o servidor reenvia depois da reconexão */ }
          }
          if (!evs.length) continue;
          const caminhos = [...new Set(evs.map(e => e.caminho).filter(c => PASTAS.includes(c?.split('/')[0])))];
          const lidos = []; for (const c of caminhos) lidos.push(await ler(`/v1/docs/${c.split('/').map(encodeURIComponent).join('/')}`).catch(e => { if (e.status === 404) return null; throw e; }));
          if (meu !== ciclo) return;
          let novo = false; lidos.forEach(x => { if (x && guardar(x)) novo = true; });
          seq = Math.max(seq ?? 0, ...evs.map(e => e.id));
          if (novo) { aoEvento(); canal?.postMessage({ t: 'docs', docs: lidos.filter(Boolean), seq }); }
        }
      } finally { clearTimeout(vivo); }
    }
    let acordar = null;
    /* "Tentar agora": interrompe a espera do recuo (e um fluxo pendurado) e tenta já; com a chave recusada não adianta */
    function tentar() { if (conexao === 'chave' || !ativo()) return; acordar?.(); if (conexao !== 'ok') ctl?.abort(); }
    async function manter(meu) {
      let recuo = 1000;
      while (meu === ciclo && ativo()) {
        ctl = new AbortController(); const inicio = Date.now();
        try {
          if (seq === null) { await iniciarCarga(); aoEvento(); }
          if (!navigator.locks) await fluxo(ctl, meu);
          else {
            esperaLock = new AbortController(); if (conexao === 'ligando') mudou('ok');   // aba seguidora: o que a líder lê chega pelo canal
            await navigator.locks.request('central-fluxo', { signal: esperaLock.signal }, async () => {
              lider = true; if (conexao === 'ok') canal?.postMessage({ t: 'conexao', c: 'ok' });
              try { await fluxo(ctl, meu); } finally { lider = false; }
            });
          }
        } catch (e) {
          if (meu !== ciclo) return;
          if (e.status === 401 || e.status === 403) { aviso = e.status === 403 && e.detalhe ? e.detalhe : ''; mudou('chave'); return; }   // chave recusada: não adianta insistir
          if (e.status === 429) { await dormir(15000 + Math.random() * 5000); continue; }   // fluxos demais para esta chave: espera, sem alarme
          if (e.status === 410) seq = null;                                       // o servidor não guarda mais esse ponto: recarrega tudo
        }
        if (meu !== ciclo) return;
        if (Date.now() - inicio > 10000) recuo = 1000;
        falhas++; mudou(falhas >= 3 ? 'caiu' : 'reconectando');
        await Promise.race([dormir(recuo * (0.75 + Math.random() * 0.5)), new Promise(r => { acordar = r; })]); acordar = null; recuo = Math.min(recuo * 2, 30000);
      }
    }
    if (canal) canal.onmessage = ({ data: m }) => {
      if (lider) return;
      if (m.t === 'conexao') { if (conexao !== m.c && ativo()) { conexao = m.c; aoConexao(m.c); } }
      else if (m.t === 'docs' && ativo()) {
        let novo = false; m.docs.forEach(d => { if (guardar(d)) novo = true; });
        if (seq !== null) seq = Math.max(seq, m.seq ?? 0);
        if (novo) aoEvento();
      }
    };
    function ligar() {
      parar(); if (!ativo()) return;
      falhas = 0; aviso = ''; mudou('ligando'); manter(++ciclo);
    }
    function parar() { ciclo++; ctl?.abort(); esperaLock?.abort(); ctl = esperaLock = null; docs = vazio(); seq = null; carregando = null; aviso = ''; mudou('desligado'); }
    /* grava um documento novo, com a chave de idempotência do item da caixa de saída (o mesmo envio repetido não duplica) */
    async function gravar(caminho, conteudo, idem, keepalive) {
      try {
        const r = await pedir(`/v1/docs/${caminho}`, { method: 'PUT', corpo: { conteudo, versao_esperada: null }, cabecalhos: { 'Idempotency-Key': idem }, ...(keepalive ? { keepalive: true } : {}) });
        if (pausaAte) { pausaAte = 0; aoConexao(conexao); }
        return r;
      } catch (e) {
        if (e.status === 409) return null;   // já chegou numa tentativa anterior
        if (e.status === 410) return { podado: true };   // `podado`: já foi entregue e depois podada; sai da fila
        if (e.status === 429 && e.erro === 'limite_diario') {
          const d = new Date(); pausaMostra = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0); pausaAte = pausaMostra + 60000;   // zera à meia-noite UTC; a página mostra a hora local
          aoConexao(conexao); throw Object.assign(e, { pausa: true });
        }
        throw e;
      }
    }
    /* testa endereço e chave antes de guardar: devolve null se está tudo certo, ou a frase para a pessoa */
    let ultimoTesteMs = 0;
    async function testar(end, ch) {
      const e = normalizar(end || mesmaOrigem()); if (!e) return 'Confira o endereço (começa com https://).'; if (!(ch || '').trim()) return 'Falta a chave.';
      const t0 = performance.now();
      try {
        const r = await fetch(e + '/v1/docs/vista', { cache: 'no-store', signal: AbortSignal.timeout(10000), headers: { Authorization: `Bearer ${ch.trim()}` } });
        if (r.ok || r.status === 404) { ultimoTesteMs = Math.round(performance.now() - t0); return null; }
        return r.status === 401 ? 'A chave não vale.' : r.status === 403 ? 'Essa chave não tem permissão.' : r.status === 429 ? 'Muitas tentativas. Tente de novo em instantes.' : 'O servidor não aceitou. Tente de novo.';
      } catch { return 'Não consegui falar com o servidor.'; }
    }
    const configurar = (end, ch) => { const e = normalizar(end || mesmaOrigem()); if (!e || !(ch || '').trim()) return false; localStorage.setItem(SRV_END, e); localStorage.setItem(SRV_CHAVE, ch.trim()); localStorage.setItem(SRV_DESDE, new Date().toISOString()); ligar(); return true; };
    const esquecer = () => { localStorage.removeItem(SRV_END); localStorage.removeItem(SRV_CHAVE); localStorage.removeItem(SRV_DESDE); parar(); };
    return { ativo, endereco, mesmaOrigem, tentar, testeMs: () => ultimoTesteMs, garantir, sobre, ligar, gravar, configurar, esquecer, conexao: () => ativo() ? conexao : null, pausado: () => ativo() && Date.now() < pausaAte, pausaAte: () => pausaAte, pausaHora: () => pausaMostra, desde: () => localStorage.getItem(SRV_DESDE), testar, aviso: () => ativo() ? aviso : '',
      aoEvento: f => { aoEvento = f; }, aoConexao: f => { aoConexao = f; } };
  })();

  /* Caixa de saída: fica no aparelho até o GitHub confirmar. Fechar a página não perde nada. */
  const saida = () => json(localStorage.getItem(SAIDA), []);
  const guardar = v => localStorage.setItem(SAIDA, JSON.stringify(v));
  let enviando = false, aoMudar = () => {}, espera = 0, conflito = () => null;   // conflito(item): a página diz se o cartão mudou desde que a resposta foi escrita  // espera: intervalo da próxima tentativa depois de uma falha (4 s, 8 s… até 60 s)
  function por(projeto, evento, extra = {}) {
    const agora = Date.now(), id = `${agora}-${Math.random().toString(36).slice(2, 6)}`;
    const item = { id, projeto, ate: agora + DESFAZER, ...extra, evento: { ...evento, em: new Date(agora).toISOString() } };
    guardar([...saida(), item]);
    setTimeout(() => enviar(), DESFAZER + 50);
    return item;
  }
  const tirar = id => { const v = saida(), ok = v.some(i => i.id === id && !i.indo); if (ok) guardar(v.filter(i => i.id !== id)); return ok; };
  const trocar = (id, campos) => guardar(saida().map(i => i.id === id ? { ...i, ...campos } : i));
  async function enviar(jaja = false) {
    if (enviando || !localStorage.getItem(CHAVE) || Srv.pausado()) return;
    enviando = true;
    let mudou = false;
    try {
      for (const { id } of saida()) {
        const i = saida().find(x => x.id === id);
        if (!i || i.foi || i.recusado || i.conflito || (!jaja && i.ate > Date.now())) continue;
        if (i.evento.tipo === 'resposta' && i.falhouEm) {   // resposta que ficou na fila: confere se outra sessão mexeu no cartão antes de gravar
          const c = conflito(i);
          if (c === 'esperar') continue;   // a leitura mais nova ainda não chegou; a próxima tentativa confere
          if (c) { trocar(id, { indo: false, conflito: c }); mudou = true; continue; }
        }
        trocar(id, { indo: true });
        for (let t = 0; ; t++) {
          try {
            const pasta = i.evento.tipo === 'conversa' ? 'conversa' : 'respostas';
            const { tipo, ...fala } = i.evento;
            if (Srv.ativo()) {
              // o servidor define o autor pela chave: `de` não é enviado; a mesma chave de idempotência a cada tentativa
              const { de, ...semDe } = pasta === 'conversa' ? fala : i.evento;
              const g = await Srv.gravar(`${pasta}/${i.projeto}/${i.id}`, semDe, i.id, jaja);
              if (g?.podado) guardar(saida().filter(x => x.id !== id));   // entregue e já podada: não fica na fila
            } else await gravar(`${pasta}/${i.projeto}/${i.id}.json`, pasta === 'conversa' ? fala : i.evento, `${pasta} ${i.projeto}/${i.id}`, { keepalive: jaja });
            break;
          } catch (e) {
            if ([403, 422, 507].includes(e.status) && Srv.ativo()) { trocar(id, { indo: false, falhou: true, recusado: true, ...motivoRecusa(e) }); break; }   // o servidor recusou o texto: não repete
            if (e.status === 422) break;               // já tinha chegado
            if (e.status === 409 && t < 8) { await new Promise(r => setTimeout(r, 600 * (t + 1) + Math.random() * 400)); continue; }  // outra gravação ao mesmo tempo
            trocar(id, { indo: false, falhou: true, falhouEm: Date.now() }); throw e;
          }
        }
        // `foi` mantém a resposta na tela até a próxima leitura trazê-la do GitHub
        if (!saida().find(x => x.id === id)?.recusado) trocar(id, { foi: true });
        mudou = true;
      }
      espera = 0;
    } catch (e) {
      mudou = true; espera = e?.pausa ? Math.max(60000, Srv.pausaAte() - Date.now()) : Math.min(60000, espera ? espera * 2 : 4000);
      setTimeout(() => enviar(), espera);   // não espera a próxima leitura: tenta de novo sozinha
    } finally { enviando = false; if (mudou) aoMudar(); }
  }
  const descartar = id => { guardar(saida().filter(i => i.id !== id)); aoMudar(); };
  const limpar = d => guardar(saida().filter(i => ![...(d.respostas[i.projeto] || []), ...(d.conversa[i.projeto] || [])].some(([id]) => id === i.id)));

  /* Marcas das frentes ("fora:projeto/frente", "prioridade:projeto/frente"). Ficam no aparelho até o GitHub confirmar. */
  const mudancas = () => json(localStorage.getItem(VISTA), {});
  const aplicar = (lista, m) => [...new Set([...lista.filter(k => m[k] !== false), ...Object.keys(m).filter(k => m[k])])].sort();
  const marcas = d => new Set(aplicar(d.marcas, mudancas()));
  let relogio, gravandoVista = false;
  function marcar(k, sim) {
    localStorage.setItem(VISTA, JSON.stringify({ ...mudancas(), [k]: sim }));
    clearTimeout(relogio); relogio = setTimeout(() => gravarVista(), 1500);
  }
  async function gravarVista(keepalive) {
    const m = mudancas(); if (gravandoVista || !Object.keys(m).length || !localStorage.getItem(CHAVE)) return;
    gravandoVista = true;
    try {
      let atual = {}, sha;
      try { const a = await pedir(`/repos/${DONO}/${REPO}/contents/vista.json?ref=${RAMO}`); sha = a.sha; atual = JSON.parse(atob(a.content.replace(/\s/g, ''))); } catch (e) { if (e.status !== 404) throw e; }
      await gravar('vista.json', { marcas: aplicar(atual.marcas || [], m) }, 'marcas das frentes', { sha, keepalive });
      const agora = mudancas(); for (const k in m) if (agora[k] === m[k]) delete agora[k];
      localStorage.setItem(VISTA, JSON.stringify(agora)); aoMudar();
    } catch { /* fica guardado; a próxima leitura tenta de novo */ } finally { gravandoVista = false; }
  }

  /* concluir (fim = {em, feito, ficou}) ou reabrir (fim = null) uma frente */
  async function concluirFrente(projeto, id, fim) {
    const caminho = `frentes/${projeto}.json`;
    for (let t = 0; ; t++) {
      const a = await pedir(`/repos/${DONO}/${REPO}/contents/${caminho}?ref=${RAMO}`);
      const v = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(a.content.replace(/\s/g, '')), c => c.charCodeAt(0))));
      const f = v.find(x => x.id === id); if (!f) throw new Error('frente não existe');
      if (fim) f.fim = fim; else delete f.fim;
      try { await gravar(caminho, v, `${fim ? 'concluída' : 'reaberta'} ${projeto}/${id}`, { sha: a.sha }); return; }
      catch (e) { if (![409, 422].includes(e.status) || t >= 4) throw e; await new Promise(r => setTimeout(r, 600 * (t + 1))); }
    }
  }

  async function novoProjeto(id, nome) {
    const atual = await tudo();
    await gravar('projetos.json', [...atual.projetos, { id, nome }], `projeto ${id}`, { sha: atual.projetosOid });
  }
  return { CHAVE, servidor: Srv, ordem, descartar, versao, tudo, audio, arquivo, anexar, por, tirar, enviar, saida, limpar, marcas, marcar, gravarVista, concluirFrente, novoProjeto, aoMudar: f => { aoMudar = f; }, aoConferir: f => { conflito = f; }, marcarItem: trocar };
})();
