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
    if (Srv.ativo()) { await Srv.garantir(); return Srv.sobre({}); }   // ligado, a página lê só do servidor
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
    return d;
  }

  async function arquivo(caminho, tipo) {
    if (Srv.ativo() && /^anexos\//.test(caminho)) {
      try { return await Srv.baixar(caminho, tipo); }
      catch (e) { if (e.status !== 404 || !localStorage.getItem(CHAVE)) throw e; }   // anexo antigo, que ficou no GitHub
    }
    const r = await fetch(`${API}/repos/${DONO}/${REPO}/contents/${caminho.split('/').map(encodeURIComponent).join('/')}?ref=${RAMO}`, {
      cache: 'force-cache', headers: { Authorization: `Bearer ${localStorage.getItem(CHAVE)}`, Accept: 'application/vnd.github.raw' } });
    if (!r.ok) throw Object.assign(new Error(`GitHub ${r.status}`), { status: r.status, ...limiteDe(r) });
    return new Blob([await r.arrayBuffer()], { type: tipo || r.headers.get('content-type') || '' });
  }
  const audio = (projeto, nome) => arquivo(`audio/${projeto}/${nome}`, 'audio/mp4');
  /* anexo da conversa: sobe na hora (não fica na caixa de saída, que mora no localStorage). Devolve o que vai na mensagem.
     Ligado o servidor, ele dá o nome do arquivo guardado; sem ele, o nome é `sufixo + nome` no GitHub. */
  async function anexar(projeto, nome, file, sufixo = '', idem) {
    if (Srv.ativo()) return Srv.anexar(projeto, nome, file, idem);
    const caminho = `anexos/${projeto}/${sufixo}${nome}`;
    const b64 = await new Promise((ok, erro) => { const f = new FileReader(); f.onload = () => ok(f.result.split(',')[1]); f.onerror = erro; f.readAsDataURL(file); });
    await pedir(`/repos/${DONO}/${REPO}/contents/${caminho.split('/').map(encodeURIComponent).join('/')}`, {
      method: 'PUT', body: JSON.stringify({ message: `anexo ${caminho}`, branch: RAMO, content: b64 }) });
    return { caminho, tipo: file.type || 'application/octet-stream', tamanho: file.size };
  }
  /* a frase para a pessoa quando o anexo não sobe */
  function motivoAnexo(e) {
    if (e.status === 413) return 'O anexo passa de 10 MB.';
    if (e.status === 429 && e.erro === 'limite_diario') return 'Limite de gravações de hoje atingido. O anexo não subiu; tente amanhã.';
    if (e.status === 429) return 'O servidor está ocupado com outros envios. Tente de novo em instantes.';
    if (e.status === 400 && e.local) return 'O nome desse anexo não vale. Troque o nome do arquivo.';
    if (e.status === 415) return `O servidor não aceita esse tipo de arquivo. Aceita ${Srv.tiposAceitos().join(', ')}.`;
    if (e.status === 422) return 'O servidor recusou o anexo: o conteúdo não confere ou parece ter dado que não vai para a Central.';
    if (e.status === 507) return 'O servidor está sem espaço. O anexo não subiu.';
    return 'O anexo não subiu. Confira a conexão e tente de novo.';
  }
  const gravar = (caminho, conteudo, mensagem, extra = {}) => pedir(`/repos/${DONO}/${REPO}/contents/${caminho}`, {
    method: 'PUT', ...(extra.keepalive ? { keepalive: true } : {}),
    body: JSON.stringify({ message: mensagem, branch: RAMO, content: b64(JSON.stringify(conteudo)), ...(extra.sha ? { sha: extra.sha } : {}) }),
  });

  /* ---------- Transporte do servidor (todos os caminhos: conversa, respostas, lidas, estado, frentes, topicos, painel, pesquisas, projetos, vista e anexos) ----------
     Ligado só quando há endereço e chave do servidor neste aparelho; sem eles, nada daqui roda e a página fala só com o
     GitHub. Ligado, a página lê e grava tudo por ele (o áudio gravado no Mac foi aposentado, decisão do dono em 22/12: com o servidor ligado a voz é só a gerada na página e `audio/` do GitHub não é lido). Carga inicial por GET /v1/docs?prefixo=, depois o fluxo GET /v1/eventos lido com fetch (a chave vai no
     cabeçalho, nunca na URL; por isso não é EventSource). O evento só traz o caminho: o documento é buscado em seguida. */
  const SRV_END = 'central.servidor.endereco', SRV_CHAVE = 'central.servidor.chave', SRV_DESDE = 'central.servidor.desde';
  const Srv = (() => {
    /* quantos trechos tem o caminho de cada pasta: PASTA/PROJETO/ID (3), lidas/PROJETO/NOME/ID (4), frentes/PROJETO (2), projetos e vista (1) */
    const FORMA = { conversa: 3, respostas: 3, estado: 3, pesquisas: 3, painel: 3, arquitetura: 3, lidas: 4, frentes: 2, topicos: 2, projetos: 1, vista: 1 };
    /* arquitetura/ não entra na carga da abertura: a página a lê quando a área abre (carregarPasta); o fluxo de eventos já entrega o que muda */
    const SOB_DEMANDA = ['arquitetura'], PASTAS = Object.keys(FORMA), LISTAS = PASTAS.filter(p => FORMA[p] > 1 && !SOB_DEMANDA.includes(p)), VIDA = 60000;   // sem sinal por ~60 s: reconecta (o servidor manda um a cada 25 s)
    const TIPOS = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', pdf: 'application/pdf', txt: 'text/plain', csv: 'text/csv', json: 'application/json' };   // o que o servidor aceita como anexo
    const extensao = n => (/\.([A-Za-z0-9]+)$/.exec(n || '') || [])[1]?.toLowerCase() || '';
    const vazio = () => Object.fromEntries(PASTAS.map(p => [p, FORMA[p] === 1 ? null : {}]));
    let recusada = false /* false | 'chave' | 'origem' */, aoReligar = () => {}, pausaAte = 0, pausaMostra = 0, docs = vazio(), lido = false, erroCarga = null, seq = null, carregando = null, primeira = Promise.resolve(), lider = false, esperaLock = null, aviso = '', ciclo = 0, ctl = null, falhas = 0, conexao = 'desligado', aoEvento = () => {}, aoConexao = () => {};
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
      if (r.ok) limpar_recusa(); else { const c = await r.json().catch(() => null); chaveRecusada(r.status, c?.erro); throw Object.assign(new Error(`servidor ${r.status}`), { status: r.status, detalhe: c?.detalhe, erro: c?.erro }); }
      try { return await r.json(); } catch { throw Object.assign(new Error('servidor: resposta cortada'), { status: 502 }); }
    }
    /* Só o 401 diz que a chave não vale. O 403 do servidor é de outra natureza: `proibido` (caminho ou papel, nunca decide pela chave) ou
       `origem` (a página está num endereço que o servidor não aceita). Nos dois casos de bloqueio a página não insiste (nem o fluxo, nem a fila,
       nem a leitura) até a chave ou o endereço mudar (inclusive em outra aba) ou uma resposta boa chegar. */
    function chaveRecusada(status, erro) {
      if (status === 401) { recusada = 'chave'; aviso = ''; mudou('chave'); }
      else if (status === 403 && erro === 'origem') { recusada = 'origem'; aviso = 'Este endereço da página não é aceito pelo servidor.'; mudou('origem'); }
    }
    function limpar_recusa() { if (recusada) { recusada = false; aviso = ''; if (conexao === 'chave' || conexao === 'origem') mudou('ligando'); } }
    /* O servidor admite 2 leituras ao mesmo tempo por chave (e as abas do dono dividem esse limite): aqui uma por vez, e no
       429 `leituras` espera e repete, sem alarme. */
    let serie = Promise.resolve();
    async function lerComEspera(caminho) {
      for (let t = 0; ; t++) {
        try { return await pedir(caminho); }
        catch (e) { if (e.status === 429 && e.erro === 'leituras' && t < 40) { await dormir(2000 + Math.random() * 1000); continue; } throw e; }
      }
    }
    const naFila = f => { const r = serie.then(f); serie = r.catch(() => {}); return r; };
    const ler = caminho => naFila(() => lerComEspera(caminho));
    /* guarda o conteúdo, a versão (para atualizar) e a hora `em` do servidor (a hora do cliente e o id são dela e não valem para ordenar nem para podar) */
    function guardar(doc, onde = docs) {
      if (typeof doc?.caminho !== 'string') return false;
      const p = doc.caminho.split('/'), pasta = p[0], n = FORMA[pasta];
      if (!n || p.length !== n || p.some(x => !x)) return false;
      const antes = n === 1 ? onde[pasta] : n === 2 ? onde[pasta][p[1]] : onde[pasta][p[1]]?.[p[n - 1]];
      if (antes && doc.versao != null && antes.v != null && doc.versao < antes.v) return false;   // uma leitura atrasada não desfaz uma versão mais nova
      const reg = { c: doc.conteudo, em: doc.em, v: doc.versao };
      if (n === 1) onde[pasta] = reg;
      else if (n === 2) onde[pasta][p[1]] = reg;
      else (onde[pasta][p[1]] ??= {})[p[n - 1]] = reg;   // PASTA/PROJETO/ID e lidas/PROJETO/NOME/ID (o NOME é de quem leu)
      return true;
    }
    /* Carga paginada: segue `proximo` até o fim (mesmo prefixo, `cursor=`), por pasta e em paralelo. `primeira` resolve quando
       a primeira página de cada pasta chegou: a página já desenha a conversa e as páginas seguintes entram conforme chegam. */
    const sobDemanda = {};
    function carregar() {
      let abrir; primeira = new Promise(r => { abrir = r; }); lido = false; erroCarga = null; for (const k in sobDemanda) sobDemanda[k] = { estado: 'nunca', p: null, ciclo: -1 };   // a carga geral recomeçou (ex.: o servidor não guardava mais o ponto): o que é sob demanda se lê de novo
      const c0 = ciclo, vivo = () => { if (c0 !== ciclo) throw Object.assign(new Error('carga cancelada'), { cancelada: true }); };   // trocar ou desligar o servidor durante a carga: a carga velha para e não grava nada
      return (async () => {
        try {
          const est = LISTAS.map(p => ({ p, cursor: null, seq: null }));
          const pagina = async e => {
            const r = await ler(`/v1/docs?prefixo=${e.p}/${e.cursor ? '&cursor=' + encodeURIComponent(e.cursor) : ''}`); vivo();
            e.seq ??= r.seq ?? 0; (r.docs || []).forEach(d => guardar(d)); e.cursor = r.proximo || null;   // todas as páginas trazem o seq da primeira; repetido é inofensivo
          };
          for (const e of est) await pagina(e);   // primeiro a 1ª página de cada pasta: a tela já abre
          for (const s of PASTAS.filter(p => FORMA[p] === 1)) { const x = await ler(`/v1/docs/${s}`).catch(e => { if (e.status === 404) return null; throw e; }); vivo(); if (x) guardar(x); }   // projetos e vista: um documento só
          lido = true; abrir();
          for (const e of est) while (e.cursor) { await pagina(e); aoEvento(); }
          seq = Math.min(...est.map(e => e.seq));   // o menor: o que mudou entre uma leitura e outra volta pelo fluxo (aplicar repetido não custa nada)
        } catch (e) { if (!e.cancelada) erroCarga = e; throw e; } finally { abrir(); }
      })();
    }
    /* Pasta sob demanda (a Arquitetura): lê o prefixo inteiro, página a página, só quando a área abre. Devolve a mesma promessa enquanto carrega;
       dá erro se o servidor falhar, e a próxima chamada tenta de novo. `estadoPasta` diz a página o que mostrar: nunca | carregando | ok | erro. */
    function carregarPasta(pasta) {
      const s = sobDemanda[pasta] ??= { estado: 'nunca', p: null, ciclo: -1 };
      if (!ativo() || !SOB_DEMANDA.includes(pasta)) return Promise.resolve();
      if (s.p && s.ciclo === ciclo && s.estado !== 'erro') return s.p;
      const c0 = ciclo; s.estado = 'carregando'; s.ciclo = c0;
      const p = (async () => {
        let cursor = null;
        do {
          const r = await ler(`/v1/docs?prefixo=${pasta}/${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`);
          if (c0 !== ciclo) return;   // servidor trocado ou desligado no meio: esta carga para e não grava nada
          (r.docs || []).forEach(d => guardar(d)); cursor = r.proximo || null; aoEvento();
        } while (cursor);
        if (c0 === ciclo) { s.estado = 'ok'; aoEvento(); }
      })();
      s.p = p; p.catch(() => { if (s.p === p) { s.estado = 'erro'; aoEvento(); } });
      return p;
    }
    const estadoPasta = pasta => ativo() ? (sobDemanda[pasta]?.ciclo === ciclo ? sobDemanda[pasta].estado : 'nunca') : 'desligado';
    const iniciarCarga = () => { if (!carregando) { const p = carregar(); carregando = p; const solta = () => { if (carregando === p) carregando = null; }; p.then(solta, solta); } return carregando; };
    /* Ligado, a leitura da página é só esta: se a primeira página de cada pasta não chegou, falha com o motivo do servidor
       (`servidor: true` avisa a página de que a chave do GitHub não tem nada a ver com isso). */
    const garantir = async () => {
      if (!ativo() || seq !== null) return;
      if (recusada) throw Object.assign(new Error('servidor recusou'), { status: recusada === 'chave' ? 401 : 403, erro: recusada === 'origem' ? 'origem' : undefined, servidor: true });   // não insiste até a chave mudar
      iniciarCarga().catch(() => { /* o ciclo do fluxo tenta de novo */ }); await primeira;
      if (!lido) throw Object.assign(new Error('servidor fora do ar'), { status: erroCarga?.status || 503, erro: erroCarga?.erro, servidor: true });
    };
    /* Monta os dados da página só com o que veio do servidor (mesmo formato do que vinha do GitHub). Ligado, não há mistura. */
    const SETE_DIAS = 7 * 86400000;
    function construir() {
      const corte = Date.now() - SETE_DIAS, porProj = f => Object.fromEntries(Object.entries(docs[f.pasta]).map(([proj, m]) => [proj, f.faz(m)]));
      const falas = (pasta, aparar) => porProj({ pasta, faz: m => {
        // o servidor poda a fala com mais de 7 dias e não avisa: a página também larga o que passou disso (pela hora do servidor)
        if (aparar) for (const id in m) if (Date.parse(m[id].em) < corte) delete m[id];
        const l = Object.entries(m).map(([id, x]) => [id, { ...x.c, srvEm: x.em }]).sort((a, b) => ordem(a[0], a[1]) < ordem(b[0], b[1]) ? -1 : 1);
        return aparar ? l.slice(-FALAS) : l;
      } });
      const arquivos = pasta => porProj({ pasta, faz: m => Object.entries(m).map(([id, x]) => [id, x.c]).sort((a, b) => a[0] < b[0] ? -1 : 1) });
      const um = pasta => porProj({ pasta, faz: x => Array.isArray(x.c) ? x.c : [] });
      return {
        versao: `srv${seq ?? 0}`, completo: seq !== null,   /* falso: ainda chegam páginas; conferir fila e escolher cartão esperam */ projetos: Array.isArray(docs.projetos?.c) ? docs.projetos.c : [], marcas: docs.vista?.c?.marcas || [],
        frentes: um('frentes'), topicos: um('topicos'), estado: arquivos('estado'), pesquisas: arquivos('pesquisas'), arquitetura: porProj({ pasta: 'arquitetura', faz: m => Object.entries(m).map(([id, x]) => [id, x.c, x.v]).sort((a, b) => a[0] < b[0] ? -1 : 1) }),   // [id, conteúdo, versão]: a versão diz à tela se o documento mudou
        painel: porProj({ pasta: 'painel', faz: m => Object.fromEntries(Object.entries(m).map(([n, x]) => [n, x.c])) }),
        respostas: falas('respostas', false), conversa: falas('conversa', true), audio: {},   // audio/ não existe no servidor
        lidas: porProj({ pasta: 'lidas', faz: m => new Set(Object.keys(m)) }),
      };
    }
    /* Com o servidor ligado, o que ele mandou refaz os dados da página no lugar (a página guarda esse mesmo objeto). */
    function sobre(d) { if (!ativo()) return d; return Object.assign(d, construir()); }
    /* lê o fluxo até ele acabar ou ficar mudo; aplica os eventos de cada pedaço juntos e só então avança o Last-Event-ID */
    async function fluxo(ac, meu) {
      const r = await fetch(endereco() + '/v1/eventos', {
        cache: 'no-store', signal: ac.signal,
        headers: { Authorization: `Bearer ${chave()}`, Accept: 'text/event-stream', ...(seq !== null ? { 'Last-Event-ID': String(seq) } : {}) } });
      if (!r.ok) { const c = await r.json().catch(() => null); chaveRecusada(r.status, c?.erro); throw Object.assign(new Error(`servidor ${r.status}`), { status: r.status, erro: c?.erro }); }
      const leitor = r.body.getReader(), dec = new TextDecoder();
      let resto = '', vivo, primeiro = true;
      const armar = () => { clearTimeout(vivo); vivo = setTimeout(() => ac.abort(), VIDA); };
      armar();
      try {
        for (;;) {
          const { done, value } = await leitor.read();
          if (done) return;
          armar();
          if (primeiro) { primeiro = false; falhas = 0; limpar_recusa(); mudou('ok'); }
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
    function tentar() { if (conexao === 'chave' || conexao === 'origem' || !ativo()) return; acordar?.(); if (conexao !== 'ok') ctl?.abort(); }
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
          if (e.status === 401 || (e.status === 403 && e.erro === 'origem')) return;   // chave ou origem recusada (o estado já foi marcado): não adianta insistir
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
    /* chave ou endereço trocados em outra aba: esta desfaz o bloqueio e carrega de novo */
    addEventListener('storage', e => { if (e.key === SRV_CHAVE || e.key === SRV_END) { ligar(); aoReligar(); } });
    function ligar() {
      parar(); if (!ativo()) return;
      falhas = 0; aviso = ''; mudou('ligando'); manter(++ciclo);
    }
    function parar() { ciclo++; ctl?.abort(); esperaLock?.abort(); ctl = esperaLock = null; docs = vazio(); recusada = false; lido = false; erroCarga = null; seq = null; carregando = null; aviso = ''; mudou('desligado'); }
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
    const enc = x => encodeURIComponent(x);
    /* lê um documento (null se não existe) e grava com a versão lida: `versao` null cria, número atualiza (409 se outra gravação passou na frente) */
    const doc = caminho => ler(`/v1/docs/${caminho.split('/').map(enc).join('/')}`).catch(e => { if (e.status === 404) return null; throw e; });
    async function escrever(caminho, conteudo, versao) {
      const r = await pedir(`/v1/docs/${caminho.split('/').map(enc).join('/')}`, { method: 'PUT', corpo: { conteudo, versao_esperada: versao } });
      // o PUT devolve só {versao, seq, autor}: guarda aqui o que foi gravado, para a tela já refletir (o evento confirma depois)
      if (r?.versao) guardar({ caminho, conteudo, versao: r.versao, em: new Date().toISOString() });
      return r;
    }
    /* Anexo: o corpo é o arquivo, o tipo é o da extensão (o servidor confere extensão, tipo e conteúdo) e o nome do arquivo guardado é dele.
       `aceito(nome)` deixa a página avisar antes de enviar. */
    const aceito = nome => !!TIPOS[extensao(nome)];
    const tiposAceitos = () => Object.keys(TIPOS);
    const caminhoDeAnexoOk = c => /^anexos\/[a-z0-9_-]+\/[^/]+$/.test(c) && !c.split('/').some(x => x === '.' || x === '..');
    const recusaLocal = m => Object.assign(new Error(m), { status: 400, local: true });
    /* O servidor deixa 2 envios por vez para cada chave (o 3º volta 429): a página envia um por vez, espera no 429 e repete com a MESMA
       Idempotency-Key, de modo que um envio que o servidor gravou e cuja resposta se perdeu não vira dois arquivos. */
    async function anexar(projeto, nome, file, idem) {
      const tipo = TIPOS[extensao(nome)];
      if (!tipo) throw Object.assign(new Error('tipo não aceito'), { status: 415, local: true });
      if (!/^[a-z0-9_-]+$/.test(projeto || '') || !nome || nome === '.' || nome === '..' || /[\\/]/.test(nome)) throw recusaLocal('nome de anexo inválido');
      for (let t = 0; ; t++) {
        try {
          const r = await fetch(`${endereco()}/v1/anexos?projeto=${enc(projeto)}&nome=${enc(nome)}`, {
            method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(120000), body: file,
            headers: { Authorization: `Bearer ${chave()}`, 'Content-Type': tipo, Accept: 'application/json', ...(idem ? { 'Idempotency-Key': idem } : {}) } });
          if (!r.ok) { const c = await r.json().catch(() => null); chaveRecusada(r.status, c?.erro); throw Object.assign(new Error(`servidor ${r.status}`), { status: r.status, detalhe: c?.detalhe, erro: c?.erro }); }
          limpar_recusa();
          const c = await r.json().catch(() => null);
          if (!c?.caminho) throw Object.assign(new Error('servidor: resposta cortada'), { status: 502 });
          return { caminho: c.caminho, tipo: c.tipo || tipo, tamanho: c.tamanho ?? file.size };
        } catch (e) {
          if (e.status === 429 && e.erro !== 'limite_diario' && t < 30) { await dormir(2000 + Math.random() * 1000); continue; }   // envios simultâneos: espera; o limite do dia não adianta repetir
          if ((!e.status || e.status >= 502) && e.status !== 507 && t < 3 && !recusada) { await dormir(1500 * (t + 1)); continue; }   // rede, tempo estourado ou 502: o mesmo envio, a mesma chave
          throw e;
        }
      }
    }
    /* o anexo baixa pela mesma fila das leituras (limite de 2 por chave) e espera no 429 */
    function baixar(caminho, tipo) {
      if (!caminhoDeAnexoOk(caminho)) return Promise.reject(recusaLocal('caminho de anexo inválido'));
      const [, proj, nome] = caminho.split('/');
      return naFila(async () => {
        for (let t = 0; ; t++) {
          const r = await fetch(`${endereco()}/v1/anexos/${enc(proj)}/${enc(nome)}`, { cache: 'no-store', signal: AbortSignal.timeout(60000), headers: { Authorization: `Bearer ${chave()}` } });
          if (r.status === 429 && t < 40) { await dormir(2000 + Math.random() * 1000); continue; }
          if (!r.ok) { const c = await r.json().catch(() => null); chaveRecusada(r.status, c?.erro); throw Object.assign(new Error(`servidor ${r.status}`), { status: r.status, erro: c?.erro }); }
          limpar_recusa();
          return new Blob([await r.arrayBuffer()], { type: tipo || r.headers.get('content-type') || '' });
        }
      });
    }
    /* testa endereço e chave antes de guardar: devolve null se está tudo certo, ou a frase para a pessoa */
    let ultimoTesteMs = 0, ultimoStatus = null;   // ultimoStatus: o que a última prova respondeu (0 = sem resposta; null = nem chegou a perguntar)
    async function testar(end, ch) {
      ultimoStatus = null; const e = normalizar(end || mesmaOrigem()); if (!e) return 'Confira o endereço (começa com https://).'; if (!(ch || '').trim()) return 'Falta a chave.';
      const t0 = performance.now(); ultimoStatus = 0;
      try {
        const r = await fetch(e + '/v1/docs/vista', { cache: 'no-store', signal: AbortSignal.timeout(10000), headers: { Authorization: `Bearer ${ch.trim()}` } });
        ultimoStatus = r.status;
        if (r.ok || r.status === 404) { ultimoTesteMs = Math.round(performance.now() - t0); return null; }
        return r.status === 401 ? 'A chave não vale.' : r.status === 403 ? 'Essa chave não tem permissão.' : r.status === 429 ? 'Muitas tentativas. Tente de novo em instantes.' : 'O servidor não aceitou. Tente de novo.';
      } catch { return 'Não consegui falar com o servidor.'; }
    }
    const configurar = (end, ch) => { const e = normalizar(end || mesmaOrigem()); if (!e || !(ch || '').trim()) return false; localStorage.setItem(SRV_END, e); localStorage.setItem(SRV_CHAVE, ch.trim()); localStorage.setItem(SRV_DESDE, new Date().toISOString()); ligar(); return true; };
    const esquecer = () => { localStorage.removeItem(SRV_END); localStorage.removeItem(SRV_CHAVE); localStorage.removeItem(SRV_DESDE); parar(); };
    return { ativo, endereco, mesmaOrigem, tentar, carregarPasta, estadoPasta, testeMs: () => ultimoTesteMs, testeStatus: () => ultimoStatus, garantir, sobre, doc, escrever, anexar, baixar, aceito, tiposAceitos, ligar, gravar, configurar, esquecer, conexao: () => ativo() ? conexao : null, pausado: () => ativo() && Date.now() < pausaAte, recusada: () => ativo() && recusada, aoReligar: f => { aoReligar = f; }, pausaAte: () => pausaAte, pausaHora: () => pausaMostra, desde: () => localStorage.getItem(SRV_DESDE), testar, aviso: () => ativo() ? aviso : '',
      aoEvento: f => { aoEvento = f; }, aoConexao: f => { aoConexao = f; } };
  })();

  /* com o servidor ligado a página não precisa da chave do GitHub */
  const temAcesso = () => Srv.ativo() || !!localStorage.getItem(CHAVE);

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
    if (enviando || !temAcesso() || Srv.pausado() || Srv.recusada()) return;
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
            if ([403, 422].includes(e.status) && Srv.ativo() && e.erro !== 'origem') { trocar(id, { indo: false, falhou: true, recusado: true, ...motivoRecusa(e) }); break; }   // o servidor recusou o texto: não repete
            if (e.status === 422) break;               // já tinha chegado
            if (e.status === 409 && t < 8) { await new Promise(r => setTimeout(r, 600 * (t + 1) + Math.random() * 400)); continue; }  // outra gravação ao mesmo tempo
            trocar(id, { indo: false, falhou: true, falhouEm: Date.now(), semEspaco: e.status === 507 }); throw e;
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
    const m = mudancas(); if (gravandoVista || !Object.keys(m).length || !temAcesso()) return;
    gravandoVista = true;
    try {
      if (Srv.ativo()) {
        for (let t = 0; ; t++) {
          const a = await Srv.doc('vista');
          try { await Srv.escrever('vista', { ...(a?.conteudo || {}), marcas: aplicar(a?.conteudo?.marcas || [], m) }, a ? a.versao : null); break; }
          catch (e) { if (e.status !== 409 || t >= 4) throw e; await new Promise(r => setTimeout(r, 400 * (t + 1))); }
        }
      } else {
      let atual = {}, sha;
      try { const a = await pedir(`/repos/${DONO}/${REPO}/contents/vista.json?ref=${RAMO}`); sha = a.sha; atual = JSON.parse(atob(a.content.replace(/\s/g, ''))); } catch (e) { if (e.status !== 404) throw e; }
      await gravar('vista.json', { marcas: aplicar(atual.marcas || [], m) }, 'marcas das frentes', { sha, keepalive });
      }
      const agora = mudancas(); for (const k in m) if (agora[k] === m[k]) delete agora[k];
      localStorage.setItem(VISTA, JSON.stringify(agora)); aoMudar();
    } catch { /* fica guardado; a próxima leitura tenta de novo */ } finally { gravandoVista = false; }
  }

  /* concluir (fim = {em, feito, ficou}) ou reabrir (fim = null) uma frente */
  async function concluirFrente(projeto, id, fim) {
    if (Srv.ativo()) {   // o dono só muda o `fim`; com a versão lida na hora, repete se outra gravação passar na frente
      for (let t = 0; ; t++) {
        const a = await Srv.doc(`frentes/${projeto}`); const v = a?.conteudo;
        const f = Array.isArray(v) && v.find(x => x.id === id); if (!f) throw new Error('frente não existe');
        if (fim) f.fim = fim; else delete f.fim;
        try { await Srv.escrever(`frentes/${projeto}`, v, a.versao); return; }
        catch (e) { if (e.status !== 409 || t >= 4) throw e; await new Promise(r => setTimeout(r, 400 * (t + 1))); }
      }
    }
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
    if (Srv.ativo()) {
      for (let t = 0; ; t++) {
        const a = await Srv.doc('projetos'), lista = Array.isArray(a?.conteudo) ? a.conteudo : [];
        if (lista.some(p => p.id === id)) return;   // a resposta do PUT anterior se perdeu e o projeto já está lá: não duplica
        try { await Srv.escrever('projetos', [...lista, { id, nome }], a ? a.versao : null); return; }
        catch (e) { if (e.status !== 409 || t >= 4) throw e; await new Promise(r => setTimeout(r, 400 * (t + 1))); }
      }
    }
    const atual = await tudo();
    await gravar('projetos.json', [...atual.projetos, { id, nome }], `projeto ${id}`, { sha: atual.projetosOid });
  }
  return { CHAVE, temAcesso, motivoAnexo, servidor: Srv, ordem, descartar, versao, tudo, audio, arquivo, anexar, por, tirar, enviar, saida, limpar, marcas, marcar, gravarVista, concluirFrente, novoProjeto, aoMudar: f => { aoMudar = f; }, aoConferir: f => { conflito = f; }, marcarItem: trocar };
})();
