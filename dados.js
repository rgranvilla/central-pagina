'use strict';
/* Leitura e gravação no repositório privado. A página grava em respostas/, conversa/, vista.json e projetos.json;
   as sessões gravam em estado/, painel/, pesquisas/ e lidas/. frentes/ é dos dois: a página só muda o `fim` (concluir e
   reabrir), sempre com o sha lido na hora, e repete se outra gravação passar na frente. */
const Dados = (() => {
  // No GitHub Pages o dono do repositório é o primeiro nome do endereço; em outro endereço (o servidor próprio) é fixo.
  const DONO = location.hostname.endsWith('.github.io') ? location.hostname.split('.')[0] : 'rgranvilla', REPO = 'central', RAMO = 'dados';
  const CHAVE = 'central.chave', SAIDA = 'central.saida', VISTA = 'central.vista', DESFAZER = 10000;
  const API = 'https://api.github.com';

  async function pedir(url, opcoes = {}) {
    const r = await fetch(API + url, {
      ...opcoes, cache: 'no-store', signal: AbortSignal.timeout(20000),
      headers: { Authorization: `Bearer ${localStorage.getItem(CHAVE)}`, Accept: 'application/vnd.github+json' },
    });
    if (!r.ok) throw Object.assign(new Error(`GitHub ${r.status}`), { status: r.status });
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
      throw Object.assign(new Error(semAcesso ? 'sem acesso' : 'GitHub: consulta sem resposta'), { status: tipos.includes('RATE_LIMITED') ? 429 : semAcesso ? 404 : 502 });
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
    return {
      versao: r.ref?.target.oid, projetos: json(r.projetos?.text, []), projetosOid: r.projetos?.oid,
      marcas: json(r.vista?.text, {}).marcas || [],
      frentes: porProjeto(r.frentes, x => json(x?.text, [])), topicos: porProjeto(r.topicos, x => json(x?.text, [])),
      estado: porProjeto(r.estado, arquivos), painel: porProjeto(r.painel, x => Object.fromEntries(arquivos(x))),
      respostas: porProjeto(r.respostas, arquivos), pesquisas: porProjeto(r.pesquisas, arquivos), conversa,
      audio: porProjeto(r.audio, x => (x?.entries || []).map(e => e.name)),
      lidas: porProjeto(r.lidas, x => new Set((x?.entries || []).map(e => semJson(e.name)))),
    };
  }

  async function arquivo(caminho, tipo) {
    const r = await fetch(`${API}/repos/${DONO}/${REPO}/contents/${caminho.split('/').map(encodeURIComponent).join('/')}?ref=${RAMO}`, {
      cache: 'force-cache', headers: { Authorization: `Bearer ${localStorage.getItem(CHAVE)}`, Accept: 'application/vnd.github.raw' } });
    if (!r.ok) throw Object.assign(new Error(`GitHub ${r.status}`), { status: r.status });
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

  /* Caixa de saída: fica no aparelho até o GitHub confirmar. Fechar a página não perde nada. */
  const saida = () => json(localStorage.getItem(SAIDA), []);
  const guardar = v => localStorage.setItem(SAIDA, JSON.stringify(v));
  let enviando = false, aoMudar = () => {}, espera = 0;  // espera: intervalo da próxima tentativa depois de uma falha (4 s, 8 s… até 60 s)
  function por(projeto, evento) {
    const agora = Date.now(), id = `${agora}-${Math.random().toString(36).slice(2, 6)}`;
    const item = { id, projeto, ate: agora + DESFAZER, evento: { ...evento, em: new Date(agora).toISOString() } };
    guardar([...saida(), item]);
    setTimeout(() => enviar(), DESFAZER + 50);
    return item;
  }
  const tirar = id => { const v = saida(), ok = v.some(i => i.id === id && !i.indo); if (ok) guardar(v.filter(i => i.id !== id)); return ok; };
  const trocar = (id, campos) => guardar(saida().map(i => i.id === id ? { ...i, ...campos } : i));
  async function enviar(jaja = false) {
    if (enviando || !localStorage.getItem(CHAVE)) return;
    enviando = true;
    let mudou = false;
    try {
      for (const { id } of saida()) {
        const i = saida().find(x => x.id === id);
        if (!i || i.foi || (!jaja && i.ate > Date.now())) continue;
        trocar(id, { indo: true });
        for (let t = 0; ; t++) {
          try {
            const pasta = i.evento.tipo === 'conversa' ? 'conversa' : 'respostas';
            const { tipo, ...fala } = i.evento;
            await gravar(`${pasta}/${i.projeto}/${i.id}.json`, pasta === 'conversa' ? fala : i.evento, `${pasta} ${i.projeto}/${i.id}`, { keepalive: jaja });
            break;
          } catch (e) {
            if (e.status === 422) break;               // já tinha chegado
            if (e.status === 409 && t < 8) { await new Promise(r => setTimeout(r, 600 * (t + 1) + Math.random() * 400)); continue; }  // outra gravação ao mesmo tempo
            trocar(id, { indo: false, falhou: true }); throw e;
          }
        }
        // `foi` mantém a resposta na tela até a próxima leitura trazê-la do GitHub
        trocar(id, { foi: true }); mudou = true;
      }
      espera = 0;
    } catch {
      mudou = true; espera = Math.min(60000, espera ? espera * 2 : 4000);
      setTimeout(() => enviar(), espera);   // não espera a próxima leitura: tenta de novo sozinha
    } finally { enviando = false; if (mudou) aoMudar(); }
  }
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
  return { CHAVE, versao, tudo, audio, arquivo, anexar, por, tirar, enviar, saida, limpar, marcas, marcar, gravarVista, concluirFrente, novoProjeto, aoMudar: f => { aoMudar = f; } };
})();
