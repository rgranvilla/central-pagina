'use strict';
/* "Com o Poulenc" nas Pesquisas (computador, a partir de 1280 px): a coluna à direita da leitura, o balão nos apontamentos,
   a marca "1 resposta nova", o item "Na fila" e a janela "Pedir uma pesquisa".
   Só LÊ pesquisas/ (documento da pesquisa: `pedidos`, `pergunta`, `limites`, ids nos apontamentos) e SÓ GRAVA a conversa:
   um pedido é uma fala para o Poulenc com os campos do contrato (tipo, pesquisa, sobre, tema, limites), pela caixa de saída da Conversa.
   Tudo que vem do servidor entra por textContent. Depende de app.js apenas pelo que `conectar` recebe e por `el`/`btn` (usados só depois de a página abrir). */
const PF = (() => {
  let C = null;
  const TIPOS = [
    ['aprofundar', 'Aprofundar', 'Reabre a pesquisa. Ele pesquisa mais e traz apontamentos novos.', 'O que falta saber?', 'Pedir aprofundamento'],
    ['perguntar', 'Perguntar', 'Ele responde com o que já levantou, sem pesquisar de novo.', 'O que você quer perguntar?', 'Perguntar ao Poulenc'],
    ['sugerir', 'Sugerir', 'Você indica uma fonte ou um caminho para ele considerar.', 'Que fonte ou caminho considerar?', 'Enviar sugestão'],
  ];
  const ROTULO = { aprofundar: 'Aprofundar', perguntar: 'Perguntar', sugerir: 'Sugerir', nova: 'Nova' };
  const NOTA_APROFUNDAR = 'A pesquisa volta para "Em andamento" quando o Poulenc reabrir.';
  const ERRO_SIGILO = 'Não enviado: o texto parece ter CPF, CNPJ ou número de processo; tire o dado e envie de novo.';
  const LEITOR_MIN = 480;   // com a Conversa geral aberta a leitura não fica abaixo disto: antes de tudo a lista sai de cena
  const VISTA = 'central.pesquisas.respostas.vistas', MINIMO = { leitor: 400 }, TRECHO = 400;
  const S = {};            // rascunho por pesquisa: { aba, texto, sobre, erro }
  let atual = null, sel = null, sigHis = null, aberta = false, origemJanela = null;   // atual: chave da pesquisa que a coluna mostra; aberta: coluna recolhida aberta por cima

  const txt = (x, n = 2000) => typeof x === 'string' ? x.slice(0, n) : '';
  const lista = x => Array.isArray(x) ? x : [];
  const iso = x => typeof x === 'string' && !isNaN(Date.parse(x)) ? x : null;
  const hm = i => { const d = new Date(i); return isNaN(d) ? '' : String(d.getHours()).padStart(2, '0') + 'h' + String(d.getMinutes()).padStart(2, '0'); };   // hora local do navegador: 09h05
  const quando = i => i ? `${C.curto(i)}, ${hm(i)}` : '';
  const idDe = p => p.k.slice(p.j.length + 1);

  /* ---------- do que a página já lê para os pedidos de uma pesquisa ---------- */
  function pedidosDe(p) {
    const id = idDe(p), mapa = new Map(), D = C.dados();
    lista(p.pedidos).forEach(e => { if (e && typeof e.msg === 'string' && e.estado !== undefined) mapa.set(e.msg, { msg: e.msg, tipo: e.tipo, sobre: txt(e.sobre, TRECHO) || null, texto: txt(e.texto), em: iso(e.pedido_em), estado: ['lido', 'pesquisando', 'respondido'].includes(e.estado) ? e.estado : 'lido', lido: iso(e.lido_em), pesq: iso(e.pesquisando_em), resp: iso(e.respondido_em), resposta: txt(e.resposta), ap: txt(e.apontamento, 40) }); });
    lista(D.conversa?.[p.j]).forEach(([mid, m]) => {
      if (!m || m.para !== 'poulenc' || m.pesquisa !== id || !['aprofundar', 'perguntar', 'sugerir'].includes(m.tipo)) return;
      const d = mapa.get(mid);
      if (d) { d.texto ||= txt(m.texto); d.tipo ||= m.tipo; d.em ||= iso(m.em); return; }
      mapa.set(mid, { msg: mid, tipo: m.tipo, sobre: txt(m.sobre, TRECHO) || null, texto: txt(m.texto), em: iso(m.em), estado: 'enviado' });
    });
    C.saida().forEach(i => {
      const e = i.evento; if (i.projeto !== p.j || e.tipo !== 'conversa' || e.pesquisa !== id || !e.ptipo || mapa.has(i.id)) return;
      mapa.set(i.id, { msg: i.id, tipo: e.ptipo, sobre: e.sobre || null, texto: txt(e.texto), em: iso(e.em), estado: i.foi ? 'enviado' : 'saindo', falhou: !!i.falhou && !i.recusado, recusado: !!i.recusado });
    });
    return [...mapa.values()].filter(x => !x.recusado).sort((a, b) => (a.em || '') < (b.em || '') ? -1 : 1);
  }
  const maisAntigo = x => Math.max(0, Math.floor((Date.now() - Date.parse(x.em || new Date())) / 60000)) || 0;
  function estado(x) {
    const m = maisAntigo(x), sem = m >= 1 ? ` · sem resposta ${C.ha(m)}` : '';
    if (x.estado === 'saindo') return x.falhou ? 'Guardado neste aparelho · sai quando a conexão voltar' : 'Enviando…';
    if (x.estado === 'enviado') return 'Enviado · o Poulenc ainda não leu' + (m >= 1 ? ` · ${C.ha(m)}` : '');
    if (x.estado === 'lido') return `Lido às ${hm(x.lido)}` + sem;
    if (x.estado === 'pesquisando') return `Pesquisando desde ${hm(x.pesq || x.lido)}` + sem;
    return `Respondido às ${hm(x.resp)}`;
  }

  /* ---------- "1 resposta nova": o que o dono ainda não viu nesta máquina ---------- */
  const lerVistas = () => { try { return JSON.parse(localStorage.getItem(VISTA)) || {}; } catch { return {}; } };
  const respondidos = p => lista(p.pedidos).filter(e => e && e.estado === 'respondido' && iso(e.respondido_em));
  function novas(p) { if (!p || p.fila) return 0; const v = lerVistas()[p.k]; return respondidos(p).filter(e => !v || Date.parse(e.respondido_em) > Date.parse(v)).length; }
  function visto(p) {
    if (!p || p.fila) return; const r = respondidos(p); if (!r.length) return;
    const ate = r.map(e => e.respondido_em).sort().at(-1), v = lerVistas(); if (v[p.k] && Date.parse(v[p.k]) >= Date.parse(ate)) return;
    try { localStorage.setItem(VISTA, JSON.stringify({ ...v, [p.k]: ate })); } catch { /* sem armazenamento: a marca volta na próxima abertura */ }
  }

  /* ---------- "Na fila": pedido de pesquisa nova que ainda não virou pesquisa ---------- */
  const semAcento = t => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  function temaDe(j, tema) {
    const t = txt(tema, 80).replace(/\//g, ' ').trim(); if (!t) return '';
    const D = C.dados(), conhecido = lista(D.topicos?.[j]).find(x => semAcento(x.nome || '') === semAcento(t) || semAcento(x.id || '') === semAcento(t));
    return conhecido ? conhecido.id : t;
  }
  function naFila() {
    const D = C.dados(), js = C.projs().filter(j => C.cur() === 'all' || j.id === C.cur()), saida = [];
    js.forEach(({ id: j }) => {
      const virou = new Set(lista(D.pesquisas?.[j]).flatMap(([, p]) => lista(p?.pedidos).map(e => e?.msg)));
      const msgs = [...lista(D.conversa?.[j]).map(([id, m]) => ({ id, ...m, pend: false })), ...C.saida().filter(i => i.projeto === j && i.evento.tipo === 'conversa' && i.evento.ptipo === 'nova' && !i.recusado).map(i => ({ id: i.id, ...i.evento, tipo: 'nova', pend: !i.foi }))];
      const vistos = new Set();
      msgs.forEach(m => {
        if (m.para !== 'poulenc' || m.tipo !== 'nova' || virou.has(m.id) || vistos.has(m.id)) return; vistos.add(m.id);
        const t = txt(m.texto), tema = txt(m.tema, 80);
        saida.push({ titulo: t.length > 90 ? t.slice(0, 89).trimEnd() + '…' : t, de: 'ricardo', s: 'fila', e: 'fila', fila: true, k: `${j}/fila:${m.id}`, j, msg: m.id, texto: t, limites: txt(m.limites, 600), tema, tk: `${j}/${temaDe(j, tema)}`, em: iso(m.em) || new Date().toISOString(), apontamentos: [] });
      });
    });
    return saida;
  }
  /* a pedida virou pesquisa: quem estava lendo o item da fila passa para a pesquisa */
  function migrar(k) {
    const m = /^(.+?)\/fila:(.+)$/.exec(k || ''); if (!m) return k;
    const alvo = lista(C.dados().pesquisas?.[m[1]]).find(([, p]) => lista(p?.pedidos).some(e => e?.msg === m[2]));
    return alvo ? `${m[1]}/${alvo[0]}` : k;
  }
  const rotuloFila = p => { const m = maisAntigo({ em: p.em }); return m < 2 ? 'Na fila · pedida agora' : `Na fila · pedida ${C.ha(m)}`; };

  /* ---------- a leitura de um item da fila ---------- */
  function leitorFila(p, tema) {
    const cab = el('div', 'pq2-cab'), meta = el('div', 'pq2-meta'), h = el('h2', 'pq2-h', p.titulo); h.id = 'pq-h'; h.tabIndex = -1;
    meta.append(el('span', 'pq2-tag', tema), el('span', 'pq2-sec2', rotuloFila(p))); cab.append(meta, h);
    const s = el('section', 'pq2-sec'), q = el('p', 'pq2-res', p.texto); s.append(el('h3', '', 'A pergunta'), q);
    const nos = [cab, s];
    if (p.limites) { const l = el('section', 'pq2-sec'); l.append(el('h3', '', 'Limites e o que você já sabe'), el('p', 'pq2-res', p.limites)); nos.push(l); }
    nos.push(el('p', 'pq3-fila-aviso', 'O Poulenc ainda não começou. Quando ele começar, a pesquisa aparece aqui com o mesmo lugar na lista.'));
    return nos;
  }

  /* ---------- o balão no apontamento ---------- */
  function balao(a) {
    const b = btn('pq2-bl', '', () => sobre(a.texto)), ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
    b.setAttribute('aria-label', 'Perguntar ao Poulenc sobre este apontamento'); b.title = 'Perguntar ao Poulenc sobre este apontamento';
    s.setAttribute('width', 18); s.setAttribute('height', 18); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', 2); s.setAttribute('stroke-linejoin', 'round'); s.setAttribute('aria-hidden', 'true');
    p.setAttribute('d', 'M5 5h14a2 2 0 012 2v8a2 2 0 01-2 2h-7l-5 4v-4H5a2 2 0 01-2-2V7a2 2 0 012-2z'); s.append(p); b.append(s); return b;
  }
  function sobre(trecho) {
    if (!atual) return; const r = rascunho(atual); r.sobre = txt(trecho).replace(/\s+/g, ' ').trim().slice(0, TRECHO); r.erro = ''; if (recolhida()) { aberta = true; reposicionar(); }
    montarComposer(); $('pq3-texto')?.focus();
  }
  /* o apontamento que respondeu ao pedido: rola até ele e acende */
  function verApontamento(id) {
    const li = [...document.querySelectorAll('#pq-leitor [data-ap]')].find(x => x.dataset.ap === id); if (!li) return;
    li.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
    li.tabIndex = -1; li.focus({ preventScroll: true }); li.classList.add('pq2-dest'); setTimeout(() => li.classList.remove('pq2-dest'), 2800);
  }

  /* ---------- a coluna ---------- */
  const rascunho = k => S[k] ??= { aba: 'aprofundar', texto: '', sobre: '', erro: '' };
  const recolhida = () => document.body.classList.contains('pq3-recolhida');
  function cabe() {   // as larguras são as do CSS: menu 292 (ou 68), lista 320 (280 abaixo de 1440), coluna 320 (300 abaixo de 1440), margem da conversa 536 (392 abaixo de 1700)
    const e = C.espaco(), larga = innerWidth >= 1440; return innerWidth - e.conv - (e.menu ? 68 : 292) - (larga ? 320 : 280) - (larga ? 320 : 300) >= (e.conv ? LEITOR_MIN : MINIMO.leitor);   // com a conversa aberta a leitura pede 480 px; sem ela, 400
  }
  const COL_ABERTA = 340;   // largura da coluna recolhida quando o dono a abre: ela entra na grade, ao lado da leitura, nunca por cima
  function reposicionar() {
    const a = $('pq-falar'); if (!a || !C || !a._ok) return; const e = C.espaco(), lista = innerWidth >= 1440 ? 320 : 280, livre = innerWidth - e.conv - (e.menu ? 68 : 292), min = e.conv ? LEITOR_MIN : MINIMO.leitor;
    const recBase = (e.conv > 0 && livre - lista < LEITOR_MIN) || !cabe();
    if (recBase && aberta && livre - COL_ABERTA < min) aberta = false;   // nem sem a lista a leitura fica com o mínimo: uma lateral por vez (a coluna fecha; ao abri-la é a conversa que se recolhe)
    const colw = recBase && aberta ? COL_ABERTA : 0, semLista = (e.conv > 0 || colw > 0) && livre - lista - colw < min;   // primeiro some a lista, atrás de "Voltar à lista"
    if (!semLista) listaVez = false;
    document.body.classList.toggle('pq-lista-oculta', semLista); document.body.classList.toggle('pq-lista-vez', semLista && (listaVez || !C.escolheu()));   // sem pesquisa escolhida a lista aparece e a leitura espera
    const rec = recBase; if (!rec) aberta = false;
    document.body.classList.toggle('pq3-recolhida', rec); document.body.classList.toggle('pq3-aberta', rec && aberta);
    a.classList.toggle('aberta', rec && aberta); $('pq3-abrir').hidden = !rec || aberta; $('pq3-fechar').hidden = !rec;
    $('pq3-abrir').setAttribute('aria-expanded', String(rec && aberta));
  }
  let listaVez = false;
  function abrirColuna() { aberta = true; { const e = C.espaco(); if (innerWidth - e.conv - (e.menu ? 68 : 292) - COL_ABERTA < (e.conv ? LEITOR_MIN : MINIMO.leitor)) C.soUma(); } reposicionar(); $('pq3-texto')?.focus(); }   // abaixo de 1700 px uma lateral por vez: abrir a coluna recolhe a conversa geral
  function vezDaLista(sim, foco) {
    const oculta = document.body.classList.contains('pq-lista-oculta'); listaVez = sim; reposicionar();
    if (foco && oculta) (sim ? document.querySelector('#pq-grupos .pq2-r[aria-current=true]') || $('pq-pedir') : $('pq-h'))?.focus({ preventScroll: true });
  }
  function montarSkeleton() {
    const a = $('pq-falar'); if (a._ok) return; a._ok = true;
    const ab = btn('btn pq3-abrir', 'Falar com o Poulenc', () => abrirColuna()); ab.id = 'pq3-abrir'; ab.hidden = true; ab.setAttribute('aria-controls', 'pq3-painel'); ab.setAttribute('aria-expanded', 'false');
    const pn = el('div', 'pq3-painel'); pn.id = 'pq3-painel';
    const cab = el('div', 'pq3-cab'), av = el('span', 'pq2-av', 'P'), tt = el('div'), h = el('h2', 'pq3-tit', 'Com o Poulenc'); h.id = 'pq3-tit'; av.setAttribute('aria-hidden', 'true');
    tt.append(h, el('div', 'muted small', 'só sobre esta pesquisa'));
    const fe = btn('lk pq3-fechar', 'Fechar', () => { aberta = false; reposicionar(); ($('pq-leitor').querySelector('.pq-falar-ab') || $('pq3-abrir')).focus(); }); fe.id = 'pq3-fechar'; fe.hidden = true;
    cab.append(av, tt, fe);
    const his = el('div', 'pq3-his'); his.id = 'pq3-his'; his.setAttribute('role', 'log'); his.setAttribute('aria-label', 'Pedidos e respostas desta pesquisa'); his.tabIndex = 0;
    const comp = el('div', 'pq3-comp'); comp.id = 'pq3-comp';
    pn.append(cab, his, comp); a.replaceChildren(ab, pn);
    a.onkeydown = e => { if (e.key === 'Escape' && recolhida() && aberta) { e.preventDefault(); aberta = false; reposicionar(); ($('pq-leitor').querySelector('.pq-falar-ab') || $('pq3-abrir')).focus(); } };
  }
  function historico(p) {
    const his = $('pq3-his'), itens = pedidosDe(p), ap = lista(p.apontamentos);
    const sig = JSON.stringify([p.k, itens, ap.map(a => a.id || ''), Math.floor(Date.now() / 60000)]); if (sigHis === sig) return; sigHis = sig;
    const colado = !his.firstChild || his.scrollHeight - his.clientHeight - his.scrollTop < 40;
    if (!itens.length) { his.replaceChildren(el('p', 'pq3-vazio muted', 'Nenhum pedido ainda. Use as abas abaixo para pedir ao Poulenc sobre esta pesquisa.')); return; }
    his.replaceChildren(...itens.flatMap(x => {
      const m = el('article', 'pq3-m'), h = el('div', 'pq3-mh'), selo = el('span', 'pq3-selo', ROTULO[x.tipo] || x.tipo || '');
      h.append(el('b', '', 'Você'), selo, el('time', 'muted', quando(x.em))); m.append(h);
      if (x.sobre) { const q = el('blockquote', 'pq3-sobre-q'); q.append(el('span', 'muted', 'Sobre: '), x.sobre); m.append(q); }
      m.append(el('p', 'pq3-tx', x.texto));
      const s = el('div', 'pq3-st ' + x.estado), pt = el('i'); pt.setAttribute('aria-hidden', 'true'); s.append(pt, el('span', '', estado(x))); m.dataset.msg = x.msg;
      if (x.estado === 'saindo' && !x.falhou) { const i = C.saida().find(y => y.id === x.msg); if (i && !i.indo && i.ate > Date.now()) s.append(btn('lk pq3-desfazer', 'Desfazer', () => { if (C.tirar(x.msg)) { const r = rascunho(p.k); if (!r.texto) { r.texto = x.texto; r.sobre ||= x.sobre || ''; r.aba = x.tipo; } C.redesenhar(); montarComposer(); $('pq3-texto')?.focus(); } else C.dizer('Já foi enviado.'); })); }
      m.append(s);
      const nos = [m];
      if (x.estado === 'respondido') {
        const r = el('article', 'pq3-m pq3-pou'), rh = el('div', 'pq3-mh'), liga = x.ap && ap.some(a => a.id === x.ap);
        rh.append(el('b', '', 'Poulenc'), el('time', 'muted', quando(x.resp))); r.append(rh); const t = x.resposta || (liga ? '' : 'Respondeu na pesquisa.'); if (t) r.append(el('p', 'pq3-tx', t));
        if (liga) r.append(btn('lk pq3-liga', 'Virou 1 apontamento novo — ver na pesquisa', () => { if (recolhida()) { aberta = false; reposicionar(); } verApontamento(x.ap); }));
        nos.push(r);
      }
      return nos;
    }));
    if (colado) his.scrollTop = his.scrollHeight;
  }
  function montarComposer() {
    const p = sel; if (!p || p.fila) { $('pq3-comp').replaceChildren(); return; }
    const r = rascunho(p.k), t = TIPOS.find(x => x[0] === r.aba), comp = $('pq3-comp'), foco = comp.contains(document.activeElement) ? document.activeElement.id : null, pos = $('pq3-texto')?.selectionStart;
    const tabs = el('div', 'pq3-abas'); tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', 'Tipo de pedido');
    TIPOS.forEach(([k, nome]) => {
      const b = el('button', 'pq3-aba', nome); b.type = 'button'; b.id = 'pq3-aba-' + k; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(k === r.aba)); b.setAttribute('aria-controls', 'pq3-pn'); b.tabIndex = k === r.aba ? 0 : -1;
      b.onclick = () => { r.texto = $('pq3-texto')?.value ?? r.texto; r.aba = k; r.erro = ''; montarComposer(); $('pq3-aba-' + k).focus(); };
      tabs.append(b);
    });
    tabs.onkeydown = e => {
      const i = Math.max(0, TIPOS.findIndex(x => 'pq3-aba-' + x[0] === document.activeElement.id)), j = e.key === 'ArrowRight' ? (i + 1) % 3 : e.key === 'ArrowLeft' ? (i + 2) % 3 : e.key === 'Home' ? 0 : e.key === 'End' ? 2 : -1;
      if (j < 0) return; e.preventDefault(); $('pq3-aba-' + TIPOS[j][0]).click();
    };
    const pn = el('div', 'pq3-pn'); pn.id = 'pq3-pn'; pn.setAttribute('role', 'tabpanel'); pn.setAttribute('aria-labelledby', 'pq3-aba-' + r.aba);
    const desc = el('p', 'pq3-desc muted small', t[2]); desc.id = 'pq3-desc'; pn.append(desc);
    if (r.sobre) {
      const so = el('div', 'pq3-sobre'), q = el('span', 'pq3-sobre-t'); q.append(el('span', 'muted', 'Sobre: '), el('b', '', r.sobre)); q.title = r.sobre;
      const x = btn('lk', 'tirar', () => { r.texto = $('pq3-texto').value; r.sobre = ''; montarComposer(); $('pq3-texto').focus(); }); x.id = 'pq3-tirar'; x.setAttribute('aria-label', 'Tirar o trecho citado'); so.append(q, x); pn.append(so);
    }
    const tx = el('textarea'); tx.id = 'pq3-texto'; tx.rows = 3; tx.maxLength = 4000; tx.placeholder = t[3]; tx.setAttribute('aria-label', t[3]); tx.value = r.texto;
    const err = el('p', 'pq3-err', r.erro); err.id = 'pq3-err'; err.setAttribute('role', 'alert'); err.hidden = !r.erro; if (r.erro) { tx.setAttribute('aria-invalid', 'true'); tx.setAttribute('aria-describedby', 'pq3-err'); }
    tx.oninput = () => { r.texto = tx.value; if (r.erro) { r.erro = ''; err.hidden = true; tx.removeAttribute('aria-invalid'); tx.removeAttribute('aria-describedby'); } };
    tx.onkeydown = e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); enviar(); } };
    const ac = el('div', 'pq3-ac'), nota = el('span', 'pq3-nota muted small', r.aba === 'aprofundar' ? NOTA_APROFUNDAR : ''), ok = el('button', 'btn go', t[4]); ok.type = 'button'; ok.id = 'pq3-enviar'; ok.onclick = enviar; ac.append(nota, ok);
    pn.append(tx, err, ac); comp.replaceChildren(tabs, pn);
    if (foco) { const f = $(foco); if (f) { f.focus({ preventScroll: true }); if (foco === 'pq3-texto' && pos != null) f.setSelectionRange(pos, pos); } }
  }
  function enviar() {
    const p = sel; if (!p || p.fila) return; const r = rascunho(p.k), tx = $('pq3-texto'); r.texto = tx.value; const x = r.texto.trim();
    if (!x) { tx.focus(); return; }
    if (C.doc.test(x) || C.doc.test(r.sobre)) { r.erro = ERRO_SIGILO; montarComposer(); $('pq3-texto').focus(); return; }
    C.por(p.j, { tipo: 'conversa', ptipo: r.aba, para: 'poulenc', pesquisa: idDe(p), texto: x.slice(0, 4000), ...(r.sobre ? { sobre: r.sobre.slice(0, TRECHO) } : {}) });
    r.texto = ''; r.sobre = ''; r.erro = ''; sigHis = null; C.redesenhar(); montarComposer(); $('pq3-his').scrollTop = $('pq3-his').scrollHeight; $('pq3-texto').focus();
  }
  /* o servidor recusou um pedido (a guarda dele pegou o que a local não pegou): o texto volta ao campo, com o aviso, e a fala sai da caixa */
  function recusados() {
    C.saida().filter(i => i.recusado && i.evento.tipo === 'conversa' && i.evento.ptipo).forEach(i => {
      const e = i.evento; C.descartar(i.id);
      if (e.ptipo === 'nova') { novoDados = { texto: e.texto, limites: e.limites || '', tema: e.tema || '', erros: { 'pqn-texto': ERRO_SIGILO } }; abrirNovo(); return; }
      const k = `${i.projeto}/${e.pesquisa}`, r = rascunho(k); if (!r.texto) r.texto = e.texto; if (e.sobre && !r.sobre) r.sobre = e.sobre; r.aba = e.ptipo; r.erro = ERRO_SIGILO; if (atual === k) montarComposer();
    });
  }
  function pintar(p) {
    const a = $('pq-falar'); if (!a) return; sel = p; montarSkeleton(); recusados(); reposicionar();
    if (!p) { atual = null; $('pq3-his').replaceChildren(); $('pq3-comp').replaceChildren(); return; }
    if (atual !== p.k) { atual = p.k; sigHis = null; $('pq3-comp').replaceChildren(); }
    if (p.fila) { sigHis = null; $('pq3-his').replaceChildren(el('p', 'pq3-vazio muted', 'Os pedidos e as respostas desta pesquisa aparecem aqui quando o Poulenc começar.')); $('pq3-comp').replaceChildren(); return; }
    historico(p); if (!$('pq3-texto')) montarComposer();
  }

  /* ---------- Pedir uma pesquisa ---------- */
  let novoDados = null;
  const projNovo = () => { const d = C.dados(), js = C.projs(); return C.cur() !== 'all' ? C.cur() : (js.find(j => lista(d.pesquisas?.[j.id]).length) || js[0])?.id; };
  function abrirNovo() {
    const f = $('pq-novo'); if (!f) return; if (f.hidden) origemJanela = document.activeElement;
    const d = novoDados || { texto: '', limites: '', tema: '', erros: {} }; novoDados = null;
    $('pqn-texto').value = d.texto; $('pqn-limites').value = d.limites; $('pqn-tema').value = d.tema;
    const D = C.dados(), j = projNovo(), nomes = new Set([...lista(D.topicos?.[j]).map(t => t.nome || t.id), ...lista(D.pesquisas?.[j]).map(([, p]) => p?.topico).filter(Boolean).filter(id => !lista(D.topicos?.[j]).some(t => t.id === id))]);
    $('pqn-temas').replaceChildren(...[...nomes].filter(Boolean).map(n => { const o = document.createElement('option'); o.value = n; return o; }));
    $('pqn-proj').textContent = C.projs().length > 1 ? `Projeto: ${C.nomeProj(j)}` : ''; $('pqn-proj').hidden = C.projs().length < 2;
    ['pqn-texto', 'pqn-limites', 'pqn-tema'].forEach(id => erro(id, d.erros[id] || ''));
    f.hidden = false; document.body.classList.add('pqn-aberta'); C.fundo().forEach(e => { if (e) e.inert = true; }); $('pqn-texto').focus();
  }
  function fecharNovo(voltar = true) {
    const f = $('pq-novo'); if (f.hidden) return; f.hidden = true; document.body.classList.remove('pqn-aberta'); C.fundo().forEach(e => { if (e) e.inert = false; });
    const o = origemJanela; origemJanela = null; if (voltar) (o && document.contains(o) && o.getClientRects().length ? o : $('pq-pedir'))?.focus({ preventScroll: true });
  }
  function erro(id, t) { const c = $(id), e = $(id + '-err'); e.textContent = t; e.hidden = !t; if (t) { c.setAttribute('aria-invalid', 'true'); c.setAttribute('aria-describedby', e.id); } else { c.removeAttribute('aria-invalid'); c.removeAttribute('aria-describedby'); } }
  function enviarNovo() {
    const v = { 'pqn-texto': $('pqn-texto').value.trim(), 'pqn-limites': $('pqn-limites').value.trim(), 'pqn-tema': $('pqn-tema').value.trim() }; let primeiro = null;
    ['pqn-texto', 'pqn-limites', 'pqn-tema'].forEach(id => {
      const m = id === 'pqn-texto' && !v[id] ? 'Escreva o que você quer saber.' : C.doc.test(v[id]) ? ERRO_SIGILO : ''; erro(id, m); if (m && !primeiro) primeiro = id;
    });
    if (primeiro) { $(primeiro).focus(); return; }
    const j = projNovo(), item = C.por(j, { tipo: 'conversa', ptipo: 'nova', para: 'poulenc', texto: v['pqn-texto'].slice(0, 4000), ...(v['pqn-tema'] ? { tema: v['pqn-tema'].slice(0, 80) } : {}), ...(v['pqn-limites'] ? { limites: v['pqn-limites'].slice(0, 600) } : {}) });
    fecharNovo(false); C.abrir(`${j}/fila:${item.id}`); C.redesenhar(); $('pq-pedir').focus(); C.dizer('Pedido enviado ao Poulenc. Ele aparece na lista como "Na fila".');
  }
  function ligarJanela() {
    const f = $('pq-novo'); if (!f || f._ok) return; f._ok = true;
    $('pq-pedir').onclick = () => abrirNovo(); $('pqn-cancelar').onclick = () => fecharNovo();
    $('pqn-form').onsubmit = e => { e.preventDefault(); enviarNovo(); };
    let baixo = false; f.onpointerdown = e => { baixo = e.target === f; }; f.onclick = e => { if (e.target === f && baixo) fecharNovo(); baixo = false; };
    f.onkeydown = e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fecharNovo(); return; }
      if (e.key !== 'Tab') return;
      const l = [...f.querySelectorAll('button,input,textarea,select,a[href],[tabindex]')].filter(x => !x.disabled && x.tabIndex >= 0 && x.getClientRects().length); if (!l.length) return;
      const p = l[0], u = l.at(-1); if (e.shiftKey && document.activeElement === p) { e.preventDefault(); u.focus(); } else if (!e.shiftKey && document.activeElement === u) { e.preventDefault(); p.focus(); }
    };
  }

  const conectar = c => { C = c; ligarJanela(); };
  return { conectar, listaVez: vezDaLista, pintar, balao, naFila, migrar, novas, visto, leitorFila, rotuloFila, recolher: reposicionar, abrirNovo, abrirColuna };
})();
