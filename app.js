'use strict';
const $ = i => document.getElementById(i);
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const btn = (c, x, f) => { const b = el('button', c, x); b.type = 'button'; b.onclick = f; return b; };
const DIA = 1440, ha = m => m < 1 ? 'agora' : m < 60 ? `há ${m} min` : m < DIA ? `há ${Math.floor(m / 60)} h` : m < 2 * DIA ? 'há 1 dia' : `há ${Math.floor(m / DIA)} dias`;
const min = iso => Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60000)) || 0;
const hoje = iso => new Date(iso).toDateString() === new Date().toDateString();
const G = [['wait', 'Esperando você', 'Esperando'], ['run', 'Em andamento', 'Fazendo'], ['queue', 'Na fila', 'Na fila'], ['done', 'Concluídos hoje', 'Feitos']];
const larga = matchMedia('(min-width:1280px)'), m1440 = matchMedia('(min-width:1440px)'), assim = matchMedia('(min-width:1700px)'), cel = matchMedia('(max-width:560px)'); let painelOn = false, dentroAgora = false, vista = 'mesa', aba = 'run'; const lugares = [];
/* menu lateral: reduzido ou aberto, guardado neste aparelho */
const MN_CHAVE = 'central.menu.reduzido'; let mnRed = localStorage.getItem(MN_CHAVE) === '1', mnProjAberto = false; const MN = {};
const mnR = () => painelOn && mnRed;
const compacto = () => painelOn || cel.matches;   // cartões e Equipe do desenho novo: no painel (desktop) e no celular
const GERAL = 'geral';                // a frente de quem não tem outra
const COR = i => `var(--f${i % 5 + 1})`;
let verHoje = false, D = null, J = [], F = [], P = [], PT = [], PA = [], cur = 'all', fr = null, open = null, envOpen = null, useOpen = false, ultimo = null, timer, refazer = false, verF = false, verT = true, abaF = 'dev', fim = null;   // fim: {k, feito, ficou} do formulário de concluir aberto
const draft = {};

/* ---------- dos arquivos para a tela ---------- */
function montar() {
  J = D.projetos; const marcas = Dados.marcas(D);
  F = J.flatMap(j => { const v = D.frentes[j.id] || []; return (v.some(f => f.id === GERAL) ? v : [...v, { id: GERAL, nome: 'Geral' }]).map(f => ({ ...f, k: `${j.id}/${f.id}`, j: j.id })); }).map((f, i) => ({ ...f, cor: COR(i), off: marcas.has('fora:' + f.k), estrela: marcas.has('prioridade:' + f.k) }));
  P = J.flatMap(({ id: j }) => {
    const m = new Map((D.estado[j] || []).map(([id, p]) => [id, { l: [], v: [], ...p, id, j, k: `${j}/${id}`, f: p.f && `${j}/${p.f}`, prim: '' }]));
    const lidas = D.lidas[j] || new Set(), chegou = new Set((D.respostas[j] || []).map(([id]) => id));
    const ev = [...(D.respostas[j] || []).map(([id, e]) => [id, e, lidas.has(id) ? 'read' : 'sent']),
      ...Dados.saida().filter(i => i.projeto === j && !chegou.has(i.id) && !i.conflito).map(i => [i.id, i.evento, i.foi ? 'sent' : i.falhou ? 'falha' : 'pend'])]
      .sort((a, b) => a[0] < b[0] ? -1 : 1);
    for (const [id, e, rc] of ev) {
      let p = m.get(e.pedido);
      if (!p) {
        if (e.tipo !== 'pedido') continue;
        m.set(e.pedido, p = { id: e.pedido, j, k: `${j}/${e.pedido}`, f: e.frente && `${j}/${e.frente}`, s: 'queue', t: e.texto, l: [], v: [], prim: '' });
      }
      if (e.tipo === 'primeiro') p.prim = id;
      if (p.v.includes(id)) continue;                     // a sessão já tratou
      if (p.rc !== 'falha' || rc === 'falha') { p.rc = rc; p.rcId = rc === 'falha' ? id : null; }   // um envio que não saiu continua à vista, mesmo com outro depois dele
      if (e.tipo === 'detalhe') p.pediu = true;           // a pergunta continua aberta
      if (e.tipo === 'pedido') p.l = [[e.em, e.origem || 'Pedido recebido'], ...p.l];
      if (e.tipo === 'cancelar') p.s = 'off';
      if (e.tipo === 'resposta') {
        p.l = [[e.em, p.cmd && e.texto === 'Feito' ? 'Você marcou como feito' : 'Você respondeu: ' + e.texto], ...p.l];
        if (p.s === 'wait') { p.s = 'run'; p.q = p.o = p.cmd = p.c = p.link = null; }
      }
    }
    /* sem frente, ou de uma que não existe: Geral */
    return [...m.values()].map(p => ({ ...p, f: F.some(f => f.k === p.f) ? p.f : `${j}/${GERAL}`, l: p.l.slice(0, 3), m: min(p.l[0]?.[0] || p.criado) }))
      .filter(p => p.s !== 'off');
  });
  /* a proposta da Arquitetura que espera decisão (cartão arq-*, esperando) é sugestão, não pedido: fica fora da Mesa e mora na Arquitetura (PA, com selo no menu). PT guarda todos, para a barra de decisão achar o cartão.
     Decidida, o cartão vira fazendo/fila/concluído e entra na Mesa como trabalho comum. */
  PT = P; PA = P.filter(arqEsperando); P = P.filter(p => !arqEsperando(p));
  const nova = new Map(P.map(p => [p.k, `${p.s}|${p.l.length}|${p.l[0]?.[0] || ''}|${p.rc || ''}`]));
  if (assinAnt) for (const [k, v] of nova) if (assinAnt.get(k) !== v) mudados.add(k);   // cartão novo ou mudado: acende por 2 s
  assinAnt = nova;
  Voz.novas();
}
const arqEsperando = p => p.s === 'wait' && /^arq-/.test(p.id);
let assinAnt = null; const mudados = new Set();
const fila = v => v.sort((a, b) => a.prim < b.prim ? 1 : a.prim > b.prim ? -1 : b.m - a.m);
const doDia = p => p.s !== 'done' || hoje(p.l[0]?.[0] || p.criado);
let sessF = null;   // "Ver os cartões dela": só os pedidos de uma sessão
const V = () => P.filter(p => (cur === 'all' || p.j === cur) && (fr ? p.f === fr : soltas(p)) && doDia(p) && (!sessF || p.de === sessF));
const nome = k => J.find(x => x.id === k)?.nome || k;
const primeiroQueEspera = () => V().filter(p => p.s === 'wait' && !recolhidos.has(p.k)).sort((a, b) => b.m - a.m)[0]?.k || null;
/* em "Todos", mostra o primeiro projeto que tem esse painel */
const painel = q => { const j = cur === 'all' ? J.find(x => D.painel[x.id]?.[q]) : J.find(x => x.id === cur && D.painel[cur]?.[q]); return j && { ...D.painel[j.id][q], j: j.id }; };

/* ---------- avisos e ações ---------- */
const ir = e => e.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
function dizer(x, item) {
  ultimo = item || null; $('toast').classList.remove('ok'); $('toast').hidden = false; $('msg').textContent = x; $('undo').hidden = !item; clearTimeout(timer);
  timer = setTimeout(() => { $('toast').hidden = true; ultimo = null; }, item ? 9800 : 4000);
}
$('undo').onclick = () => {
  const ok = ultimo && Dados.tirar(ultimo.id); montar(); draw(); $('projs').firstChild.focus();
  if (ok) { $('toast').hidden = true; ultimo = null; } else dizer('Já foi enviado. Escreva no pedido para corrigir.');
};
function agir(p, evento, aviso, foco = true, extra = {}) {
  const item = Dados.por(p.j, { pedido: p.id, ...evento }, extra);
  montar(); draw(); (foco && $('b' + p.k) || $('projs').firstChild).focus(); dizer(aviso, item);
}
function responder(p, x) { x = x.trim(); if (!x) return; delete draft[p.k]; agir(p, { tipo: 'resposta', texto: x }, 'Resposta pronta. Enviando em 10 segundos.', true, { base: assinatura(p.j, p.id) }); }
function criar(t, j, origem, frenteDoPedido) {
  if (fr && F.find(f => f.k === fr)?.j !== j) fr = null;
  const p = { j, id: 'p' + Date.now() }; p.k = `${j}/${p.id}`; open = p.k; if (cur !== 'all') cur = j;
  const frente = fr ? fr.slice(j.length + 1) : frenteDoPedido || GERAL, oculta = F.find(f => f.k === `${j}/${frente}`)?.off;
  agir(p, { tipo: 'pedido', texto: t, frente, ...(origem ? { origem } : {}) }, `Pedido criado em ${nome(j)}.${oculta ? ' A frente dele está desabilitada: habilite para ver.' : ''}`);
}

/* ---------- pedido ---------- */
const RC = { pend: 'Enviando em instantes', falha: 'Guardada neste aparelho: sai quando a conexão voltar.', sent: 'Enviada, ainda não lida', read: 'Lida pela IA' };
/* cartão que espera o dono abre sozinho; o que ele recolher fica recolhido neste aparelho até ele abrir de novo */
const RECOLHIDOS = 'central.recolhidos', recolhidos = new Set((() => { try { return JSON.parse(localStorage.getItem(RECOLHIDOS)) || []; } catch { return []; } })());
const guardarRecolhidos = () => { try { localStorage.setItem(RECOLHIDOS, JSON.stringify([...recolhidos].slice(-200))); } catch {} };
function item(p) {
  const w = el('div', 'cartao' + (p.s === 'wait' ? ' espera' : '')), ab = open === p.k || (compacto() && p.s === 'wait' && !recolhidos.has(p.k)), b = btn('row', '', () => { if (p.s === 'wait') { ab ? recolhidos.add(p.k) : recolhidos.delete(p.k); guardarRecolhidos(); } open = ab ? null : p.k; draw(); $('b' + p.k).focus(); }), t = el('b'), f = F.find(x => x.k === p.f);
  t.append(p.t); b.id = 'b' + p.k; b.setAttribute('aria-expanded', ab); if (mudados.has(p.k)) b.classList.add('acende');
  const tg = compacto() ? el('span', 'tags') : t;
  const cf = Dados.saida().find(i => i.conflito && i.projeto === p.j && i.evento.pedido === p.id);
  if (cf) tg.append(el('span', 'stuck', 'Resposta não gravada'));
  if (cur === 'all') tg.append(el('span', 'pj', nome(p.j)));
  if (f) { const x = el('span', 'pj'), i = el('i', 'fd'); i.style.setProperty('--c', f.cor); x.append(i, f.nome); tg.append(x); }
  if (p.de) tg.append(el('span', 'pj de', quem(p.de)));
  if (p.s === 'run' && p.m >= DIA) tg.append(el('span', 'stuck', 'Parado ' + ha(p.m)));
  if (compacto() && p.s === 'queue') { const pos = fila(V().filter(x => x.s === 'queue')).findIndex(x => x.k === p.k) + 1; if (pos) tg.prepend(el('span', 'pos', pos + 'º na fila')); }
  const curto = compacto() && p.s === 'done' && !ab; w.classList.toggle('curto', curto); b.append(t, el('span', 'n', ha(p.m))); if (compacto() && !curto) b.append(tg); if (!curto) b.append(Previsao.linha(p) || '', el('span', 'u', p.q || p.l[0]?.[1] || '')); w.append(b);
  if (compacto() && p.s === 'queue' && !ab && fila(V().filter(x => x.s === 'queue'))[0]?.k !== p.k) w.append(btn('lk fp', 'Fazer primeiro', () => agir(p, { tipo: 'primeiro' }, 'Agora é o primeiro da fila.')));
  if (!ab) return w;
  const d = el('div', 'open');
  if (p.c) d.append(el('p', 'ctx', p.c));
  if (p.link && /^https:\/\//.test(p.link.u)) { const a = el('a', 'lk', p.link.t); a.href = p.link.u; a.target = '_blank'; a.rel = 'noopener noreferrer'; d.append(a); }
  else if (p.link && /^#arquitetura(\/[a-z0-9_-]{1,80})?$/.test(p.link.u)) { const a = el('a', 'lk', p.link.t); a.href = p.link.u; d.append(a); }   // a proposta da Arquitetura abre na própria página
  if (p.cmd) {
    const c = el('div', 'cmd');
    c.append(el('code', '', p.cmd), btn('btn', 'Copiar', async () => { try { await navigator.clipboard.writeText(p.cmd); dizer('Comando copiado.'); } catch { dizer('Não deu para copiar. Selecione o texto do comando.'); } }));
    const g = btn('btn go', 'Feito', () => responder(p, 'Feito')); g.style.justifySelf = 'start'; d.append(c, g);
  }
  if (p.o?.length) { const o = el('div', 'opts'); p.o.forEach(({ r, c }) => { const x = btn('btn', r, () => responder(p, r)); if (c) x.append(el('small', '', c)); o.append(x); }); d.append(o); }
  if (p.d) { const x = el('div', 'det'); x.append(el('b', '', 'Detalhes'), el('p', '', p.d)); d.append(x); }
  if (cf) {
    const n = el('div', 'conflito'), tx = (cf.evento.texto || '').length > 40 ? cf.evento.texto.slice(0, 40) + '…' : cf.evento.texto;
    n.append(el('p', '', `Sua resposta "${tx}" não foi gravada: ${cf.conflito.por ? 'o ' + quem(cf.conflito.por) : 'outra sessão'} atualizou este cartão às ${hh(cf.conflito.em)}.`),
      btn('lk', 'Ver como ficou e responder de novo', () => { Dados.descartar(cf.id); open = p.k; draw(); $('r' + p.k)?.focus(); }));
    n.querySelector('p').title = 'O cartão abaixo já mostra a versão nova. Nada foi gravado por cima dela.'; d.append(n);
  }
  if (p.rc) {
    const r = el('p', 'rc ' + p.rc, (p.pediu ? 'Pedido de detalhes: ' : '') + RC[p.rc]);
    if (p.rc === 'falha' && p.rcId) r.append(btn('lk', 'Cancelar', () => cancelar(p.rcId)));
    d.append(r);
  }
  if (p.s !== 'done') {
    const g = el('form', 'rep'), i = el('textarea'), lb = el('label', '', p.o?.length ? 'Ou escreva outra resposta' : 'Escrever sobre este pedido');
    lb.htmlFor = i.id = 'r' + p.k; i.rows = 1; i.maxLength = 8000; i.value = draft[p.k] || ''; i.oninput = () => { draft[p.k] = i.value; };
    g.append(lb, i, el('button', 'btn', 'Enviar')); g.onsubmit = e => { e.preventDefault(); responder(p, i.value); }; d.append(g);
  }
  const u = el('ul', 'log'); p.l.forEach(([m, x]) => { const l = el('li'); l.append(el('time', '', ha(min(m))), x); u.append(l); }); if (!compacto() || regAbertos.has(p.k) || cf) d.append(u);
  const reg = () => btn('lk', regAbertos.has(p.k) ? 'Esconder o registro' : 'Ver o registro', () => { if (!regAbertos.delete(p.k)) regAbertos.add(p.k); draw(); $('b' + p.k)?.parentNode.querySelector('.reg')?.focus(); }); const verReg = () => { const r = reg(); r.classList.add('reg'); return r; };
  if (compacto() && p.s === 'done') { const a = el('div', 'acts'); a.append(verReg()); d.append(a); }
  if (p.s !== 'done') {
    const a = el('div', 'acts'), mais = btn('lk', p.pediu ? 'Detalhes pedidos' : 'Pedir mais detalhes', () => { const x = (draft[p.k] || '').trim(); delete draft[p.k]; agir(p, { tipo: 'detalhe', texto: x }, 'Detalhes pedidos. O pedido continua aberto.'); });
    mais.disabled = !!p.pediu; if (compacto()) a.append(verReg()); a.append(mais);
    if (p.s === 'queue' && fila(V().filter(x => x.s === 'queue'))[0]?.k !== p.k) a.append(btn('lk', 'Fazer primeiro', () => agir(p, { tipo: 'primeiro' }, 'Agora é o primeiro da fila.')));
    a.append(btn('lk', 'Cancelar pedido', () => agir(p, { tipo: 'cancelar' }, 'Pedido cancelado.', false))); d.append(a);
  }
  w.append(d); return w;
}
function sec([k, t]) {
  let v = V().filter(p => p.s === k); if (!v.length && k !== 'wait') return null;
  if (k === 'run') v.sort((a, b) => (b.m >= DIA) - (a.m >= DIA) || a.m - b.m);
  if (k === 'wait') v.sort((a, b) => b.m - a.m);
  if (k === 'queue') fila(v);
  if (k === 'done') v.sort((a, b) => a.m - b.m);
  const c = el('section', k + (k === 'wait' && v.length ? ' hot' : '')), b = el('div', 'panel'); c.id = 's-' + k; c.append(el('h2', '', t));
  if (v.length) {
    const lim = compacto() && k === 'done' && !verHoje && v.length > 5 ? 5 : v.length;
    v.slice(0, lim).forEach(p => b.append(item(p)));
    if (compacto() && k === 'done' && v.length > 5) b.append(btn('lk mais-hoje', verHoje ? 'Mostrar só os 5 mais recentes' : `Ver os ${v.length} de hoje`, () => { verHoje = !verHoje; draw(); $('s-done')?.querySelector('.mais-hoje')?.focus({ preventScroll: true }); }));
  } else b.append(el('div', 'empty', 'Nada espera você agora.'));
  c.append(b); return c;
}

/* ---------- frentes, projetos, ambientes ---------- */
const soltas = p => !F.find(f => f.k === p.f)?.off;       // de frente habilitada
const dur = m => m < 60 ? `${Math.floor(m)} min` : `${Math.floor(m / 60)} h ${String(Math.floor(m % 60)).padStart(2, '0')}`;
const etapas = f => (D.painel[f.j]?.etapas?.lista || []).filter(e => e.frente === f.id);
/* resumo de uma frente: de quem é a vez, o que está rodando e quantos pedidos tem */
function situacao(f) {
  const a = P.filter(p => p.f === f.k), conta = s => a.filter(p => p.s === s).length, w = conta('wait'), et = etapas(f).find(e => !e.fim);
  const vez = w ? ['voce', 'com você'] : et || conta('run') ? ['ia', 'com a IA'] : conta('queue') ? ['', 'na fila'] : ['', 'livre'];
  const partes = [[w, 'espera você', 'esperam você'], [conta('run'), 'em andamento'], [conta('queue'), 'na fila']].filter(x => x[0]).map(([n, um, v]) => `${n} ${n > 1 && v || um}`);
  return { w, et, vez, texto: partes.join(' · ') || 'Nenhum pedido aberto' };
}
function frentes() {
  const c = $('frentes'), v = F.filter(f => cur === 'all' || f.j === cur); c.hidden = !v.length; if (!v.length) return;
  const vivas = v.filter(f => !f.fim), on = vivas.filter(f => !f.off).sort((a, b) => b.estrela - a.estrela), off = vivas.filter(f => f.off), feitas = v.filter(f => f.fim), p = el('div', 'panel');
  const ver = verF && !mnR();   // com o menu reduzido só aparecem os pontos das frentes
  const h = btn('fh', '', () => { verF = !verF; frentes(); $('fh').focus(); }), r = el('span', 'fs'); h.id = 'fh'; h.setAttribute('aria-expanded', ver);
  if (painelOn) h.title = 'Ver todas as frentes e ajustá-las';
  h.append(el('b', '', painelOn ? 'Trabalho' : 'Frentes'), el('span', 'n', `${on.length} ativa${on.length === 1 ? '' : 's'}`));
  if (!ver) {
    on.forEach(f => { const s = situacao(f), x = el('span', 'ch'), i = el('i', 'fd'); i.style.setProperty('--c', f.cor); x.append(i, f.id === GERAL && cur === 'all' && J.length > 1 ? `${f.nome} · ${nome(f.j)}` : f.nome); if (s.w) { const e = el('em', '', s.w); e.setAttribute('aria-label', `${s.w} esperando você`); x.append(e); } r.append(x); });
    if (on.length && !painelOn) h.append(r);
  }
  if (painelOn) { const hd = el('div', 'mn-lh'); hd.append(h); if (fr) hd.append(btn('lk mn-vt', 'Ver todos', () => setF(null))); p.append(hd); } else p.append(h);
  if (painelOn && !ver && on.length) { const l = el('div', 'p-fl'); on.forEach(f => l.append(linhaFrente(f))); p.append(l); }
  if (ver) {
    /* abas: Em desenvolvimento (habilitadas e desabilitadas) e Concluídas */
    const abas = [['dev', 'Ativas', on.length + off.length], ['fim', 'Concluídas', feitas.length]], tl = el('div', 'abas'), pn = el('div', 'aba');
    tl.setAttribute('role', 'tablist'); tl.setAttribute('aria-label', 'Frentes'); pn.id = 'aba-painel'; pn.setAttribute('role', 'tabpanel'); pn.tabIndex = 0;
    abas.forEach(([k, t, num], i) => {
      const b = btn('ab', '', () => { abaF = k; frentes(); $('aba-' + k).focus(); }); b.append(el('span', '', t), el('span', 'etq', String(num))); b.setAttribute('aria-label', `${t}, ${num}`); b.id = 'aba-' + k; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', abaF === k); b.setAttribute('aria-controls', 'aba-painel'); b.tabIndex = abaF === k ? 0 : -1;
      b.onkeydown = e => { const n = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (n) { e.preventDefault(); abaF = abas[(i + n + abas.length) % abas.length][0]; frentes(); $('aba-' + abaF).focus(); } };
      tl.append(b);
    });
    pn.setAttribute('aria-labelledby', 'aba-' + abaF);
    if (abaF === 'dev') {
      if (on.length + off.length) { const g = el('div', 'fg'); [...on, ...off].forEach(f => g.append(cartao(f))); pn.append(g); const l = linhaDoTempo(on); if (l) pn.append(l); }
      else pn.append(el('p', 'muted vazio', 'Nenhuma frente em desenvolvimento.'));
    } else pn.append(feitas.length ? concluidas(feitas) : el('p', 'muted vazio', 'Nenhuma frente concluída ainda.'));
    p.append(tl, pn);
  }
  c.replaceChildren(p);
  if (fr && !painelOn) { const x = el('p', 'so', `Mostrando só: ${F.find(f => f.k === fr)?.nome || ''}`); x.append(btn('lk', 'Ver todas', () => setF(null))); c.append(x); }
}
function marcar(f, tipo, sim, aviso) {
  Dados.marcar(`${tipo}:${f.k}`, sim); if (tipo === 'fora' && sim && fr === f.k) fr = null;
  montar(); if (!V().some(p => p.k === open)) open = primeiroQueEspera(); draw(); $(`${tipo}-${f.k}`)?.focus(); dizer(aviso);
}
function linhaFrente(f) {
  const s = situacao(f), x = btn('p-f', '', () => setF(fr === f.k ? null : f.k)), t = el('b'), i = el('i', 'fd');
  x.id = 'f-' + f.k; i.style.setProperty('--c', f.cor); x.setAttribute('aria-pressed', fr === f.k); t.append(i, el('span', 'fn', f.nome));
  x.setAttribute('aria-label', `${f.nome}, ${s.texto}`); x.title = f.nome;
  if (f.id === GERAL && cur === 'all' && J.length > 1) t.append(el('span', 'pj', nome(f.j)));
  if (s.w) { const e = el('em', '', s.w); e.setAttribute('aria-label', `${s.w} esperando você`); t.append(e); }
  x.append(t, el('small', '', s.texto)); return x;
}
function cartao(f) {
  const s = situacao(f), d = el('div', 'fc' + (f.off ? ' off' : '') + (f.estrela ? ' pri' : '')), x = btn('fr', '', () => setF(fr === f.k ? null : f.k)), t = el('b'), i = el('i', 'fd');
  x.id = 'f-' + f.k; d.style.setProperty('--fc', f.cor); i.style.setProperty('--c', f.cor); x.setAttribute('aria-pressed', fr === f.k); t.append(i, f.nome); if (cur === 'all' && J.length > 1) t.append(el('span', 'pj', nome(f.j)));
  const l1 = el('span', 'fr-l'); l1.append(t, el('span', 'vez ' + (f.off ? '' : s.vez[0]), f.off ? 'desabilitada' : s.vez[1])); x.append(l1, el('small', '', s.texto));
  const e = btn('est', f.estrela ? '★' : '☆', () => marcar(f, 'prioridade', !f.estrela, f.estrela ? `${f.nome}: sem prioridade.` : `${f.nome}: prioridade.`)); e.id = 'prioridade-' + f.k; e.setAttribute('aria-pressed', !!f.estrela); e.setAttribute('aria-label', 'Prioridade: ' + f.nome);
  const w = btn('sw', '', () => marcar(f, 'fora', !f.off, f.off ? `${f.nome}: habilitada.` : `${f.nome}: desabilitada. Os pedidos dela saíram da tela.`)); w.id = 'fora-' + f.k; w.setAttribute('role', 'switch'); w.setAttribute('aria-checked', !f.off); w.setAttribute('aria-label', 'Mostrar a frente ' + f.nome); w.append(el('i'));
  const comFim = fim?.k !== f.k && f.id !== GERAL;   // com "Marcar como concluída": o botão, a estrela e a chave dividem a 2ª linha (a estrela e a chave descem se faltar largura); sem ele, estrela e chave ficam à direita das contagens
  if (comFim) {
    const b = btn('lk fim', 'Marcar como concluída', () => { fim = { k: f.k, feito: '', ficou: '' }; frentes(); $('fim-feito')?.focus(); }); b.id = 'concluir-' + f.k;
    const fa = el('div', 'fa'), fb = el('div', 'fb'); fb.append(e, w); fa.append(b, fb); d.append(x, fa);
  } else { d.classList.add('sf'); d.append(x, e, w); }
  if (s.et && !f.off) {
    const m = (Date.now() - Date.parse(s.et.inicio)) / 60000, z = el('div', 'et'), l = el('span'); l.append(el('span', '', s.et.nome), el('span', 'n', dur(m) + (s.et.previsto ? ` de ${dur(s.et.previsto)}` : ''))); z.append(l);
    if (s.et.previsto) { const g = el('i', 'pg'), y = el('i'); y.style.width = Math.min(97, m / s.et.previsto * 100) + '%'; g.append(y); z.append(g); } d.append(z);
  }
  if (fim?.k === f.k) d.append(formFim(f, s));
  return d;
}
/* ---------- concluir e reabrir uma frente ---------- */
const quando = iso => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
function formFim(f, s) {
  const g = el('form', 'ff'), campo = (k, rot, dica) => { const l = el('label', '', rot), t = el('textarea'); t.id = l.htmlFor = 'fim-' + k; t.maxLength = 300; t.rows = 2; t.placeholder = dica; t.value = fim[k]; t.oninput = () => { fim[k] = t.value; }; return [l, t]; };
  g.append(...campo('feito', 'O que foi feito', 'Em uma ou duas frases'), ...campo('ficou', 'Como ficou', 'O estado em que a frente termina e o que sobrou, se sobrou'));
  const a = P.filter(p => p.f === f.k && !['done', 'off'].includes(p.s)).length; if (a) g.append(el('p', 'small aviso', `${a} pedido${a > 1 ? 's' : ''} desta frente ainda aberto${a > 1 ? 's' : ''}. Eles continuam na tela.`));
  const bs = el('div', 'acts'), ok = el('button', 'btn go', 'Concluir'); bs.append(ok, btn('btn', 'Cancelar', () => { fim = null; frentes(); $('concluir-' + f.k)?.focus(); })); g.append(bs);
  g.onsubmit = async ev => {
    ev.preventDefault(); const feito = fim.feito.trim(), ficou = fim.ficou.trim();
    if (!feito || !ficou) { dizer('Escreva o que foi feito e como ficou.'); $(feito ? 'fim-ficou' : 'fim-feito').focus(); return; }
    if (DOC.test(feito + ' ' + ficou)) { dizer('Parece ter CPF, CNPJ ou processo. Isso não vai para a Central.'); return; }
    ok.disabled = true; ok.textContent = 'Gravando…';
    try { await Dados.concluirFrente(f.j, f.id, { em: new Date().toISOString(), feito, ficou, de: 'ricardo' }); fim = null; if (fr === f.k) fr = null; dizer(`${f.nome}: concluída.`); await ler(true); $("fh")?.focus(); }
    catch { ok.disabled = false; ok.textContent = 'Concluir'; dizer('Não consegui gravar. Tente de novo.'); }
  };
  return g;
}
function concluidas(v) {
  const d = el('div', 'fz');
  [...v].sort((a, b) => a.fim.em < b.fim.em ? 1 : -1).forEach(f => {
    const x = el('div', 'fzi'), t = el('b'), i = el('i', 'fd'), dl = el('dl'); i.style.setProperty('--c', f.cor); t.append(i, f.nome);
    if (cur === 'all' && J.length > 1) t.append(el('span', 'pj', nome(f.j)));
    t.append(el('span', 'n', ` em ${quando(f.fim.em)}${f.fim.de ? ' · ' + f.fim.de : ''}`));
    dl.append(el('dt', '', 'O que foi feito'), el('dd', '', f.fim.feito || '–'), el('dt', '', 'Como ficou'), el('dd', '', f.fim.ficou || '–'));
    const r = btn('lk', 'Reabrir', async () => { r.disabled = true; try { await Dados.concluirFrente(f.j, f.id, null); dizer(`${f.nome}: reaberta.`); await ler(true); } catch { r.disabled = false; dizer('Não consegui gravar. Tente de novo.'); } });
    r.setAttribute('aria-label', 'Reabrir ' + f.nome); x.append(t, dl, r); d.append(x);
  });
  return d;
}
function linhaDoTempo(v) {
  const zero = new Date().setHours(0, 0, 0, 0), agora = Date.now();
  const linhas = v.map(f => [f, etapas(f).map(e => [Math.max(zero, Date.parse(e.inicio)), e.fim ? Date.parse(e.fim) : agora, e.nome]).filter(e => e[1] > zero)]).filter(x => x[1].length); if (!linhas.length) return null;
  const ini = Math.min(...linhas.flatMap(x => x[1].map(e => e[0]))), tot = Math.max(agora - ini, 60000), hora = t => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const d = el('details', 'lt'); d.open = verT; d.ontoggle = () => { verT = d.open; }; d.append(el('summary', '', 'Linha do tempo de hoje'));
  linhas.forEach(([f, es]) => { const r = el('div', 'ln'), b = el('div'); b.setAttribute('role', 'img'); b.setAttribute('aria-label', es.map(e => `${e[2]}: ${hora(e[0])} a ${hora(e[1])}`).join('; '));
    es.forEach(([a, z, n]) => { const i = el('i'); i.title = `${n}: ${hora(a)} a ${hora(z)}`; i.style.left = (a - ini) / tot * 100 + '%'; i.style.width = `max(3px, ${(z - a) / tot * 100}%)`; i.style.setProperty('--c', f.cor); b.append(i); }); r.append(el('span', '', f.nome), b); d.append(r); });
  const x = el('div', 'ln eixo'), y = el('div'); y.append(el('span', '', hora(ini)), el('span', '', hora(ini + tot / 2)), el('span', '', 'agora ' + hora(agora))); x.append(el('span'), y); d.append(x); return d;
}
function setF(k) { const o = fr; fr = k; naMesa(); if (cel.matches && vista === 'painel' && k) { vista = 'mesa'; barra(); scrollTo({ top: 0 }); } open = primeiroQueEspera(); draw(); ($('f-' + (k || o)) || $('fh'))?.focus(); }
const escolherProj = k => { cur = k; fr = null; envOpen = null; open = primeiroQueEspera(); draw(); };
function projetos() {
  const b = (k, t) => {
    const x = btn('', t, () => { escolherProj(k); const y = $('projs').querySelector('[aria-pressed=true]'); y.focus(); y.scrollIntoView({ block: 'nearest', inline: 'center' }); });
    const n = P.filter(p => p.s === 'wait' && soltas(p) && (k === 'all' || p.j === k)).length; x.setAttribute('aria-pressed', cur === k);
    if (n) { const e = el('em', '', n); e.setAttribute('aria-label', n + ' esperando você'); x.append(e); } return x;
  };
  $('projs').replaceChildren(b('all', 'Todos'), ...J.map(j => b(j.id, j.nome)));
  const o = $('proj'), old = o.value; o.replaceChildren(...J.map(j => new Option(j.nome, j.id)), new Option('Novo projeto…', '+'));
  o.value = cur !== 'all' ? cur : J.some(x => x.id === old) ? old : J[0]?.id || '+'; $('npn').hidden = o.value !== '+';
}
function ambientes() {
  const v = painel('ambientes'), c = $('env'); c.hidden = !v; if (!v) return;
  const r = el('div', 'eb'); r.setAttribute('role', 'group'); r.setAttribute('aria-label', 'Ambientes de ' + nome(v.j));
  v.lista.forEach((a, i) => { const b = btn({ ok: 'ok', atencao: 'at', parado: 'bad' }[a.s] || 'at', '', () => { envOpen = envOpen === i ? null : i; ambientes(); $('env').querySelectorAll('.eb button')[i].focus(); }); b.setAttribute('aria-expanded', envOpen === i); b.append(el('i'), el('b', '', a.nome), el('span', '', a.palavra)); b.title = `${a.nome}: ${a.palavra}`; b.setAttribute('aria-label', `${a.nome}, ${a.palavra}`); r.append(b); });
  c.replaceChildren(r);
  /* o pedido para ligar um ambiente parado fica no detalhe dele (clicar no ambiente); no menu, o pé não cresce */
  const x = v.lista[envOpen]; if (!x) return;
  const d = el('div', 'ed'), a = el('div'); a.append(el('code', '', x.detalhe), el('div', 'muted small', `${nome(v.j)}, atualizado ${ha(min(v.em))}`)); d.append(a);
  if (x.pedido) { const y = P.some(p => p.t === x.pedido && p.s !== 'done'), b = btn('btn', y ? 'Já pedido' : x.pedido, () => criar(x.pedido, v.j)); b.disabled = y; d.append(b); } c.append(d);
}

/* ---------- consumo e indicadores ---------- */
const T = x => x.principal + x.subagentes, mi = n => n && n < 1 ? '<1 mi' : Math.round(n) + ' mi';
function consumo() {
  const c = $('s-use'), u = painel('consumo'); c.hidden = !useOpen; if (!useOpen) return; const b = el('div', 'panel'); c.replaceChildren(el('h2', '', 'Consumo de tokens'), b);
  if (!u) { b.append(el('div', 'empty', 'Ainda sem medição neste projeto.')); return; }
  const g = el('div', 'ug'), L = el('div'), R = el('div'), dias = u.dias.slice(-2), z = dias.at(-1), a = dias.length > 1 && dias[0], mx = Math.max(...dias.map(T), 1), h = el('div', 'big', mi(T(z)));
  if (a && T(a)) { const v = Math.round((T(z) / T(a) - 1) * 100); h.append(el('small', '', (v > 0 ? '+' : '') + v + '% sobre o dia anterior')); } L.append(h);
  dias.forEach(x => { const w = el('div', 'bar'), t = el('span'), q = el('div'); t.append(el('span', '', x.dia), el('span', 'n', mi(T(x)))); [x.principal, x.subagentes].forEach(n => { const i = el('i'); i.style.width = n / mx * 100 + '%'; q.append(i); }); w.append(t, q); L.append(w); });
  const l = el('div', 'leg'); [`Sessões: ${mi(z.principal)}`, `Subagentes: ${mi(z.subagentes)}`].forEach(t => { const y = el('span'); y.append(el('i'), t); l.append(y); }); L.append(l, el('p', 'small muted', `${nome(u.j)}, só neste Mac. Medido ${ha(min(u.em))}.`));
  const o = el('ul', 'tips'); u.sugestoes.forEach(s => { const li = el('li'), d = el('div'), y = P.some(p => p.t === s.t && p.s !== 'done'), x = btn('btn', y ? 'Já pedido' : 'Pedir', () => criar(s.t, u.j, 'Criado pela medição de consumo')); x.disabled = y; x.setAttribute('aria-label', (y ? 'Já pedido: ' : 'Pedir: ') + s.t); d.append(el('b', '', s.t), el('p', '', s.porque)); if (s.ganho) d.append(el('em', '', 'Economia estimada: ' + s.ganho)); li.append(d, x); o.append(li); });
  R.append(el('b', '', 'O que pode reduzir'), u.sugestoes.length ? o : el('p', 'muted', 'Nada fora do normal neste dia.')); g.append(L, R); b.append(g);
}
function indicadores() {
  const by = k => V().filter(p => p.s === k), w = by('wait'), r = by('run'), q = fila(by('queue')), st = r.filter(p => p.m >= DIA).length, u = painel('consumo'), z = u && u.dias.at(-1);
  const sub = { wait: w.length ? 'Mais antigo: ' + ha(Math.max(...w.map(p => p.m))) : 'Tudo respondido', run: st ? st + (st > 1 ? ' parados' : ' parado') : r.length ? 'Tudo andando' : 'Nada em curso', queue: q.length ? 'Próximo: ' + q[0].t : 'Fila vazia', done: by('done').length ? 'Último: ' + ha(Math.min(...by('done').map(p => p.m))) : 'Nenhum ainda' };
  const mk = (k, t, s, n, x, f, aviso) => { const b = btn('tile ' + k, '', f), l = el('span'); l.append(el('span', 'long', t), el('span', 'short', s)); b.setAttribute('aria-label', `${t}: ${n}. ${x}`); b.title = `${t}: ${n}. ${x}`; const sm = el('small', (k === 'run' && st) || aviso ? 'warn' : '', x); sm.title = x; b.append(l, el('strong', '', n), sm); return b; };
  const c = mk('use', 'Consumo do dia', 'Tokens', z ? mi(T(z)) : '–', u ? (u.em && min(u.em) > 120 ? `Medição parada ${ha(min(u.em))}` : 'Ver como reduzir') : 'Sem medição', () => { const vindo = deskV === 'pesq'; naMesa(); useOpen = vindo || !useOpen; consumo(); indicadores(); $('tiles').lastChild.focus(); }, !!(u && u.em && min(u.em) > 120)); c.setAttribute('aria-expanded', useOpen);
  $('tiles').replaceChildren(...G.map(([k, t, s]) => { const b = mk(k, t, s, by(k).length, sub[k], () => { naMesa(); const e = $('s-' + k); if (e) ir(e); }); if (k === 'wait' && !w.length) b.classList.add('zero'); return b; }), c);   // zero esperando: cartão neutro, o âmbar só volta quando há algo
}

/* ---------- pesquisas: apontamentos e resultado de quem pesquisa (central.py pesquisa) ---------- */
const regAbertos = new Set(), pesqAbertas = new Set(), topFechados = new Set();
const diaHora = iso => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const SP = { wait: ['wait', 'Espera você'], run: ['run', 'Em andamento'], done: ['done', 'Concluída'], fila: ['fila', 'Na fila'] };
/* a lista das pesquisas, a mesma para a seção da Mesa e para a tela de Pesquisas do computador */
function pesqItens() {
  return J.filter(j => cur === 'all' || j.id === cur).flatMap(j => (D.pesquisas?.[j.id] || []).map(([id, p]) => {
    const ped = p.pedido && P.find(x => x.k === `${j.id}/${p.pedido}` && x.s === 'wait');
    return { ...p, k: `${j.id}/${id}`, j: j.id, ped, e: ped ? 'wait' : p.s === 'concluida' ? 'done' : 'run', tk: `${j.id}/${p.topico || ''}` };
  }));
}
function pesqGrupos(v) {   // por tema; a que espera você sobe, no tema e na lista inteira
  const ordem = { fila: -1, wait: 0, run: 1, done: 2 }, conta = (l, e) => l.filter(p => p.e === e).length;
  return [...new Set(v.map(p => p.tk))].map(tk => {
    const l = v.filter(p => p.tk === tk).sort((a, b) => ordem[a.e] - ordem[b.e] || (a.em < b.em ? 1 : -1)), [j, id] = tk.split('/');
    return { tk, l, n: (D.topicos?.[j] || []).find(t => t.id === id)?.nome || (id ? id : 'Sem tópico'), j };
  }).sort((a, b) => (conta(b.l, 'wait') > 0) - (conta(a.l, 'wait') > 0) || (a.l[0].em < b.l[0].em ? 1 : -1));
}
function pesquisas() {
  const c = $('s-pesq'), v = pesqItens(), conta = (l, e) => l.filter(p => p.e === e).length;
  c.hidden = !v.length || larga.matches; if (c.hidden) return;   // a partir de 1280 px a leitura é a tela de Pesquisas; abaixo disso a seção segue aqui
  const grupos = pesqGrupos(v);
  const caixa = el('div', 'pq-g');
  grupos.forEach(g => {
    const t = el('details', 'panel pq-t'), s = el('summary'), b = el('b', '', g.n + (cur === 'all' && J.length > 1 ? ' · ' + nome(g.j) : '')), r = el('span', 'muted small');
    r.textContent = ['wait', 'run', 'done'].map(e => [conta(g.l, e), e]).filter(x => x[0]).map(([n, e]) => `${n} ${e === 'wait' ? (n > 1 ? 'esperam você' : 'espera você') : e === 'run' ? 'em andamento' : n > 1 ? 'concluídas' : 'concluída'}`).join(' · ');
    t.open = !topFechados.has(g.tk); t.ontoggle = () => { if (t.open) topFechados.delete(g.tk); else topFechados.add(g.tk); };
    s.append(b, r); t.append(s);
    g.l.forEach(p => {
      const d = el('details', 'pq'), s = el('summary'), x = el('div'), n = (p.apontamentos || []).length, corpo = el('div', 'pq-c'), [cl, rot] = SP[p.e];
      d.open = pesqAbertas.has(p.k); d.ontoggle = () => { if (d.open) pesqAbertas.add(p.k); else pesqAbertas.delete(p.k); };
      x.append(el('b', '', p.titulo)); if (p.resposta) x.append(el('p', 'pq-r', p.resposta));
      x.append(el('div', 'muted small', `${quem(p.de)} · ${n} ${n === 1 ? 'apontamento' : 'apontamentos'} · atualizada ${ha(min(p.em))}`));
      s.append(x, el('span', 'pq-s ' + cl, rot)); d.append(s);
      if (p.ped) corpo.append(btn('lk pq-p', 'Ver a pergunta', () => { cur = p.j; fr = null; open = p.ped.k; draw(); const y = $('b' + p.ped.k); if (y) { ir(y); y.focus({ preventScroll: true }); } }));
      if (p.resultado) { const r = el('div', 'det'); r.append(el('b', '', 'Resultado'), el('p', '', p.resultado)); corpo.append(r); }
      if (n) { const l = el('ul', 'log pq-l'); [...p.apontamentos].reverse().forEach(a => { const li = el('li'), h = el('time', '', diaHora(a.em)); h.dateTime = a.em; li.append(h, el('p', '', a.texto)); l.append(li); }); corpo.append(l); }
      else if (!p.resultado) corpo.append(el('p', 'muted', 'Ainda sem apontamentos.'));
      d.append(corpo); t.append(d);
    });
    caixa.append(t);
  });
  c.replaceChildren(el('h2', '', 'Pesquisas'), caixa);
}

/* ---------- Pesquisas no computador (a partir de 1280 px): trilho, lista por tema e, nas próximas etapas, o leitor ----------
   Mesma massa de dados da seção da Mesa; nenhum campo novo. Fica na mesma página: #pesquisas no endereço liga a tela. */
const quandoCurto = iso => !iso ? '' : hoje(iso) ? 'hoje' : new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
const deskDe = h => h === '#pesquisas' ? 'pesq' : /^#arquitetura(\/|$)/.test(h) ? 'arq' : 'mesa';   // as três telas do menu: Mesa, Pesquisas, Arquitetura
let deskV = deskDe(location.hash);
function irDesk(v, foco) {
  deskV = v; history.replaceState(null, '', v === 'pesq' ? '#pesquisas' : v === 'arq' ? Arq.endereco() : location.pathname + location.search); scrollTo({ top: 0 });
  deskVista(); if (foco) foco();
}
let pqFiltro = 'todas', pqAberta = null, pqEscolheu = false; const pqResp = {};   // pqResp: a resposta dada aqui a uma pesquisa (opção, pergunta e opções do cartão), para mostrar a confirmação depois que o cartão sai da Mesa
const pqVisivel = p => pqFiltro === 'todas' || (p.k === pqAberta && !!pqResp[p.k]) || (pqFiltro === 'decidir' ? p.e === 'wait' : p.e === 'run');
function deskVista() {
  const base = !!D && dentroAgora, on = base && larga.matches && deskV === 'pesq', onA = base && deskV === 'arq', v = $('v-pesq');
  document.body.classList.toggle('pesq-desk', on || (onA && larga.matches)); document.body.classList.toggle('arq-desk', onA); v.hidden = !on; $('v-arq').hidden = !onA;   // pesq-desk também vale para a Arquitetura: é "tela própria, sem a Mesa"
  menuLugar(on ? 'pq-menu' : onA && larga.matches ? 'aq-menu' : null); pintarMenu();
  if (onA) Arq.pintar($('aq-corpo')); else Arq.sair();
  barra();   // dentro da Arquitetura nenhum item da barra de baixo fica marcado
  if (!on) return;
  document.querySelectorAll('.pq2-f').forEach(b => b.setAttribute('aria-pressed', b.dataset.f === pqFiltro));
  pqAberta = PF.migrar(pqAberta);   // o item "Na fila" que virou pesquisa: a leitura passa para ela
  const itens = [...pesqItens(), ...PF.naFila()], grupos = pesqGrupos(itens.filter(pqVisivel)), flat = grupos.flatMap(g => g.l), c = $('pq-grupos');
  if (!flat.some(p => p.k === pqAberta)) pqAberta = flat[0]?.k || null;   // sem escolha (ou a escolhida saiu do filtro): a primeira da lista
  const sel = flat.find(p => p.k === pqAberta), tema = grupos.find(g => g.l.includes(sel))?.n || '';
  if (D.completo !== false) PF.visto(sel);   // abrir a pesquisa é ver as respostas dela: a marca "resposta nova" some (com a carga ainda chegando, a leitura que aparece por ora não conta)
  const sigL = JSON.stringify([pqFiltro, pqAberta, cur, grupos.map(g => [g.n, g.l.map(p => [p.k, p.e, p.em, p.criada, p.titulo, PF.novas(p), p.fila && PF.rotuloFila(p)])])]);
  if (c._sig !== sigL) {   // só redesenha o que mudou: o foco e a posição ficam
    c._sig = sigL; const foco = c.contains(document.activeElement) ? document.activeElement.dataset.k : null;
    c.replaceChildren(...(!itens.length ? [el('p', 'muted vazio', 'Nenhuma pesquisa ainda.')] : !flat.length ? [el('p', 'muted vazio', 'Nenhuma pesquisa neste filtro.')] : grupos.map(g => {
      const caixa = el('section', 'pq2-g'), ul = el('ul', 'pq2-u'); caixa.setAttribute('aria-label', g.n);
      caixa.append(el('div', 'pq2-n', g.n + (cur === 'all' && J.length > 1 ? ' · ' + nome(g.j) : '')));
      g.l.forEach(p => {
        const li = el('li'), b = btn('pq2-r ' + p.e, '', () => { pqAberta = p.k; pqEscolheu = true; deskVista(); PF.listaVez(false, true); }), m = el('span', 'pq2-m'), q = quandoCurto(p.em || p.criada);
        b.dataset.k = p.k; if (p.k === pqAberta) b.setAttribute('aria-current', 'true');
        m.append(el('i'), p.fila ? PF.rotuloFila(p) : `${SP[p.e][1]}${q ? ' · ' + q : ''}`); const nv = PF.novas(p); if (nv) m.append(el('span', 'pq2-nova', nv === 1 ? '1 resposta nova' : `${nv} respostas novas`));
        b.append(el('span', 'pq2-t', p.titulo), m); li.append(b); ul.append(li);
      });
      caixa.append(ul); return caixa;
    })));
    if (foco) c.querySelector(`[data-k="${CSS.escape(foco)}"]`)?.focus({ preventScroll: true });
  }
  pqLeitor(sel, tema); PF.pintar(sel);
}
/* a decisão da pesquisa que espera o dono: a pergunta e as opções vêm do cartão da Mesa (o pedido ligado); responder usa o mesmo caminho da Mesa (responder → agir) e o cartão sai de lá */
function pqDecisao(p, card) {
  const ped = p.ped, resp = pqResp[p.k]; if (!ped && !resp) return null;
  const q = ped ? (ped.q || ped.t) : resp.q, opcoes = ped ? ped.o || [] : resp.o, esc = resp?.r;
  const s = el('section', 'pq2-dec'), top = el('div', 'pq2-dec-t'), h = el('h2', '', `Decisão sua: ${q}`), ns = 'http://www.w3.org/2000/svg', ic = document.createElementNS(ns, 'svg');
  h.id = 'pq-dec-h'; s.setAttribute('aria-labelledby', 'pq-dec-h');
  ic.setAttribute('width', 18); ic.setAttribute('height', 18); ic.setAttribute('viewBox', '0 0 24 24'); ic.setAttribute('fill', 'none'); ic.setAttribute('stroke', 'currentColor'); ic.setAttribute('stroke-width', 2); ic.setAttribute('aria-hidden', 'true');
  const c1 = document.createElementNS(ns, 'circle'), c2 = document.createElementNS(ns, 'path'); c1.setAttribute('cx', 12); c1.setAttribute('cy', 12); c1.setAttribute('r', 9); c2.setAttribute('d', 'M12 7v6M12 17h.01'); ic.append(c1, c2);
  const lk = btn('lk', 'Está na Mesa', () => {
    const k = `${p.j}/${p.pedido}`; cur = p.j; fr = null; open = k; irDesk('mesa'); draw();
    const y = $('b' + k); if (y) { ir(y); y.focus({ preventScroll: true }); }
  }); lk.title = 'Abre o cartão desta pergunta na Mesa.';
  const enviada = !!resp && card?.rc !== 'pend' && card?.rc !== 'falha';   // enviada: o cartão saiu da Mesa e o link some; nos 10 s de desfazer ele fica
  top.append(ic, h); if (!enviada) top.append(lk); s.append(top);
  if (opcoes.length) {
    const o = el('div', 'pq2-ops');
    opcoes.forEach(({ r, c }) => {
      const b = btn('pq2-op', '', () => { pqResp[p.k] = { r, q, o: opcoes }; responder(ped, r); $('pq-conf')?.focus({ preventScroll: true }); });
      b.append(r); if (c) b.append(el('small', '', c));
      if (resp) { b.disabled = true; b.setAttribute('aria-pressed', r === esc); }
      o.append(b);
    });
    s.append(o);
  } else s.append(el('p', 'muted small', 'Esta pergunta se responde na Mesa.'));
  if (resp) {
    const rc = card?.rc, t = rc === 'falha' ? RC.falha : rc === 'pend' ? `Enviando a resposta ao Poulenc: ${esc}. Dá para desfazer pelo aviso.` : `Resposta enviada ao Poulenc: ${esc}. O cartão sai da Mesa.`;
    const m = el('div', 'pq2-conf', t); m.id = 'pq-conf'; m.tabIndex = -1; m.setAttribute('role', 'status'); s.append(m);
  }
  return s;
}
const pqVoltar = () => btn('lk pq-voltar', 'Voltar à lista', () => PF.listaVez(true, true));
const pqBarra = () => { const b = el('div', 'pq-barra'); b.append(pqVoltar(), btn('btn pq-falar-ab', 'Falar com o Poulenc', () => PF.abrirColuna())); return b; };   // barra fina presa no topo da leitura quando a coluna do Poulenc é só um botão (abaixo de 1700 px com a conversa, ou sem espaço)   // só aparece quando a lista está escondida (Conversa geral aberta e pouco espaço)
function pqLeitor(p, tema) {
  const c = $('pq-leitor'), card = p && p.pedido ? P.find(x => x.k === `${p.j}/${p.pedido}`) : null, sig = JSON.stringify([p, tema, p && pqResp[p.k], card?.rc, card?.s]);
  if (c._sig === sig) return; c._sig = sig;
  if (!p) { c.replaceChildren(el('p', 'muted', 'Nenhuma pesquisa para ler.')); return; }
  if (p.fila) { c.setAttribute('aria-labelledby', 'pq-h'); c.replaceChildren(pqBarra(), ...PF.leitorFila(p, tema)); return; }
  if (p.ped) delete pqResp[p.k];   // o cartão voltou a esperar (desfez): a decisão volta inteira
  const ap = p.apontamentos || [], n = ap.length, q = quandoCurto(p.em || p.criada), cab = el('div', 'pq2-cab'), meta = el('div', 'pq2-meta');
  const sit = `${p.s === 'concluida' ? (q === 'hoje' ? 'Concluída hoje' : 'Concluída em ' + q) : 'Em andamento'} · ${n ? plural(n, 'apontamento', 'apontamentos') : 'sem apontamentos'}`;
  meta.append(el('span', 'pq2-tag', tema)); if (p.e === 'wait') meta.append(el('b', 'pq2-esp', 'Espera você')); meta.append(el('span', p.e === 'wait' ? 'pq2-sec2' : '', sit));
  const h = el('h2', 'pq2-h', p.titulo); h.id = 'pq-h'; h.tabIndex = -1; cab.append(meta, h); if (p.resposta) cab.append(el('p', 'pq2-resp', p.resposta));
  const nos = [pqBarra(), cab], dec = pqDecisao(p, card); if (dec) nos.push(dec);
  if (p.resultado) { const s = el('section', 'pq2-sec'), t = el('h3', '', 'Resultado'); s.append(t, el('p', 'pq2-res', p.resultado)); nos.push(s); }
  const s = el('section', 'pq2-sec'), t = el('h3', '', 'Apontamentos'); s.append(t);
  if (n) { const ol = el('ol', 'pq2-ap'); ap.forEach(a => { const li = el('li'), pt = el('span', 'pq2-pt'), tx = el('span'), d = el('time', '', `${quandoCurto(a.em)} · ${hh(Date.parse(a.em))}`); d.dateTime = a.em; pt.append(el('i'), el('b')); tx.append(d, el('span', '', a.texto)); if (a.id) li.dataset.ap = a.id; li.append(pt, tx, PF.balao(a)); ol.append(li); }); s.append(ol); }
  else s.append(el('p', 'muted', 'Ainda sem apontamentos.'));
  nos.push(s); c.setAttribute('aria-labelledby', 'pq-h'); c.replaceChildren(...nos);
}
document.querySelectorAll('.pq2-f').forEach(b => { b.onclick = () => { pqFiltro = b.dataset.f; deskVista(); }; });
const naMesa = () => { if (deskV !== 'mesa') irDesk('mesa'); };   // quem usa o menu na tela de Pesquisas e pede algo da Mesa volta primeiro para ela
addEventListener('hashchange', () => { deskV = deskDe(location.hash); if (deskV === 'arq') Arq.abrirPeloEndereco(location.hash); deskVista(); });

/* a Arquitetura (arquitetura.js): o que ela precisa da página, e só isso */
Arq.conectar({
  dados: () => D?.arquitetura,
  proj: () => cur !== 'all' ? cur : (J.find(j => D.arquitetura?.[j.id]?.length) || J[0])?.id,
  nomeProj: () => nome(cur !== 'all' ? cur : (J.find(j => D.arquitetura?.[j.id]?.length) || J[0])?.id),
  carga: () => Dados.servidor.ativo() ? Dados.servidor.estadoPasta('arquitetura') : 'desligado',
  carregar: () => Dados.servidor.carregarPasta('arquitetura').catch(() => {}),
  mudou: () => deskVista(),
  endereco: () => history.replaceState(null, '', Arq.endereco()),
  card: (j, id) => PT.find(x => x.k === `${j}/${id}`),
  resps: j => {   // as respostas do dono: as que o servidor já tem e as que ainda estão na caixa de saída
    const chegou = new Set((D.respostas[j] || []).map(([id]) => id));
    return [...(D.respostas[j] || []).filter(([, e]) => e.tipo === 'resposta').map(([id, e]) => ({ id, pedido: e.pedido, texto: e.texto, em: e.em, pend: false })),
      ...Dados.saida().filter(i => i.projeto === j && !chegou.has(i.id) && !i.conflito && i.evento.tipo === 'resposta').map(i => ({ id: i.id, pedido: i.evento.pedido, texto: i.evento.texto, em: i.evento.em, pend: !i.foi }))].sort((a, b) => a.id < b.id ? -1 : 1);
  },
  responder: (card, texto) => { responder(card, texto); $('aq-conf')?.focus({ preventScroll: true }); },
  criar: (texto, j, origem) => criar(texto, j, origem, 'arquitetura'),
  pedidoAberto: texto => P.some(p => p.t === texto && p.s !== 'done'),
  pedidos: () => P.filter(p => p.s !== 'done' && /^(Pedir ao Fauré|Atualizar o retrato da arq|Medir |Fazer o mapa )/.test(p.t || '')).map(p => p.k).join(),
  fundo: () => FUNDO(),
});
PF.conectar({
  escolheu: () => pqEscolheu,
  dados: () => D, projs: () => J, cur: () => cur, nomeProj: nome, doc: { test: t => DOC.test(t) }, dizer, fundo: () => FUNDO(),
  por: (j, ev) => Dados.por(j, ev), saida: () => Dados.saida(), descartar: id => Dados.descartar(id), tirar: id => Dados.tirar(id),
  redesenhar: () => { montar(); draw(); }, abrir: k => { pqAberta = k; }, curto: quandoCurto, ha, soUma: () => { if (cvAberta) { cvAberta = false; localStorage.setItem(CV_ABERTA, '0'); conversa(); } }, espaco: () => ({ conv: cvAberta ? (assim.matches ? 536 : 392) : 0, menu: mnR() })   // a margem que a Conversa geral tira da tela: 536 px a partir de 1700, 392 abaixo,
});
if (deskV === 'arq') Arq.abrirPeloEndereco(location.hash);
$('aq-volta').onclick = () => irDesk('mesa');

/* ---------- desenhar sem tirar o foco de quem está escrevendo ---------- */
function draw() {
  projetos(); frentes(); ambientes(); indicadores(); consumo(); pesquisas(); deskVista(); conversa();
  const A = el('div'), B = el('div');[[A, 0], [B, 1], [B, 2], [B, 3]].forEach(([c, i]) => { const s = sec(G[i]); if (s) c.append(s); });
  const L = $('lists');
  if (painelOn) { const C = B, D3 = el('div'); [...B.children].forEach(s => { if (s.id === 's-queue' || s.id === 's-done') D3.append(s); }); const vaz = !V().some(p => p.s === 'wait'); L.className = vaz ? 'tres dois' : 'tres'; L.replaceChildren(...(vaz ? [el('p', 'nada-espera', 'Nada espera você agora')] : [A]), ...[C, D3].filter(c => c.children.length)); }
  else if (cel.matches) { const at = [...B.children].find(s => s.id === 's-' + aba); L.className = 'cel'; const so = fr ? el('p', 'so', `Mostrando só: ${F.find(f => f.k === fr)?.nome || ''}`) : null; if (so) so.append(btn('lk', 'Mostrar todas', () => setF(null))); L.replaceChildren(...(so ? [so] : []), V().some(p => p.s === 'wait') ? A : el('p', 'nada-espera', 'Nada espera você agora'), abas(), at || el('p', 'muted vazio', 'Nada aqui agora.')); }
  else { L.className = B.children.length ? '' : 'one'; L.replaceChildren(A, ...(B.children.length ? [B] : [])); }
  if (sessF) { const so = el('p', 'so sf', `Mostrando só os pedidos de ${quem(sessF)}. `); so.append(btn('lk', 'Mostrar todos', () => { sessF = null; draw(); $('projs').querySelector('[aria-pressed=true]')?.focus(); })); L.prepend(so); }
  equipe(); if (sdAberta) sessao(); abaPainel(); barra();
  mudados.clear();
}
function redesenhar() {
  if (!D) return;
  if ($('ask').contains(document.activeElement)) { refazer = true; return; }
  refazer = false; const a = document.activeElement, id = a?.id, s = a?.selectionStart, y = scrollY; montar(); draw();
  if (id && $(id) && document.activeElement !== $(id)) { $(id).focus({ preventScroll: true }); if (s != null) try { $(id).setSelectionRange(s, s); } catch { /* campo sem seleção */ } }
  scrollTo(0, y);
}
$('ask').addEventListener('focusout', () => setTimeout(() => { if (refazer) redesenhar(); }));

/* ---------- pedir ---------- */
const folha = o => { $('ask').classList.toggle('on', o); $('fab').hidden = o; if (o) $('novo').focus(); };
$('fab').onclick = () => folha(true); $('close').onclick = () => { folha(false); $('fab').focus(); };
addEventListener('keydown', e => { if (e.key === 'Escape' && $('ask').classList.contains('on')) $('close').click(); });
$('proj').onchange = () => { const n = $('proj').value === '+'; $('npn').hidden = !n; if (n) $('npn').focus(); };
$('ask').onsubmit = async e => {
  e.preventDefault(); const t = $('novo').value.trim(); let j = $('proj').value; if (!t) { $('novo').focus(); return; }
  if (j === '+') {
    const n = $('npn').value.trim(); if (!n) { $('npn').focus(); return; }
    j = n.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'p' + Date.now();
    if (!J.some(x => x.id === j)) {
      dizer('Criando o projeto…');
      try { await Dados.novoProjeto(j, n); D.projetos.push({ id: j, nome: n }); } catch { dizer('O projeto não foi criado. Tente de novo.'); return; }
    }
    $('npn').value = '';
  }
  $('novo').value = ''; document.activeElement.blur(); folha(false); montar(); criar(t, j);
};

/* ---------- conversa: Ricardo e as sessões num chat; as sessões leem pela escuta com --nome ---------- */
const SESSOES = ['ravel', 'satie', 'debussy', 'poulenc', 'faure'], DOC = /(?<![\w-])(?:\d{3}\.\d{3}\.\d{3}-\d{2}|\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}|\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}|\d{11}|\d{14})(?![\w-])/;
const CV_ABERTA = 'central.conversa.aberta', CV_VISTA = 'central.conversa.vista.', CV_ENTRE = 'central.conversa.entre';
let cvDestino = 'todos', rolar = true, cvAberta = localStorage.getItem(CV_ABERTA) === '1', limparEm = 0, cvEntre = localStorage.getItem(CV_ENTRE) === '1', anexosPend = [], subindo = false;
const ANEXO_MAX = 10 * 1024 * 1024, urls = new Map();
const tamanho = n => n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1)} MB`;
const nomeDeArquivo = n => (n || 'arquivo').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '_').slice(-80);
/* baixa uma vez e guarda o endereço local do arquivo */
function urlDe(x) {
  if (!urls.has(x.caminho)) urls.set(x.caminho, Dados.arquivo(x.caminho, x.tipo).then(b => URL.createObjectURL(b), e => {
    // falha permanente (não existe, nome inválido, apagado) fica guardada e não é pedida de novo a cada redesenho; falha passageira (rede, 429, 5xx) tenta de novo depois de 30 s
    if (![400, 404, 410].includes(e.status)) setTimeout(() => urls.delete(x.caminho), 30000);
    throw e;
  }));
  return urls.get(x.caminho);
}
function anexosDe(m) {
  const w = el('div', 'cv-ax');
  (m.anexos || []).forEach(x => {
    if (/^image\//.test(x.tipo)) {
      const a = el('a', 'cv-img'), i = el('img'); i.alt = x.nome; a.title = x.nome; a.target = '_blank'; a.rel = 'noopener';
      if (x.local) i.src = a.href = x.local; else urlDe(x).then(u => { i.src = a.href = u; if (rolar) { const l = document.querySelector('.cv-lista'); if (l) l.scrollTop = l.scrollHeight; } }).catch(() => a.replaceWith(el('span', 'cv-arq', 'Imagem indisponível')));
      a.append(i); w.append(a);
    } else {
      const b = btn('cv-arq', `${x.nome} · ${tamanho(x.tamanho || 0)}`, async () => {
        try { const a = el('a'); a.href = x.local || await urlDe(x); a.download = x.nome; document.body.append(a); a.click(); a.remove(); } catch { dizer('Não deu para baixar o arquivo.'); }
      }); b.title = 'Baixar'; w.append(b);
    }
  });
  return w;
}
function juntarArquivos(lista) {
  const v = [...lista].filter(f => f && f.size); if (!v.length) return false;
  const grandes = v.filter(f => f.size > ANEXO_MAX); if (grandes.length) dizer(`Passa de 10 MB: ${grandes.map(f => f.name || 'arquivo').join(', ')}`);
  const novos = v.filter(f => f.size <= ANEXO_MAX).map(f => ({ f, nome: nomeDeArquivo(f.name || (f.type.startsWith('image/') ? `imagem.${f.type.split('/')[1]}` : 'arquivo')), local: URL.createObjectURL(f) }));
  // ligado o servidor, o tipo é conferido antes de qualquer envio: ele só aceita algumas extensões
  const recusados = Dados.servidor.ativo() ? novos.filter(p => !Dados.servidor.aceito(p.nome)) : [];
  if (recusados.length) { recusados.forEach(p => URL.revokeObjectURL(p.local)); dizer(`O servidor não aceita este tipo de arquivo: ${recusados.map(p => p.nome).join(', ')}. Aceita ${Dados.servidor.tiposAceitos().join(', ')}.`); }
  anexosPend.push(...novos.filter(p => !recusados.includes(p)));
  conversa(); $('cv-texto')?.focus(); return true;
}
const projDaConversa = () => cur !== 'all' ? cur : J.find(j => D.conversa?.[j.id]?.length)?.id || J[0]?.id;
/* "limpar" guarda até onde a conversa foi limpa (marca no vista.json, vale em todos os aparelhos); nada é apagado */
const limpaAte = j => [...Dados.marcas(D)].filter(k => k.startsWith(`limpa:${j}:`)).map(k => k.slice(j.length + 7)).sort().at(-1) || '';
/* Ordem e "já vi" da conversa: pela hora do servidor + id (Dados.ordem), nunca só pelo id, que a sessão escolhe.
   Marcas antigas (só o id, 13 dígitos) continuam valendo pela comparação antiga até serem trocadas. */
const antiga = m => /^\d{13}-/.test(m);
const depoisDe = (m, marca) => antiga(marca) ? m.id > marca : m.ord > marca;
function falas(j) {
  const chegou = new Set((D.conversa?.[j] || []).map(([id]) => id)), ate = limpaAte(j);
  return [...(D.conversa?.[j] || []).map(([id, m]) => ({ id, ...m, de: m.de || 'ricardo', ord: Dados.ordem(id, m) })),
    ...Dados.saida().filter(i => i.projeto === j && i.evento.tipo === 'conversa' && !chegou.has(i.id)).map(i => ({ id: i.id, ...i.evento, de: 'ricardo', ord: Dados.ordem(i.id, i.evento), pend: !i.foi, falhou: !i.foi && i.falhou, recusado: !!i.recusado, motivo: i.motivo, tecnico: i.tecnico }))]
    .filter(m => depoisDe(m, ate)).sort((a, b) => a.ord < b.ord ? -1 : 1);
}
/* a conversa é do dono: o que ele disse, o que é para ele e o que é para todos. Fala de sessão para sessão só aparece com a faixa "Mostrar" ligada (vale por aparelho).
   Fala sem destinatário não se classifica: fica à vista. Só a tela muda; nada do que é enviado ou guardado no servidor. */
const meuAssunto = m => m.de === 'ricardo' || m.para === 'ricardo' || m.para === 'todos' || !m.para;
/* faixa da fila de falas: no alto da conversa aberta; recolhida, o botão do canto diz quem está falando. O download das vozes vem para cá. */
function salvarVozProg() { const z = $('voz-prog'), c = $('conversa'); if (z && c.contains(z)) $('voz-bloco').append(z); }
function pintarFala() {
  salvarVozProg(); const c = $('conversa'), s = Voz.fala(), ativo = s.on && (s.tocando || s.esperando || s.baixando !== null || s.preparando);
  c.querySelector('.cv-fala')?.remove(); c.querySelector('.cv-quem')?.remove();
  const cor = s.quem ? `var(--f${SESSOES.indexOf(s.quem) % 5 + 1 || 3})` : 'var(--accent)';
  if (cvAberta && painelOn) {
    const cab = c.querySelector('.cv-cab');
    if (cab && ativo) {
      const f = el('div', 'cv-fala'), t = el('span', 'cv-ft'), n = s.esperando;
      f.setAttribute('role', 'status'); f.style.setProperty('--c', cor);
      if (s.tocando) {
        const b = el('span', 'cv-bars'); b.setAttribute('aria-hidden', 'true'); b.append(el('i'), el('i'), el('i')); if (s.pausada) b.classList.add('par');
        t.append(el('b', '', s.quem ? quem(s.quem) : 'Fala'), ` ${s.pausada ? 'em pausa' : 'falando'}`, el('span', 'muted', n ? ` · ${n} ${n > 1 ? 'falas esperam' : 'fala espera'}` : ' · última da fila'));
        f.append(b, t, btn('cv-fb', s.pausada ? 'Continuar' : 'Pausar', () => Voz.pausar()), btn('cv-fb', 'Pular', () => Voz.pular()));
      } else if (s.baixando !== null || s.preparando) t.append(el('b', '', 'Voz'), ' chegando', n ? el('span', 'muted', ` · ${n} ${n > 1 ? 'falas esperam' : 'fala espera'}`) : ''), f.append(t);
      else t.append(el('b', '', 'Fila de falas'), el('span', 'muted', ` · ${n} ${n > 1 ? 'esperam' : 'espera'}`)), f.append(t);
      cab.append(f);
    }
  } else if (!cvAberta && ativo && s.tocando) {
    const t = c.querySelector('.cv-tit'); if (t) { const q = el('span', 'cv-quem', (s.quem ? quem(s.quem) : 'Fala') + (s.pausada ? ' em pausa' : ' falando')); q.style.color = cor; t.insertBefore(q, t.querySelector('.cv-seta')); }
  }
  lugarVozProg();
}
function lugarVozProg() {
  const z = $('voz-prog'), f = $('conversa').querySelector('.cv-fala'), alvo = f || $('voz-bloco'), h = document.querySelector('header');
  z.classList.toggle('faixa-voz', !painelOn && cel.matches);   // celular: faixa de uma linha abaixo do cabeçalho
  if (!painelOn && cel.matches && h) { if (z.previousElementSibling !== h) h.after(z); return; }
  if (alvo && z.parentNode !== alvo) alvo.append(z);
}
function conversa() {
  salvarVozProg(); const c = $('conversa'), j = projDaConversa(); c.hidden = !j; if (!j) return;
  const todas = falas(j), ocultas = todas.filter(m => !meuAssunto(m)).length, v = (cvEntre ? todas : todas.filter(meuAssunto)).slice(-60), vista = localStorage.getItem(CV_VISTA + j) || '';
  if (cvAberta && v.length) localStorage.setItem(CV_VISTA + j, v.at(-1).ord);
  const naoLidas = cvAberta ? 0 : v.filter(m => m.de !== 'ricardo' && depoisDe(m, vista)).length;
  c.classList.toggle('aberta', cvAberta); document.body.classList.toggle('cv-aberta', cvAberta); PF.recolher(); if (!cvAberta) { document.body.classList.remove('painel-sobre'); $('aba-painel').setAttribute('aria-expanded', false); } if (D && typeof abaPainel === 'function') abaPainel();
  const topo = el('div', 'cv-topo'), t = btn('cv-tit', '', () => { cvAberta = !cvAberta; localStorage.setItem(CV_ABERTA, cvAberta ? '1' : '0'); rolar = true; conversa(); $('cv-tit').focus(); });
  t.id = 'cv-tit'; t.setAttribute('aria-expanded', cvAberta); t.append(el('b', '', 'Conversa'));
  if (naoLidas) { const e = el('em', '', naoLidas); e.setAttribute('aria-label', `${naoLidas} nova${naoLidas > 1 ? 's' : ''}`); t.append(e); }
  { const z = el('span', 'cv-seta', cvAberta ? 'Recolher' : 'Abrir'); t.append(z); } topo.append(t);
  if (cvAberta && v.length) {
    const confirmar = Date.now() - limparEm < 5000, l = btn('lk cv-limpar', confirmar ? 'Confirmar limpeza' : 'Limpar', () => {
      if (Date.now() - limparEm >= 5000) { limparEm = Date.now(); conversa(); $('cv-limpar').focus(); setTimeout(() => { if (Date.now() - limparEm >= 5000) conversa(); }, 5100); return; }
      limparEm = 0; const velho = [...Dados.marcas(D)].filter(k => k.startsWith(`limpa:${j}:`));
      velho.forEach(k => Dados.marcar(k, false)); Dados.marcar(`limpa:${j}:${v.at(-1).ord}`, true); conversa(); dizer('Conversa limpa. As sessões continuam com o histórico.');
    });
    l.id = 'cv-limpar'; l.title = 'Some da tela em todos os aparelhos. Nada é apagado do histórico.'; topo.append(l);
  }
  if (!cvAberta) { c.replaceChildren(topo); pintarFala(); return; }
  /* nada mudou para quem olha (mesmas mensagens e situações, mesmo minuto): não reconstrói, e a rolagem de quem lê as antigas nem é tocada */
  const S0 = Dados.servidor, assinatura = JSON.stringify([j, naoLidas, Math.floor(Date.now() / 60000), S0.ativo(), S0.pausado?.(), cvEntre, ocultas, anexosPend.length, subindo, limparEm > 0, (c._novas || []).length, v.map(m => [m.id, m.pend, m.falhou, m.recusado, m.copiado, !!m.conflito])]);
  const velha = c.querySelector('.cv-lista');
  if (velha && !rolar && c._assinatura === assinatura) return;
  c._assinatura = assinatura;
  /* a posição vem da própria lista, no instante de reconstruir (não de um valor guardado antes) */
  /* "no fim" = ainda grudado no fim (e não subiu desde que grudou) ou a menos de 24 px dele. Crescer depois (imagem, fonte, teclado do celular) não solta. */
  const distFim = l => l.scrollHeight - l.clientHeight - l.scrollTop;
  const noFim = !velha || (c._grudado && velha.scrollTop >= (c._st ?? 0) - 2) || distFim(velha) <= 24, topoVivo = velha ? velha.scrollTop : 0;
  const lista = el('div', 'cv-lista'); lista.setAttribute('role', 'log'); lista.setAttribute('aria-label', 'Mensagens');
  /* mensagem nova: acende por 2 s; se a pessoa subiu a lista, a tela não rola e uma pílula avisa */
  const jaVistas = c._vistas, ult = v.at(-1), chegou = c._ultima ? v.filter(m => m.id > c._ultima && m.de !== 'ricardo') : [];
  const seguir = rolar || (ult && c._ultima && ult.id > c._ultima && (noFim || ult.de === 'ricardo'));
  c._novas = seguir ? [] : [...(c._novas || []), ...chegou];
  c._vistas = new Set(v.map(m => m.id));
  if (ocultas) {
    const fx = el('div', 'cv-faixa'), tg = btn('lk', cvEntre ? 'Esconder' : 'Mostrar', () => { cvEntre = !cvEntre; localStorage.setItem(CV_ENTRE, cvEntre ? '1' : '0'); rolar = true; conversa(); $('cv-entre')?.focus({ preventScroll: true }); });
    tg.id = 'cv-entre'; tg.setAttribute('aria-label', cvEntre ? 'Esconder a conversa entre as sessões' : `Mostrar ${ocultas > 1 ? 'as ' + ocultas + ' falas' : 'a fala'} entre as sessões`);
    fx.append(el('span', '', cvEntre ? 'Mostrando a conversa entre as sessões' : `${ocultas} ${ocultas > 1 ? 'falas entre as sessões escondidas' : 'fala entre as sessões escondida'}`), tg); lista.append(fx);
  }
  if (!v.length) lista.append(el('p', 'empty', 'Nenhuma mensagem ainda.'));
  v.forEach(m => {
    /* com o servidor ligado, a mensagem recusada ou esperando na fila ganha borda e uma linha de situação (texto na cor normal) */
    const rec = !!m.recusado, fila = !rec && m.pend && m.falhou, S = Dados.servidor;
    const eu = m.de === 'ricardo', x = el('div', 'cv-m' + (eu ? ' eu' : '') + (meuAssunto(m) ? '' : ' cv-entre-ses') + (rec ? ' rec' : fila ? ' fila' : m.pend ? ' pend' : '')), h = el('div', 'cv-h');
    const alvo = m.para === 'todos' ? 'todos' : m.para === 'ricardo' ? 'você' : quem(m.para);
    h.append(el('b', '', eu ? 'Você' : quem(m.de)), el('span', '', `${eu || m.para !== 'ricardo' ? 'para ' + alvo + ' · ' : ''}${m.pend && !fila && !rec ? (m.falhou ? 'não foi, tentando de novo' : 'enviando') : ha(min(m.em))}`));
    x.style.setProperty('--c', eu ? 'var(--accent)' : `var(--f${SESSOES.indexOf(m.de) % 5 + 1 || 3})`); if (rec || fila) x.style.setProperty('--c', rec ? 'var(--bad)' : 'var(--warn)');
    if (jaVistas && !jaVistas.has(m.id) && !eu) x.classList.add('acende');
    x.append(h); if (m.texto) x.append(el('p', '', m.texto)); if (m.anexos?.length) x.append(anexosDe(m));
    if (rec || fila) {
      const s = el('div', 'cv-sit', rec ? m.motivo || 'O servidor recusou esta mensagem.' : S.ativo() && S.pausado() ? `Guardada: sai às ${hh(S.pausaHora())}.` : S.ativo() ? 'Guardada: sai quando o servidor voltar.' : 'Guardada neste aparelho: sai quando a conexão voltar.');
      if (rec && m.tecnico) s.title = m.tecnico; x.append(s);
      if (fila) x.append(btn('lk', 'Cancelar', () => cancelar(m.id)));
    }
    if (rec) {
      const ac = el('div', 'cv-ac');
      ac.append(btn('lk', 'Copiar o texto', () => { navigator.clipboard?.writeText(m.texto || '').then(() => { dizer('Texto copiado.'); Dados.marcarItem(m.id, { copiado: true }); pintarEstado(); }, () => dizer('Não deu para copiar.')); }), btn('lk', 'Apagar', () => cancelar(m.id)));
      x.append(ac);
    }
    lista.append(x);
  });
  const g = el('form', 'cv-f'), tx = el('textarea'), bs = el('div', 'cv-bs'), pend = el('div', 'cv-pend'), arq = el('input');
  arq.type = 'file'; arq.multiple = true; arq.hidden = true; arq.id = 'cv-arq'; arq.onchange = () => { juntarArquivos(arq.files); arq.value = ''; };
  anexosPend.forEach((p, i) => {
    const c = el('span', 'cv-chip'); if (p.f.type.startsWith('image/')) { const im = el('img'); im.src = p.local; im.alt = ''; c.append(im); }
    c.append(el('span', '', `${p.nome} · ${tamanho(p.f.size)}`));
    const x = btn('cv-tirar', '×', () => { URL.revokeObjectURL(p.local); anexosPend.splice(i, 1); conversa(); $('cv-texto')?.focus(); }); x.setAttribute('aria-label', 'Tirar ' + p.nome); c.append(x); pend.append(c);
  });
  tx.id = 'cv-texto'; tx.rows = 2; tx.maxLength = 4000; tx.placeholder = 'Escreva uma mensagem'; tx.setAttribute('aria-label', 'Mensagem');
  tx.value = draft.conversa || ''; tx.oninput = () => { draft.conversa = tx.value; };
  const enviar = async para => {
    const bruto = tx.value, x = bruto.trim(); if (subindo) return; if (!x && !anexosPend.length) { tx.focus(); return; }
    if (DOC.test(x)) { dizer('Parece ter CPF, CNPJ ou processo. Isso não vai para a Central.'); return; }
    let anexos = [];
    if (anexosPend.length) {
      subindo = true; conversa(); const base = `${Date.now()}`;
      const lista = [...anexosPend];   // o que o envio leva é o que estava na tela ao clicar: tirar ou juntar anexos durante o envio não muda esta mensagem
      try {
        // um de cada vez (o servidor aceita 2 envios por chave); cada anexo guarda a chave de idempotência e o resultado, então
        // tentar de novo depois de uma falha não envia outra vez o que já subiu
        for (const [i, p] of lista.entries()) {
          if (!p.res) { p.idem ??= `${base}-${i}-${Math.random().toString(36).slice(2, 10)}`; p.res = await Dados.anexar(j, p.nome, p.f, `${base}-${i}-`, p.idem); }
          urls.set(p.res.caminho, Promise.resolve(p.local)); anexos.push({ nome: p.nome, tipo: p.res.tipo, tamanho: p.res.tamanho, caminho: p.res.caminho });
        }
      } catch (e) { subindo = false; conversa(); dizer(Dados.motivoAnexo(e)); return; }
      subindo = false; anexosPend = anexosPend.filter(p => !lista.includes(p));   // só sai da lista o que foi enviado; o que chegou durante o envio fica
    }
    if (draft.conversa === bruto) delete draft.conversa;   // texto digitado durante o envio não se perde
     rolar = true; Dados.por(j, { tipo: 'conversa', de: 'ricardo', para, texto: x, ...(anexos.length ? { anexos } : {}) }); montar(); draw(); $('cv-texto').focus();
  };
  tx.onpaste = e => { if (juntarArquivos(e.clipboardData?.files || [])) e.preventDefault(); };
  c.ondragover = e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); c.classList.add('soltar'); } };
  c.ondragleave = e => { if (!c.contains(e.relatedTarget)) c.classList.remove('soltar'); };
  c.ondrop = e => { c.classList.remove('soltar'); if (e.dataTransfer?.files?.length) { e.preventDefault(); juntarArquivos(e.dataTransfer.files); } };
  tx.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(cvDestino); } };
  const anexar = btn('lk cv-anexar', 'Anexar arquivo', () => arq.click()), dica = el('div', 'cv-dica');
  anexar.title = 'Arquivo ou imagem, até 10 MB. Nada sob sigilo.'; dica.append(anexar, el('span', 'muted', 'ou cole e arraste aqui · até 10 MB'));
  /* destinatário: etiquetas (Todos, Ravel, Satie, Debussy, Poulenc) e UM botão, "Enviar a todos" ou "Enviar ao <escolhido>" */
  const rotuloEnviar = () => subindo ? 'Enviando…' : cvDestino === 'todos' ? 'Enviar a todos' : 'Enviar ao ' + quem(cvDestino), dest = el('div', 'cv-dest'), ok1 = btn('btn go', rotuloEnviar(), () => enviar(cvDestino));
  dest.setAttribute('role', 'group'); dest.setAttribute('aria-label', 'Para quem');
  ['todos', ...SESSOES].forEach(k => { const b = btn('cv-d', k === 'todos' ? 'Todos' : quem(k), () => { cvDestino = k; [...dest.children].forEach(x => x.setAttribute('aria-pressed', x === b)); ok1.textContent = rotuloEnviar(); tx.focus(); }); b.setAttribute('aria-pressed', cvDestino === k); if (k === 'todos') b.title = 'Ravel e Satie (Enter)'; dest.append(b); });
  ok1.disabled = subindo; ok1.title = 'Enviar (Enter)'; bs.append(ok1);
  g.onsubmit = e => { e.preventDefault(); enviar(cvDestino); }; g.append(...(anexosPend.length ? [pend] : []), dest, tx, dica, bs, arq);
  const cab = el('div', 'cv-cab'); cab.append(topo); const nos = [cab, lista];
  if (c._novas.length) {
    const quem1 = new Set(c._novas.map(m => m.de)), n = c._novas.length;
    nos.push(btn('cv-nova', `${n} ${n > 1 ? 'mensagens novas' : 'mensagem nova'}${quem1.size === 1 ? ' do ' + quem([...quem1][0]) : ''} ↓`, () => { c._novas = []; c.querySelector('.cv-nova')?.remove(); lista.scrollTop = lista.scrollHeight; $('cv-texto')?.focus({ preventScroll: true }); }));
  }
  c.replaceChildren(...nos, g); pintarFala();
  const fim = lista.scrollHeight - lista.clientHeight;
  /* no fim (ou ao enviar/abrir): fica no fim; rolado para cima: a posição de antes, mesmo com o DOM novo */
  if (rolar || seguir || noFim) { lista.scrollTop = fim; rolar = false; c._grudado = true; } else { lista.scrollTop = Math.min(topoVivo, fim); c._grudado = distFim(lista) <= 24; }
  c._st = lista.scrollTop;
  /* se estava no fim e a lista cresce depois (imagem que carrega, fonte, áudio, teclado do celular), volta ao fim */
  c._obs?.disconnect(); c._obs = new ResizeObserver(() => { if (c._grudado && lista.isConnected) { lista.scrollTop = lista.scrollHeight; c._st = lista.scrollTop; } });
  c._obs.observe(lista); [...lista.children].forEach(x => c._obs.observe(x));
  c._ultima = v.at(-1)?.id; lista.onscroll = () => { c._st = lista.scrollTop; c._grudado = distFim(lista) <= 24; if (c._grudado && c._novas.length) { c._novas = []; c.querySelector('.cv-nova')?.remove(); c._assinatura = null; } };
}

/* ---------- voz: lê em voz alta cada pergunta nova, com uma voz para cada sessão ---------- */
const quem = de => de === 'faure' ? 'Fauré' : de ? de[0].toUpperCase() + de.slice(1) : 'A IA';
const VER = new URL(document.currentScript.src).search;   // ?v= desta página, para o motor não misturar versões
const Voz = (() => {
  /* Caminho novo: a voz é gerada aqui no navegador (voz/motor.js: Ravel com a voz Cadu; Satie, Poulenc e Debussy na Kokoro, cada um com o seu estilo), frase a frase.
     Os modelos só baixam depois que a pessoa liga a voz. Caminho de sempre, que fica de reserva: o áudio é gerado no Mac
     (voz.py) e fica em audio/PROJETO/; a página toca o arquivo, e o que ainda não tem áudio espera até 3 minutos.
     Se a geração não está pronta, não existe neste aparelho ou falha, a página volta sozinha ao arquivo. */
  const OUVIDOS = 'central.ouvidos', LIGADA = 'central.voz', WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=', ESPERA = 180000, HORA = 3600000, som = new Audio();
  const lerLigada = () => { try { return localStorage.getItem(LIGADA) === '1'; } catch { return false; } }, gravarLigada = v => { try { localStorage.setItem(LIGADA, v ? '1' : '0'); } catch { /* sem armazenamento: vale só nesta página */ } };
  let on = lerLigada(), bloqueada = false, devolver = null, avisouEm = 0, tocando = false, geracao = 0, motor = null, baixando = null, preparando = false, atual = null, pausada = false, pulo = null, mudou = () => {};   // baixando: 0 a 1 enquanto os modelos descem; preparando: já baixou, falta a primeira frase
  const fila = [], pendentes = new Map(), emFila = new Set(), tentadas = new Set(), ruins = new Set();
  const ouvidos = () => { try { return new Set(JSON.parse(localStorage.getItem(OUVIDOS)) || []); } catch { return new Set(); } };
  const ouvir = nomes => { const o = [...ouvidos(), ...nomes]; localStorage.setItem(OUVIDOS, JSON.stringify([...new Set(o)].slice(-300))); };
  const hashes = new Map();
  async function sha(t) {
    if (!hashes.has(t)) hashes.set(t, [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 10));
    return hashes.get(t);
  }
  /* aparelho que não gera voz: celular (modelos de 60 a 160 MB) ou sem WebAssembly */
  const semGeracao = () => typeof WebAssembly !== 'object' || matchMedia('(pointer:coarse)').matches || /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  /* qual voz gera este texto agora: 'piper', 'kokoro' ou null (null = usa o arquivo gravado no Mac) */
  function rota(de) {
    if (!motor) return null;   // sem 'de' ou sem voz própria (ex.: faure): voz do Ravel
    const e = motor.estado; let v = ['satie', 'poulenc', 'debussy', 'faure'].includes(de) ? 'kokoro' : 'piper';   // as três usam o mesmo modelo, cada uma com o seu estilo
    if (v === 'kokoro' && (e.kokoro !== 'pronto' || ruins.has('kokoro') || !motor.temEstilo(de))) v = 'piper';   // Kokoro ainda carregando, que falhou, sem WebGPU ou sem o estilo dela: fala com a voz do Ravel (com o servidor ligado não há áudio gravado de reserva)
    return e[v] === 'pronto' && !ruins.has(v) ? v : null;
  }
  /* o navegador recusou o som por falta de gesto (típico depois de recarregar): a fala volta para a frente da fila, a página avisa e retoma no primeiro clique ou tecla */
  const GESTOS = ['click', 'keydown', 'pointerup', 'touchend'];
  const liberar = () => {
    GESTOS.forEach(g => removeEventListener(g, liberar, true)); if (!bloqueada) return; bloqueada = false;
    som.src = WAV; som.play().catch(() => {}).finally(() => tocar());   // o play() dentro do gesto destrava o som
  };
  function bloquear() {
    if (!on) return;
    if (!bloqueada) { bloqueada = true; GESTOS.forEach(g => addEventListener(g, liberar, true)); }
    if (Date.now() - avisouEm > 60000) { avisouEm = Date.now(); dizer('Clique em qualquer lugar para a voz voltar.'); }
  }
  let soltar = null;   // desligar a voz solta a fala em curso
  const ateOFim = () => new Promise(r => { soltar = r; som.onended = som.onerror = r; });
  const tocarBlob = async b => {
    som.src = URL.createObjectURL(b);
    try { const fim = ateOFim(); if (!pausada) await som.play().catch(e => { if (!(e.name === 'AbortError' && pausada)) throw e; }); await fim; } finally { URL.revokeObjectURL(som.src); }   // Pausar antes ou logo ao começar não é falha: espera o Continuar
  };
  async function falarGerado(x, g) {
    let tocou = false;
    try {
      const it = motor.falar(x.voz, x.texto, x.de); let p = it.next();
      for (;;) {
        let r;
        try { r = await p; } catch (e) { ruins.add(x.voz); console.warn('voz gerada falhou, volta ao áudio gravado:', e); throw Object.assign(e, { geracao: true }); }
        if (r.done) break;
        if (g !== geracao) return;
        p = it.next(); p.catch(() => {});   // gera a próxima frase enquanto esta toca
        await tocarBlob(r.value);
        if (pulo === x) { ouvir([x.n]); return; }   // Pular: a fala inteira, não só a frase
        if (!tocou) { tocou = true; ouvir([x.n]); if (preparando) { preparando = false; blocoVoz(); } }   // só vale como ouvido depois que tocou
      }
      if (!tocou && g === geracao) ouvir([x.n]);   // nada a falar
    } catch (e) {
      if (e.name === 'NotAllowedError' && !tocou) { devolver = x; bloquear(); }   // sem gesto: não é falha da fala, ela espera
      else if (e.geracao && !tocou && g === geracao) pendentes.set(x.n, { ...x, desde: Date.now(), pode: false });   // cai no arquivo do Mac
      else if (!tocou) tentadas.add(x.n);   // som bloqueado: não repete sozinho nesta sessão
    }
  }
  async function falarArquivo(x) {
    try { som.src = URL.createObjectURL(await Dados.audio(x.j, x.n)); await som.play(); ouvir([x.n]); await ateOFim(); }   // ouvido só depois que tocou
    catch (e) { if (e.name === 'NotAllowedError') { devolver = x; bloquear(); } /* sem rede: segue para o próximo */ }
    finally { if (som.src.startsWith('blob:')) URL.revokeObjectURL(som.src); }
  }
  /* Uma fila só para tudo que fala (gerado ou arquivo): `tocando` impede duas falas juntas nesta aba, e o bloqueio
     'central-voz' (Web Locks) impede o mesmo entre abas do mesmo navegador. Dentro do bloqueio relê os ouvidos:
     o que outra aba já falou não se repete. Sem Web Locks, segue sem o bloqueio entre abas. */
  async function tocar() {
    if (tocando || !on || !fila.length) return;
    if (bloqueada) { bloquear(); return; }   // espera o gesto; as falas ficam na fila
    tocando = true;
    const x = fila.shift(), g = geracao; atual = x; pausada = false; pulo = null; mudou();
    const fala = async () => {
      if (g !== geracao || ouvidos().has(x.n)) return;
      if (x.voz) await falarGerado(x, g); else await falarArquivo(x);
    };
    try { await (navigator.locks ? navigator.locks.request('central-voz', fala) : fala()); }
    catch (e) { console.warn('fala não tocou:', e); }
    finally { if (devolver === x) { fila.unshift(x); devolver = null; } else emFila.delete(x.n); tocando = false; atual = null; pausada = false; mudou(); if (!fila.length && preparando) { preparando = false; blocoVoz(); } tocar(); }
  }
  /* o que deveria ter áudio agora: falas das sessões e perguntas que esperam você.
     pode = a voz gerada aqui também fala (as mesmas regras do voz.py: fala de sessão com texto e de até 1 hora; pergunta só do Ravel e da Satie) */
  async function esperados() {
    const v = [];
    for (const j of J) {
      const k = 'central.ouvida-conversa.' + j.id, c = D.conversa?.[j.id] || [], ultima = localStorage.getItem(k);
      if (c.length) {
        const ords = c.map(([id, m]) => Dados.ordem(id, m));
        if (ultima !== null) c.filter(([id, m]) => depoisDe({ id, ord: Dados.ordem(id, m) }, ultima) && m.de !== 'ricardo' && (cvEntre || meuAssunto(m))).forEach(([id, m]) => { v.push([j.id, id + '.m4a', m.texto, m.de, !!m.de && !!m.texto?.trim() && Date.now() - (m.srvEm ? Date.parse(m.srvEm) : parseInt(id)) <= HORA]); });   // a lista rola até a mensagem nova só se a pessoa está no fim (ver conversa())
        localStorage.setItem(k, ords.reduce((x, y) => x > y ? x : y));   // a maior hora do servidor já vista, não o último id
      }
    }
    for (const p of P.filter(p => p.s === 'wait' && p.q && p.de && soltas(p))) v.push([p.j, `pedido-${p.id}-${await sha(`${p.t}\n${p.q}`)}.m4a`, `Ricardo, preciso de você. ${p.t}. ${p.q}`, p.de, ['ravel', 'satie'].includes(p.de)]);
    return v;
  }
  async function novas() {
    if (!D) return;
    const o = ouvidos(), agora = Date.now();
    for (const [j, n, texto, de, pode] of await esperados()) if (!o.has(n) && !pendentes.has(n) && !emFila.has(n) && !tentadas.has(n)) pendentes.set(n, { j, n, texto, de, pode, desde: agora });
    const prontos = [];
    for (const [n, x] of pendentes) {
      const voz = on && x.pode ? rota(x.de) : null;
      if (voz) { fila.push({ ...x, voz }); emFila.add(n); pendentes.delete(n); }   // ouvido só quando tocar
      else if ((D.audio?.[x.j] || []).includes(n)) { if (on) { fila.push({ ...x, voz: null }); emFila.add(n); } else prontos.push(n); pendentes.delete(n); }   // ouvido só quando for tocar
      else if (!on || agora - x.desde > ESPERA) { prontos.push(n); pendentes.delete(n); }
    }
    ouvir(prontos); tocar(); mudou();   // a fala nova entrou na fila e tocar() pode voltar cedo: a faixa se repinta assim mesmo
  }
  function botao() {
    const b = $('voz'); b.hidden = false; $('voz-bloco').hidden = false;
    b.textContent = textoVoz(on); b.setAttribute('aria-pressed', on); b.setAttribute('aria-checked', on); blocoVoz();
    b.title = on ? 'Fala em voz alta cada mensagem do Ravel e da Satie e cada pergunta nova. Clique para desligar.' : 'Fala em voz alta cada mensagem das sessões (Ravel, Satie, Poulenc e Debussy têm vozes próprias). Na primeira vez baixa os modelos de voz.';
  }
  /* progresso do download dos modelos: só aparece enquanto baixa (primeira vez neste aparelho) ou prepara a primeira frase */
  function blocoVoz() {
    const z = $('voz-prog'), cheio = on && (baixando !== null || preparando);
    z.hidden = !cheio; if (!cheio) { z.replaceChildren(); mudou(); return; }
    const esp = fila.length + pendentes.size, pct = Math.round((baixando ?? 1) * 100);
    const t = el('p', '', baixando !== null ? `Baixando as vozes. ${pct}%` : 'Preparando a voz…');
    z.title = 'Os modelos de voz são baixados uma vez e ficam guardados neste aparelho.';
    const nodes = [t];
    if (baixando !== null) {
      const b = el('span', 'barra'), i = el('i'); i.style.width = pct + '%'; b.append(i); b.setAttribute('role', 'progressbar'); b.setAttribute('aria-valuenow', pct); b.setAttribute('aria-valuemin', 0); b.setAttribute('aria-valuemax', 100); b.setAttribute('aria-label', 'Download das vozes');
      nodes.push(b, btn('lk', 'Cancelar', () => $('voz').click()));
    }
    if (esp) nodes.push(el('p', 'muted', `${esp} ${esp > 1 ? 'falas esperam' : 'fala espera'}. ${esp > 1 ? 'Começam' : 'Começa'} a tocar quando a voz chegar. Só acontece uma vez neste aparelho.`));
    z.replaceChildren(...nodes); mudou();
  }
  /* depois de ligar: carrega o motor e as vozes, uma de cada vez; a Satie só se o aparelho tem WebGPU */
  async function prepararGeracao(g) {
    if (semGeracao()) return;
    try { motor ??= await import('./voz/motor.js' + VER); } catch (e) { console.warn('voz gerada indisponível:', e); return; }
    const vozes = [['piper', 'voz do Ravel'], ['kokoro', 'voz da Satie']];
    for (const [k, [voz, nome]] of vozes.entries()) {
      if (g !== geracao) return;
      try {
        await motor.carregar(voz, f => { if (g === geracao) { baixando = (k + f) / vozes.length; blocoVoz(); } });
      } catch (e) { console.warn(`${nome}: não carregou, usa o áudio gravado:`, e); }
      if (g !== geracao) return;
      if (k === vozes.length - 1) { baixando = null; preparando = fila.length + pendentes.size > 0; }
      botao(); novas();   // o que esperava passa a ser gerado aqui
    }
    if (!fila.length && !tocando) preparando = false; botao();
  }
  $('voz').onclick = async () => {
    if (on) { on = false; gravarLigada(false); bloqueada = false; geracao++; fila.length = 0; emFila.clear(); atual = null; pausada = false; som.pause(); soltar?.(); baixando = null; preparando = false; botao(); return; }
    await novas(); pendentes.clear(); on = true; gravarLigada(true);   // o que já existia conta como ouvido
    { try { som.src = WAV; await som.play(); } catch { /* destrava o som neste aparelho */ } }
    botao(); prepararGeracao(++geracao);
  };
  botao();
  /* voz ligada neste aparelho volta sozinha depois de recarregar: tenta destravar o som e, se o navegador recusar, avisa e espera o gesto */
  if (on) { som.src = WAV; som.play().catch(e => { if (e.name === 'NotAllowedError') bloquear(); }); prepararGeracao(++geracao); }
  /* a fila de falas, para a faixa da conversa: quem fala, quantas esperam, e o download das vozes */
  const fala = () => ({ on, quem: atual?.de || (atual ? '' : null), tocando: !!atual, pausada, esperando: fila.length + pendentes.size, baixando, preparando });
  const pausar = () => { if (!atual) return; pausada = !pausada; if (pausada) som.pause(); else som.play().catch(() => {}); mudou(); };
  const pular = () => { if (!atual) return; pulo = atual; pausada = false; som.pause(); soltar?.(); };
  return { novas, ligada: () => on, fala, pausar, pular, aoMudar: f => { mudou = f; } };
})();

/* ---------- entrar e manter em dia ---------- */
/* Duas fontes, dois estados, uma faixa no topo (âmbar: a página resolve sozinha; vermelho: só você resolve).
   Regra: o que já foi lido nunca some; a página diz a hora do que mostra. Sem servidor configurado, só a parte do GitHub aparece. */
const Fonte = { lidoEm: 0, falhas: 0, proxima: 0, limite: null, inicio: 0, tentando: false };   // leitura do GitHub; limite: {volta} quando o GitHub mandou parar
const ESPERAS = [5000, 20000, 60000], ESPERA_FIM = 120000, LIMITE_SEM_HORA = 600000, SEM_SERVIDOR = 120000, LIGAR_ATE = 8000;
let faixaAberta = null;
new ResizeObserver(() => document.documentElement.style.setProperty('--fx', $('faixa').hidden ? '0px' : $('faixa').offsetHeight + 'px')).observe($('faixa'));   // a altura da faixa de estado: as colunas presas (menu, lista, coluna) começam abaixo dela
let estadoTexto = '', estadoFalha = false, okAte = 0, quedaDesde = 0, ligandoDesde = 0, lendoVisivel = false, semVista = false, filaVista = new Set();
const hh = ms => { const d = new Date(ms), m = d.getMinutes(); return d.getHours() + 'h' + (m ? String(m).padStart(2, '0') : ''); };   // hora local do navegador
const faltam = ms => { const s = Math.max(1, Math.ceil(ms / 1000)); return s < 60 ? `${s} s` : `${Math.ceil(s / 60)} min`; };
const rel = ms => { const m = Math.floor((Date.now() - ms) / 60000); return m < 1 ? '' : m < 60 ? `, há ${m} min` : `, há ${Math.floor(m / 60)} h`; };   // no primeiro minuto não diz nada
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
/* envios que não saíram por falta de conexão e esperam neste aparelho */
const guardados = () => Dados.saida().filter(i => !i.foi && !i.recusado && !i.conflito && (i.falhou || i.ate <= Date.now()));   // passou a janela de desfazer e ainda não saiu
/* cancelar tira da fila sem contar como entregue */
const cancelar = id => { filaVista.delete(id); Dados.descartar(id); };
const recusados = () => Dados.saida().filter(i => i.recusado && !i.copiado);
function abrirServidor(foco) { abrirCfg(foco); }
function verRecusada() {
  if (!cvAberta) { cvAberta = true; localStorage.setItem(CV_ABERTA, '1'); rolar = true; conversa(); }
  const m = document.querySelector('.cv-m.rec'); if (m) { m.scrollIntoView({ block: 'center' }); m.classList.add('acende'); m.tabIndex = -1; m.focus({ preventScroll: true }); }
}
/* o que a faixa diz agora; `queda` marca "sem conexão" (para o aviso de volta) */
function faixaAtual() {
  const S = Dados.servidor, c = S.ativo() ? S.conexao() : null, rec = recusados(), g = guardados().length, agora = Date.now();
  if (c === 'origem') return { cor: 'bad', t: 'O servidor não aceita esta página (endereço não permitido). Abra a Central pelo endereço do servidor.', curto: 'Endereço da página não aceito.', dica: 'O servidor só responde às páginas que ele conhece.' };
  if (c === 'chave') return { cor: 'bad', t: 'A chave do servidor não vale mais. Informe a chave de novo para voltar ao vivo.', curto: 'A chave do servidor não vale mais.', acao: ['Informar a chave', () => abrirServidor(true)], dica: S.aviso() || 'O servidor recusou a chave.' };
  const faltaEspaco = guardados().find(i => i.semEspaco);
  if (faltaEspaco && !rec.length) return { cor: 'warn', t: 'O servidor está sem espaço. As mensagens ficam guardadas neste aparelho e saem quando houver espaço.', curto: 'Servidor sem espaço.', dica: 'A página tenta de novo sozinha.' };
  if (rec.length) {
    const semEspaco = /sem espaço/.test(rec[0].motivo || '');
    return { cor: 'bad', t: semEspaco ? 'O servidor está sem espaço. A mensagem não foi enviada.' : rec.length === 1 ? 'O servidor recusou 1 mensagem. Ela não foi entregue e não será reenviada.' : `O servidor recusou ${rec.length} mensagens. Elas não foram entregues e não serão reenviadas.`, curto: semEspaco ? 'O servidor está sem espaço.' : `O servidor recusou ${plural(rec.length, 'mensagem', 'mensagens')}.`, acaoCurta: 'Ver', acao: [rec.length === 1 ? 'Ver a mensagem' : 'Ver as mensagens', verRecusada], dica: rec[0].tecnico };
  }
  if (Fonte.limite) {
    const v = Fonte.limite.volta;
    return { cor: 'bad', queda: true, curto: v ? `A Central volta às ${hh(v)}.` : 'Limite de leituras do GitHub.', titulo: v ? `A Central volta às ${hh(v)}.` : 'A Central chegou ao limite de leituras.', t: (v ? 'O GitHub limitou as leituras. A página parou de tentar e volta sozinha nessa hora.' : 'O GitHub limitou as leituras e não disse quando volta. A página tenta de novo a cada 10 min.') + ' Enquanto isso, fale com a Central pelo chat do Claude no VS Code.' + (g ? ` ${plural(g, 'envio guardado', 'envios guardados')} neste aparelho.` : ''), dica: 'Limite de leituras da API do GitHub.' };
  }
  const primeira = !D && !$('esqueleto').hidden;   // ainda não leu nada: o esqueleto fica 8 s antes de virar "sem conexão"
  if (Fonte.falhas > 0 || (primeira && agora - Fonte.inicio > LIGAR_ATE)) {
    if (!(primeira && agora - Fonte.inicio <= LIGAR_ATE)) {
      const quando = Fonte.parada ? '' : Fonte.tentando ? 'Tentando agora…' : Fonte.proxima > agora ? `Nova tentativa em ${faltam(Fonte.proxima - agora)}.` : '';
      const lido = Fonte.lidoEm ? `Mostrando o que foi lido às ${hh(Fonte.lidoEm)}.` : 'Ainda não há nada lido neste aparelho.';
      return { cor: 'warn', queda: true, curto: `Sem conexão. ${g ? plural(g, 'envio guardado', 'envios guardados') : Fonte.lidoEm ? 'Dados das ' + hh(Fonte.lidoEm) : 'Nada lido ainda'}.`, titulo: 'Sem conexão.', t: `${lido} ${quando}${g ? ` ${plural(g, 'envio guardado', 'envios guardados')} neste aparelho. Saem quando a conexão voltar.` : ''}`.trim(), acao: ['Tentar agora', () => ler(true)], dica: S.ativo() ? 'A página tenta de novo sozinha.' : 'Não consegui ler o GitHub. A página tenta de novo sozinha.' };
    }
  }
  if (S.ativo() && c !== 'ok' && c !== 'desligado') {
    const desde = quedaDesde || ligandoDesde, longa = desde && agora - desde > (okAte ? SEM_SERVIDOR : LIGAR_ATE);
    if (longa && c !== null) return { cor: 'warn', queda: true, curto: g ? `Sem conexão. ${plural(g, 'mensagem guardada', 'mensagens guardadas')}.` : okAte ? `Sem conexão. Dados das ${hh(okAte)}.` : 'Sem conexão com o servidor.', titulo: 'Sem conexão com o servidor.', t: `${okAte ? `Mostrando o que chegou até ${hh(okAte)}.` : 'Ainda não consegui ligar.'}${g ? ` ${plural(g, 'mensagem guardada', 'mensagens guardadas')}.` : ''}`, acao: ['Tentar agora', () => S.tentar()], dica: 'A página tenta de novo sozinha.' };
  }
  if (S.pausado()) return { cor: 'warn', curto: `Limite diário. Segue às ${hh(S.pausaHora())}.`, t: `Limite diário de envios atingido. Segue às ${hh(S.pausaHora())}.`, dica: 'O servidor aceita um número de envios por dia. O que falta espera na fila.' };
  return null;
}
/* a linha de estado: hora do que está na tela e, com o servidor ligado, "Ao vivo" */
function linhaEstado() {
  const S = Dados.servidor, c = S.ativo() ? S.conexao() : null;
  if ((c === 'chave' || c === 'origem') && /^Em dia às /.test(estadoTexto)) return { t: estadoTexto.replace(/^Em dia/, 'Parado') };
  if (!D) return !$('esqueleto').hidden && Date.now() - Fonte.inicio > LIGAR_ATE || Fonte.limite ? { t: 'Nada lido ainda', aviso: true } : { t: estadoTexto, falha: estadoFalha };
  if (Fonte.limite) return { t: `Lido às ${hh(Fonte.lidoEm)}${rel(Fonte.lidoEm)}`, aviso: true };
  if (Fonte.falhas > 0 && Fonte.lidoEm) return { t: `Lido às ${hh(Fonte.lidoEm)}${rel(Fonte.lidoEm)}`, aviso: true };
  if (c === 'caiu' && okAte && Date.now() - quedaDesde > SEM_SERVIDOR) return { t: 'Mostrando o que foi lido às ' + hh(okAte), aviso: true };
  if (c === 'reconectando' || c === 'caiu') return { t: `Reconectando… dados das ${hh(okAte || Fonte.lidoEm)}`, aviso: true };
  if (c === 'ligando') return { t: 'Ligando ao servidor…' };
  if (c === 'ok' && /^Em dia às /.test(estadoTexto)) return { t: 'Ao vivo', vivo: true, dica: 'Conversa e respostas chegam na hora pelo servidor. ' + estadoTexto + '.' };
  if (lendoVisivel && /^Em dia às /.test(estadoTexto)) return { t: estadoTexto + ' · lendo…' };
  return { t: estadoTexto, falha: estadoFalha };
}
function pintarEstado() {
  pintarCfg();
  const e = $('estado'), l = linhaEstado(), q = $('pq-estado'); { const ref = Math.max(okAte || 0, Fonte.lidoEm || 0); q.textContent = l.aviso && ref ? `Último dado às ${hh(ref)}` : l.t; q.classList.toggle('aviso', !!l.aviso); q.classList.toggle('falha', !!l.falha); q.classList.toggle('ao-vivo', !!l.vivo); }
  e.textContent = l.t; e.title = l.dica || ''; e.classList.toggle('falha', !!l.falha); e.classList.toggle('aviso', !!l.aviso); e.classList.toggle('ao-vivo', !!l.vivo);
  const f = faixaAtual(), z = $('faixa');
  if (f?.queda) { semVista = true; filaVista = new Set([...filaVista, ...guardados().map(i => i.id)]); }
  z.hidden = !f;
  if (!f) { z.replaceChildren(); z.title = ''; z.className = 'faixa'; }
  if (!f?.queda && semVista) voltou();
  if (!f) return;
  z.className = 'faixa' + (f.cor === 'bad' ? ' bad' : ''); z.title = f.dica || '';
  /* celular: título curto numa linha (no máximo duas) com o botão ao lado; tocar no texto abre o texto inteiro */
  const cel = matchMedia('(max-width:720px)').matches && !!f.curto, aberta = cel && faixaAberta === f.curto;
  const t = el('span');
  if (cel && !aberta) t.append(f.curto); else { if (f.titulo) t.append(el('b', '', f.titulo + ' ')); t.append(f.t); }
  if (cel) { t.className = 'toque'; t.tabIndex = 0; t.setAttribute('role', 'button'); t.setAttribute('aria-expanded', aberta); t.onclick = () => { faixaAberta = aberta ? null : f.curto; pintarEstado(); }; t.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); t.click(); } }; }
  const nos = [el('i'), t]; nos[0].setAttribute('aria-hidden', 'true');
  if (f.acao) nos.push(btn('btn', cel && f.acaoCurta || f.acao[0], f.acao[1]));
  z.replaceChildren(...nos);
}
const estado = (t, falha) => { estadoTexto = t; estadoFalha = !!falha; pintarEstado(); };
/* aviso verde de 6 s: a conexão voltou e o que estava guardado seguiu */
async function voltou() {
  semVista = false; const ids = [...filaVista]; filaVista = new Set();
  if (ids.length) await Dados.enviar();
  const ent = ids.filter(id => { const x = Dados.saida().find(i => i.id === id); return !x || x.foi; }).length;
  $('toast').classList.add('ok'); $('toast').hidden = false; $('undo').hidden = true; ultimo = null;
  $('msg').textContent = 'Conexão de volta.' + (ent ? ` ${plural(ent, 'envio guardado foi entregue', 'envios guardados foram entregues')}.` : '');
  clearTimeout(timer); timer = setTimeout(() => { $('toast').hidden = true; $('toast').classList.remove('ok'); }, 6000);
}
/* ---------- Equipe agora e o detalhe da sessão (clique no cartão da pessoa) ----------
   Só dados que a página já lê: pedidos por `de` (estado/), mensagens (conversa/) e pesquisas (pesquisas/). O servidor não entrega "sinal de vida" nem passos planejados:
   "última atividade" é o registro mais recente da sessão; "Sem sinal" e a barra de passos ficam de fora. [PREMISSA] `de` é a sessão dona do pedido. */
let sdAberta = null, sdOrigem = null; const sdExp = new Set();
const PS = () => P.filter(p => cur === 'all' || p.j === cur);
const corSessao = d => `var(--f${SESSOES.indexOf(d) % 5 + 1 || 3})`;
const ESTS = { trab: ['Trabalhando', 'var(--ok)'], esp: ['Esperando você', 'var(--bad)'], par: ['Sem pedido', 'var(--field)'] };
function sessaoDados(d) {
  const l = PS().filter(p => (p.de || '') === d), tp = p => p.l[0]?.[0] || p.criado, novo = (a, b) => a < b ? 1 : -1;
  const wait = l.filter(p => p.s === 'wait').sort((a, b) => b.m - a.m), run = l.filter(p => p.s === 'run').sort((a, b) => (a.m >= DIA) - (b.m >= DIA) || a.m - b.m), done = l.filter(p => p.s === 'done');
  const js = J.filter(j => cur === 'all' || j.id === cur).map(j => j.id);
  const sinais = [...l.map(tp), ...js.flatMap(j => [...(D.conversa?.[j] || []).filter(([, m]) => m.de === d).map(([, m]) => m.em), ...(D.pesquisas?.[j] || []).filter(([, p]) => p.de === d).map(([, p]) => p.em)])].filter(Boolean);
  /* também é trabalho: pesquisa andando de que ela é a autora e etapa aberta numa frente dela. A etapa não guarda quem a abriu: o vínculo é pela frente, que pertence a quem fez o pedido mais recente nela (nunca por texto) */
  const pesq = js.flatMap(j => (D.pesquisas?.[j] || []).filter(([, p]) => p.de === d && p.s === 'andando').map(([id, p]) => ({ k: `${j}/${id}`, t: p.titulo || id })));
  const dono = f => PS().filter(p => p.f === f.k && p.de).sort((a, b) => novo(tp(a), tp(b)))[0]?.de;
  const etp = F.filter(f => js.includes(f.j) && dono(f) === d).flatMap(f => etapas(f).filter(e => !e.fim).map(e => ({ k: `${f.k}/${e.nome}`, t: e.nome, f: f.nome })));
  return { d, est: wait.length ? 'esp' : run.length || pesq.length || etp.length ? 'trab' : 'par', wait, run, pesq, etp, feito: done.filter(p => hoje(tp(p))).sort((a, b) => novo(tp(a), tp(b))), ultimoFeito: done.map(tp).sort(novo)[0] || null, ultima: sinais.sort(novo)[0] || null, tp };
}
function equipe() {
  const c = $('equipe'); c.hidden = !compacto(); if (!compacto()) return;
  const extra = [...new Set(PS().filter(p => p.de && !SESSOES.includes(p.de) && (p.s === 'run' || p.s === 'wait')).map(p => p.de))], foco = c.contains(document.activeElement) ? document.activeElement.dataset.s : null;
  c.replaceChildren(...[...SESSOES, ...extra].map(d => {
    const z = sessaoDados(d), [en] = ESTS[z.est], x = btn('eq', '', () => abrirSessao(d)), s = el('span', 'eq-i', quem(d)[0]), t = el('span', 'eq-t'), pt = el('i', 'eq-d');
    const f = z.est === 'esp' ? `Espera você · ${z.wait[0].t}` : z.est === 'trab' ? ((z.run.length + z.pesq.length + z.etp.length) > 1 ? `${z.run.length + z.pesq.length + z.etp.length} em andamento · ` : '') + (z.run[0]?.t || z.pesq[0]?.t || z.etp[0].t) : 'Sem trabalho no momento';
    s.style.background = corSessao(d); pt.style.setProperty('--c', ESTS[z.est][1]); t.append(el('b', '', quem(d)), el('span', '', f));
    x.dataset.s = d; x.dataset.nome = quem(d); x.setAttribute('aria-haspopup', 'dialog'); x.setAttribute('aria-pressed', sdAberta === d); x.setAttribute('aria-label', `${quem(d)}, ${en.toLowerCase()}. ${f}`); x.title = `${quem(d)}: ${f}`; x.append(s, t, pt); return x;
  }));
  if (foco) c.querySelector(`[data-s="${foco}"]`)?.focus({ preventScroll: true });
}
function irAoCartao(p) { fecharSessao(false); cur = p.j; fr = null; sessF = null; open = p.k; draw(); const y = $('b' + p.k); if (y) { ir(y); y.focus({ preventScroll: true }); } }
function sessao(forcar) {
  const d = sdAberta, z = sessaoDados(d), m = $('sd-mb'), sig = JSON.stringify([z, [...sdExp], Math.floor(Date.now() / 60000)]);
  if (!forcar && m._sig === sig) return; m._sig = sig;
  const [en, cor] = ESTS[z.est], av = $('sd-av'), sc = $('sd').querySelector('.cfg-md'), rol = sc.scrollTop, foco = m.contains(document.activeElement) ? document.activeElement.dataset.k || document.activeElement.dataset.f : null;
  av.textContent = quem(d)[0]; av.style.background = corSessao(d); $('sd-t').textContent = quem(d); $('sd-pt').style.setProperty('--c', cor); $('sd-es').textContent = en; $('sd-es').style.color = z.est === 'esp' ? 'var(--bad)' : z.est === 'trab' ? 'var(--ok)' : 'var(--muted)';
  $('sd-si').textContent = z.ultima ? `última atividade ${ha(min(z.ultima))}` : '';
  const sec = (t, cls, id, ...nos) => { const s = el('section', 'cfg-sc'), h = el('h3', 'cfg-st' + (cls ? ' ' + cls : ''), t); s.id = id; h.tabIndex = -1; s.append(h, ...nos); return s; }, nos = [];
  /* três números no topo; cada um é um botão que leva até a sua parte */
  const velha = z.wait.length ? Math.max(...z.wait.map(p => p.m)) : 0, hora = z.run.filter(p => p.m < 60).length, ult = z.feito[0] ? hh(Date.parse(z.tp(z.feito[0]))) : '';
  const nm = (id, n, rot, sub, cls) => { const b = btn('sd-n' + (cls ? ' ' + cls : ''), '', () => { const s = $(id); s.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); s.querySelector('h3')?.focus({ preventScroll: true }); }); b.dataset.f = 'n-' + id; b.setAttribute('aria-label', `${n} ${rot}. ${sub}. Ir para a lista.`); b.append(el('b', '', String(n)), el('span', '', rot), el('span', 'muted small', sub)); return b; };
  const tres = el('div', 'sd-ns');
  tres.append(nm('sd-s-esp', z.wait.length, z.wait.length === 1 ? 'espera você' : 'esperam você', z.wait.length ? `a mais antiga ${ha(velha)}` : 'nada espera', z.wait.length ? 'bad' : ''),
    nm('sd-s-and', z.run.length + z.pesq.length + z.etp.length, z.run.length + z.pesq.length + z.etp.length === 1 ? 'frente aberta' : 'frentes abertas', z.run.length + z.pesq.length + z.etp.length ? (hora ? `${hora} ${hora === 1 ? 'andou' : 'andaram'} na última hora` : 'nenhuma andou na última hora') : 'nada aberto'),
    nm('sd-s-hoje', z.feito.length, z.feito.length === 1 ? 'entrega hoje' : 'entregas hoje', z.feito.length ? `a última às ${ult}` : 'nada concluído'));
  nos.push(tres);
  if (z.wait.length) nos.push(sec('Esperando você', 'sd-eh', 'sd-s-esp', ...z.wait.map(p => { const b = el('div', 'sd-esp' + (p.m >= 15 * DIA ? ' velha' : '')), rb = btn('btn rd', 'Responder', () => irAoCartao(p)); rb.dataset.f = 'r' + p.k; rb.setAttribute('aria-label', `Responder: ${p.q || p.t}`); const x = el('div'); x.append(el('p', '', p.q || p.t), el('span', 'muted small', `perguntou ${ha(p.m)}`)); b.append(x, rb); return b; })));
  const tr = z.run.length ? z.run.map(p => {
    const k = p.k, ab = sdExp.has(k), parada = p.m >= DIA, w = el('div', 'sd-tb' + (parada ? ' par' : '')), h = btn('sd-tbh', '', () => { if (!sdExp.delete(k)) sdExp.add(k); sessao(true); m.querySelector(`[data-k="${CSS.escape(k)}"]`)?.focus({ preventScroll: true }); });
    h.dataset.k = k; h.setAttribute('aria-expanded', ab); const t1 = el('span', 'sd-tt'), pt = el('i', 'sd-pt'), nov = p.l[0]?.[1]; pt.style.background = parada ? 'var(--muted)' : p.m < 60 ? 'var(--ok)' : 'var(--warn)';
    const dias = Math.floor(p.m / DIA); t1.append(pt, el('b', '', p.t), el('span', 'muted small sd-ha', parada ? `sem novidade há ${dias} ${dias === 1 ? 'dia' : 'dias'}` : ha(p.m)));
    h.append(t1); if (nov && nov !== p.t) h.append(el('span', 'sd-at', nov)); w.append(h);
    if (ab) { const u = el('ul', 'log sd-reg'); p.l.forEach(([e, x]) => { const li = el('li'), t = el('time', '', hh(Date.parse(e))); li.append(t, x); u.append(li); }); w.append(u); }
    return w;
  }) : z.pesq.length || z.etp.length ? [] : [el('p', 'sd-vz', 'Nada em andamento.' + (z.ultimoFeito ? ` Último trabalho concluído às ${hh(Date.parse(z.ultimoFeito))}.` : ''))];
  [...z.pesq.map(x => [x.t, 'pesquisa', 'p']), ...z.etp.map(x => [x.t, `etapa · ${x.f}`, 'e'])].forEach(([t, r, c]) => { const w = el('div', 'sd-tb'), t1 = el('span', 'sd-tt sd-ln'), pt = el('i', 'sd-pt'); pt.style.background = 'var(--ok)'; w.dataset.f = 'and-' + c; t1.append(pt, el('b', '', t), el('span', 'muted small sd-ha', r)); w.append(t1); tr.push(w); });
  nos.push(sec('Em andamento', '', 'sd-s-and', ...tr));
  /* Hoje: o resumo agrupa pela frente do cartão (dado que existe); a lista inteira abre no link */
  let hj = [];
  if (z.feito.length) {
    const g = new Map(); z.feito.forEach(p => { const o = g.get(p.f) || { n: 0, u: z.tp(p) }; o.n++; g.set(p.f, o); });
    const gs = [...g].map(([f, o]) => [F.find(x => x.k === f)?.nome || 'Geral', o.n, o.u]).sort((a, b) => b[1] - a[1]), un = n => n === 1 ? '1 entrega' : `${n} entregas`;
    const lin = gs.length <= 2 ? gs.map(([nome, n, u]) => `${un(n)} em ${nome} · a última às ${hh(Date.parse(u))}`) : [`${un(gs[0][1])} em ${gs[0][0]} · a última às ${hh(Date.parse(gs[0][2]))}`, `${un(gs.slice(1).reduce((a, x) => a + x[1], 0))} em outras ${gs.length - 1} frentes`];
    hj = lin.map(t => el('p', 'sd-rs', t));
    const ab = sdExp.has('__hoje'), lk = btn('lk', ab ? 'Esconder as entregas' : `Ver as ${z.feito.length} entregas, uma a uma`, () => { if (!sdExp.delete('__hoje')) sdExp.add('__hoje'); sessao(true); m.querySelector('[data-f="ver-hoje"]')?.focus({ preventScroll: true }); });
    lk.dataset.f = 'ver-hoje'; lk.setAttribute('aria-expanded', ab); lk.setAttribute('aria-controls', 'sd-lista'); hj.push(lk);
    if (ab) { const l = el('div', 'sd-lista'); l.id = 'sd-lista'; z.feito.forEach(p => { const r = el('div', 'sd-fe'); r.append(el('span', 'mn', hh(Date.parse(z.tp(p)))), el('span', '', p.t)); l.append(r); }); hj.push(l); }
  } else hj = [el('p', 'muted', 'Nada concluído hoje.')];
  nos.push(sec('Hoje', '', 'sd-s-hoje', ...hj));
  const ac = el('section', 'cfg-sc sd-ac');
  if (SESSOES.includes(d)) ac.append(btn('btn go', 'Abrir a conversa com ela', () => { fecharSessao(false); cvDestino = d; if (!cvAberta) { cvAberta = true; localStorage.setItem(CV_ABERTA, '1'); } rolar = true; conversa(); $('cv-texto')?.focus({ preventScroll: true }); }));
  ac.append(btn('btn', 'Ver os cartões dela', () => { fecharSessao(false); sessF = d; draw(); document.querySelector('.so.sf .lk')?.focus({ preventScroll: true }); }));
  [...ac.children].forEach((b, i) => { b.dataset.f = 'ac' + i; });
  nos.push(ac); m.replaceChildren(...nos); sc.scrollTop = rol; sdQuebra();
  if (foco) { const y = [...m.querySelectorAll('[data-k],[data-f]')].find(x => (x.dataset.k || x.dataset.f) === foco); (y || $('sd-fechar')).focus({ preventScroll: true }); }
}
/* o ponto do meio separa o estado da última atividade; se a última atividade quebrar de linha, o ponto some (nunca começa a linha de baixo) */
function sdQuebra() { const sp = $('sd-sp'), si = $('sd-si'), es = $('sd-es'); sp.hidden = !si.textContent; if (sp.hidden || $('sd').hidden) return; if (si.offsetTop > es.offsetTop + 2) sp.hidden = true; }
addEventListener('resize', () => { if (sdAberta) sdQuebra(); });
function abrirSessao(d) {
  if (sdAberta) return; sdOrigem = document.activeElement; sdAberta = d; $('sd').hidden = false; document.body.classList.add('sd-aberta'); FUNDO().forEach(e => { if (e) e.inert = true; });
  sessao(true); $('sd').querySelector('.cfg-md').scrollTop = 0; sdQuebra(); $('sd-fechar').focus(); equipe();
}
function fecharSessao(voltar = true) {
  if (!sdAberta) return; const d = sdAberta, o = sdOrigem; sdAberta = null; sdOrigem = null; $('sd').hidden = true; document.body.classList.remove('sd-aberta'); FUNDO().forEach(e => { if (e) e.inert = false; }); equipe();
  if (voltar) (document.querySelector(`#equipe [data-s="${d}"]`) || (o && document.contains(o) && o))?.focus({ preventScroll: true });
}
$('sd-fechar').onclick = () => fecharSessao();
let sdDown = false; $('sd').onpointerdown = e => { sdDown = e.target === $('sd'); };
$('sd').onclick = e => { if (e.target === $('sd') && sdDown) fecharSessao(); sdDown = false; };
$('sd').onkeydown = e => {
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fecharSessao(); return; }
  if (e.key !== 'Tab') return;
  const l = [...$('sd').querySelectorAll('button,a[href],[tabindex]')].filter(x => !x.disabled && x.tabIndex >= 0 && x.getClientRects().length);
  if (!l.length) return; const p = l[0], u = l.at(-1);
  if (e.shiftKey && document.activeElement === p) { e.preventDefault(); u.focus(); } else if (!e.shiftKey && document.activeElement === u) { e.preventDefault(); p.focus(); }
};
function mostrar(dentro) { $('fora').hidden = true; document.body.classList.remove('fora'); if (!dentro) { fecharCfg(false); entReset(); } porta(!dentro); $('esqueleto').hidden = true; $('app').hidden = $('ask').hidden = !dentro; $('fab').hidden = !dentro || cel.matches; dentroAgora = dentro; acomodar(); barra(); }
/* painel da esquerda (a partir de 1280 px): os mesmos blocos, com os mesmos ids, são levados para dentro dele; abaixo disso voltam ao lugar */
function acomodar() {
  const p = $('painel'), quer = larga.matches && dentroAgora; p.hidden = !quer;
  if (quer === painelOn) return; painelOn = quer;
  const ph = quer ? 'O que você precisa? Peça algo' : ''; if (ph) $('novo').placeholder = ph; else $('novo').removeAttribute('placeholder');
  if (quer) {
    $('equipe').before(levar('projs'));   // os botões de projeto sobem para o cabeçalho
    menuCriar(); const rod = el('div', 'mn-rod'); rod.append(MN.voz, levar('rodape'));
    const rolo = el('div', 'mn-rolo'), pe = el('div', 'mn-pe'); rolo.append(levar('frentes')); pe.append(...['tiles', 'env'].map(levar), rod);   // só a lista de Trabalho rola; o topo (projeto, módulos) e o pé (resumo, consumo, ambientes, voz, configurações) ficam à vista
    p.replaceChildren(MN.topo, MN.proj, MN.mod, rolo, pe);
  } else { $('equipe').hidden = true; menuLugar(null); while (lugares.length) { const [n, m] = lugares.pop(); m.replaceWith(n); } p.replaceChildren(); }
  document.body.classList.toggle('mn-red', mnR());
  if (!$('voz').hidden) vozRetexto();
}
/* com a conversa aberta, o painel sai de cena e fica uma aba na borda; clicar traz o painel por cima, com sombra */
function painelSobre(on) {
  document.body.classList.toggle('painel-sobre', on); $('aba-painel').setAttribute('aria-expanded', on);
  if (on) $('painel').querySelector('.p-fechar')?.focus({ preventScroll: true }); else if (document.activeElement?.closest?.('#painel') || document.activeElement === document.body) $('aba-painel').focus({ preventScroll: true });
}
$('aba-painel').onclick = () => painelSobre(!document.body.classList.contains('painel-sobre'));
/* com o menu reduzido (ou na tela de Pesquisas) não há gaveta: o menu já cabe */
function abaPainel() {
  const b = $('aba-painel'), n = V().filter(p => p.s === 'wait').length, e = $('aba-n'); b.hidden = !(painelOn && cvAberta && !assim.matches && !mnRed && deskV === 'mesa'); e.textContent = n || ''; e.hidden = !n;
  b.setAttribute('aria-label', n ? `Mostrar o painel. ${n} ${n > 1 ? 'esperam' : 'espera'} você` : 'Mostrar o painel'); b.title = 'Mostrar o painel';
}
/* celular (até 560 px): uma coluna, abas com número, barra de baixo Mesa / Pesquisas / Painel */
function abas() {
  const n = k => V().filter(p => p.s === k).length, d = el('div', 'mabas'); d.setAttribute('role', 'tablist'); d.setAttribute('aria-label', 'Pedidos');
  [['run', 'Em andamento'], ['queue', 'Na fila'], ['done', 'Concluídos']].forEach(([k, t]) => {
    const b = btn('mab', '', () => { aba = k; draw(); $('ab-' + k)?.focus({ preventScroll: true }); }), q = n(k), par = k === 'run' ? V().filter(p => p.s === 'run' && p.m >= DIA).length : 0;
    b.id = 'ab-' + k; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', aba === k); b.append(el('span', '', t), el('b', '', String(q))); if (par) { b.append(el('i', 'par', par + ' parado' + (par > 1 ? 's' : ''))); } d.append(b);
  }); return d;
}
function irVista(v) { if (deskV !== 'mesa') irDesk('mesa'); vista = v; if (v === 'painel') verF = true; barra(); if (D) draw(); scrollTo({ top: 0 }); }   // no Painel do celular as frentes já vêm abertas, para tocar numa
function barra() {
  const on = cel.matches && dentroAgora; document.body.classList.toggle('cel', on); if (on) $('novo').placeholder = 'O que você precisa? Peça algo'; else if (!painelOn) $('novo').removeAttribute('placeholder'); document.body.dataset.vista = on ? vista : '';
  const b = $('bbar'); b.hidden = !on; if (!on) return;
  [['mesa', 'b-mesa'], ['pesq', 'b-pesq'], ['painel', 'b-painel']].forEach(([v, id]) => { const x = $(id), marca = vista === v && deskV !== 'arq'; x.setAttribute('aria-pressed', marca); x.classList.toggle('on', marca); if (marca) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current'); });
  const n = V().filter(p => p.s === 'wait').length; $('b-mesa-n').textContent = n || ''; $('b-mesa-n').hidden = !n;
  /* a proposta da Arquitetura esperando decisão não está na Mesa: no celular o selo âmbar vai na aba Painel e no item Arquitetura de dentro dele (a mesma contagem PA do menu do computador) */
  const q = PA.filter(p => cur === 'all' || p.j === cur).length, ver = q > 1 ? `${q} esperam você` : `${q} espera você`;
  [['b-painel-n', 'b-painel', 'Painel'], ['p-arq-n', 'p-arq', 'Arquitetura']].forEach(([i, bt, nm]) => { const s = $(i); s.textContent = q || ''; s.hidden = !q; $(bt).setAttribute('aria-label', q ? `${nm}, ${ver}` : nm); });
  { const i = $('p-arq-i'); if (!i.firstChild) i.replaceWith(Object.assign(ICO.arq(), { id: 'p-arq-i' })); }   // o mesmo ícone da Arquitetura no menu da tela larga
  $('p-arq').hidden = !(vista === 'painel' && deskV !== 'arq');
}
['mesa', 'pesq', 'painel'].forEach(v => { $('b-' + v).onclick = () => irVista(v); });
$('p-arq').onclick = () => irDesk('arq', () => $('aq-tit')?.focus({ preventScroll: true }));
let arr = null;   // arrastar o cabeçalho da folha para baixo recolhe a conversa
document.addEventListener('touchstart', e => { arr = cel.matches && cvAberta && e.target.closest?.('.cv-topo') ? e.touches[0].clientY : null; }, { passive: true });
document.addEventListener('touchend', e => { if (arr != null && e.changedTouches[0].clientY - arr > 70) $('cv-tit').click(); arr = null; }, { passive: true });
cel.addEventListener('change', () => { barra(); $('fab').hidden = !dentroAgora || cel.matches; if (D && dentroAgora) draw(); });
function levar(id) { const n = $(id), m = document.createComment(id); n.replaceWith(m); lugares.push([n, m]); return n; }
function textoVoz(on) { return on ? 'Ligada' : 'Desligada'; }   // o texto é só para leitor de tela: o botão é uma chave liga/desliga
function vozRetexto() { const b = $('voz'); b.textContent = textoVoz(b.getAttribute('aria-pressed') === 'true'); }
/* ---------- menu lateral (a partir de 1280 px): projeto, módulos, trabalho, resumo, ambientes, voz e configurações ----------
   O painel antigo virou o menu: os mesmos blocos (frentes, resumo, ambientes, configurações) continuam com os mesmos ids; o que é novo
   aqui é o topo (reduzir, projeto, módulos) e a linha da Voz. Reduzido, o menu fica só com ícones e pontos; a escolha fica neste aparelho. */
const NS = 'http://www.w3.org/2000/svg';
const ico = (...ds) => { const s = document.createElementNS(NS, 'svg'); Object.entries({ width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'aria-hidden': 'true' }).forEach(([k, v]) => s.setAttribute(k, v)); s.classList.add('mn-i'); ds.forEach(d => { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); s.append(p); }); return s; };
const ICO = {
  mesa: () => ico('M5 4h14a2 2 0 012 2v2a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2z', 'M5 14h14a2 2 0 012 2v2a2 2 0 01-2 2H5a2 2 0 01-2-2v-2a2 2 0 012-2z'),
  pesq: () => ico('M11 4a7 7 0 100 14 7 7 0 000-14z', 'M20 20l-4-4'),
  arq: () => ico('M4.5 3h4A1.5 1.5 0 0110 4.5v3A1.5 1.5 0 018.5 9h-4A1.5 1.5 0 013 7.5v-3A1.5 1.5 0 014.5 3z', 'M15.5 3h4A1.5 1.5 0 0121 4.5v3A1.5 1.5 0 0119.5 9h-4A1.5 1.5 0 0114 7.5v-3A1.5 1.5 0 0115.5 3z', 'M10 15h4a1.5 1.5 0 011.5 1.5v3A1.5 1.5 0 0114 21h-4a1.5 1.5 0 01-1.5-1.5v-3A1.5 1.5 0 0110 15z', 'M6.5 9v3h11V9M12 12v3'),
  pasta: () => ico('M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z'),
  voz: () => ico('M4 10v4h4l5 4V6L8 10H4zM17 9a4 4 0 010 6'),
  cfg: () => ico('M4 7h10M18 7h2M4 17h2M10 17h10', 'M16 5a2 2 0 100 4 2 2 0 000-4z', 'M8 15a2 2 0 100 4 2 2 0 000-4z'),
  col: () => ico('M5 4h14a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2z', 'M9 4v16'),
};
const MODULOS = [['mesa', 'Mesa'], ['pesq', 'Pesquisas'], ['arq', 'Arquitetura']];
function menuCriar() {
  if (MN.topo) return;
  const top = el('div', 'mn-top'), col = btn('mn-ib', '', () => mnReduzir(!mnRed)); col.id = 'mn-col'; col.append(ICO.col());
  const logo = el('span', 'mn-logo', 'C'); logo.setAttribute('aria-hidden', 'true');
  const fechar = btn('lk p-fechar', 'Recolher o painel', () => painelSobre(false));
  top.append(logo, el('span', 'mn-nome', 'Central'), col, fechar); MN.topo = top; MN.col = col;
  const pj = el('div', 'mn-pj'), pb = btn('mn-sel', '', () => { mnProjAberto = !mnProjAberto; pintarMenu(); }), lb = el('div', 'mn-lbl', 'Projeto'), pop = el('div', 'mn-pop');
  pb.id = 'mn-pj'; pb.setAttribute('aria-haspopup', 'true'); pb.setAttribute('aria-controls', 'mn-pop'); pop.id = 'mn-pop'; pop.hidden = true;
  pb.append(ICO.pasta(), el('span', 'mn-t mn-pn'), el('span', 'mn-t mn-cv', '▾'), el('span', 'mn-let')); pj.append(lb, pb, pop); MN.proj = pj; MN.pb = pb; MN.pop = pop;
  const md = el('div', 'mn-md'), l = el('div', 'mn-list'); md.append(el('div', 'mn-lbl', 'Módulos'), l); md.setAttribute('role', 'group'); md.setAttribute('aria-label', 'Módulos');
  MODULOS.forEach(([id, nome]) => {
    const b = btn('mi', '', () => { if (id === 'mesa') { if (deskV !== 'mesa') irDesk('mesa', () => b.focus({ preventScroll: true })); else { fr = null; scrollTo({ top: 0, behavior: 'smooth' }); } } else if (id === 'arq') irDesk('arq', () => $('aq-tit')?.focus({ preventScroll: true })); else irDesk('pesq', () => $('pq-tit').focus({ preventScroll: true })); });
    b.id = 'mn-' + id; b.dataset.mod = id; b.append(ICO[id](), el('span', 'mn-t', nome));
    const n = el('span', 'bdg'), p = el('span', 'pt'); p.setAttribute('aria-hidden', 'true'); b.append(n, p); b.title = nome;
    l.append(b);
  }); MN.mod = md;
  const v = btn('mi', '', () => { if (!$('voz').hidden) $('voz').click(); }); v.id = 'mn-voz'; v.append(ICO.voz(), el('span', 'mn-t', 'Voz'), el('span', 'mn-t mn-vs')); MN.voz = v;
  new MutationObserver(() => pintarVoz()).observe($('voz'), { attributes: true, attributeFilter: ['hidden', 'aria-pressed'] });
  new MutationObserver(() => pintarVoz()).observe($('voz-prog'), { attributes: true, childList: true, subtree: true, attributeFilter: ['hidden', 'aria-valuenow'] });
  document.addEventListener('pointerdown', e => { if (mnProjAberto && !e.target.closest?.('.mn-pj')) { mnProjAberto = false; pintarMenu(); } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && mnProjAberto) { e.preventDefault(); mnProjAberto = false; pintarMenu(); MN.pb.focus({ preventScroll: true }); } });
}
function pintarVoz() {
  if (!MN.voz) return; const on = $('voz').getAttribute('aria-pressed') === 'true', t = on ? 'ligada' : 'desligada';
  const pr = document.querySelector('#voz-prog [role=progressbar]'), bx = !$('voz-prog').hidden && on ? (pr ? `baixando ${pr.getAttribute('aria-valuenow')}%` : 'preparando…') : '';   // o download só aparece enquanto acontece
  MN.voz.hidden = $('voz').hidden; MN.voz.querySelector('.mn-vs').textContent = bx || t; MN.voz.classList.toggle('bx', !!bx); MN.voz.classList.toggle('lig', on); MN.voz.setAttribute('aria-label', 'Voz, ' + (bx || t)); MN.voz.title = 'Voz: ' + (bx || t);
}
function pintarMenu() {
  if (!painelOn || !MN.topo || !D) return;
  const wait = V().filter(p => p.s === 'wait').length, pq = pesqItens().filter(p => p.e === 'wait').length, ver = x => x > 1 ? `${x} esperam você` : `${x} espera você`;
  MN.col.setAttribute('aria-expanded', !mnRed); MN.col.setAttribute('aria-label', mnRed ? 'Abrir o menu' : 'Reduzir o menu'); MN.col.title = MN.col.getAttribute('aria-label');
  const pn = cur === 'all' ? 'Todos os projetos' : nome(cur); MN.pb.setAttribute('aria-expanded', mnProjAberto); MN.pb.querySelector('.mn-pn').textContent = pn; MN.pb.querySelector('.mn-let').textContent = pn[0]; MN.pb.title = 'Projeto: ' + pn; MN.pb.setAttribute('aria-label', 'Projeto: ' + pn);
  MN.pop.hidden = !mnProjAberto || mnRed;
  MN.pop.replaceChildren(...[['all', 'Todos os projetos'], ...J.map(j => [j.id, j.nome])].map(([k, t]) => {
    const n = P.filter(p => p.s === 'wait' && soltas(p) && (k === 'all' || p.j === k)).length, b = btn('mi' + (cur === k ? ' on' : ''), '', () => { mnProjAberto = false; escolherProj(k); MN.pb.focus({ preventScroll: true }); });
    if (cur === k) b.setAttribute('aria-current', 'true'); b.append(el('span', 'mn-pt', t), el('span', 'mn-ps', n ? ver(n) : 'nada espera')); return b;
  }));
  const aq = PA.filter(p => cur === 'all' || p.j === cur).length;   // propostas da Arquitetura que esperam decisão: não estão na Mesa, só aqui e na Arquitetura
  [['mesa', wait], ['pesq', pq], ['arq', aq]].forEach(([id, n]) => {
    const b = $('mn-' + id), nome = id === 'mesa' ? 'Mesa' : id === 'pesq' ? 'Pesquisas' : 'Arquitetura', ativo = deskV === id;
    b.classList.toggle('on', ativo); if (ativo) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    b.querySelector('.bdg').textContent = n || ''; b.querySelector('.bdg').hidden = !n; b.querySelector('.pt').hidden = !n; b.setAttribute('aria-label', n ? `${nome}, ${ver(n)}` : nome);
  });
  pintarVoz();
}
function mnReduzir(v) {
  mnRed = v; localStorage.setItem(MN_CHAVE, v ? '1' : '0'); mnProjAberto = false;
  if (v) { document.body.classList.remove('painel-sobre'); $('aba-painel').setAttribute('aria-expanded', 'false'); }   // reduzido: não há gaveta
  document.body.classList.toggle('mn-red', mnR());
  if (D) { frentes(); pintarMenu(); abaPainel(); }
}
/* o menu mora na Mesa; na tela de Pesquisas ele vai para a coluna da esquerda dela, o mesmo menu, e volta ao sair */
function menuLugar(slotId) {   // slotId: 'pq-menu' (Pesquisas), 'aq-menu' (Arquitetura) ou null (volta para casa)
  const p = $('painel'), slot = slotId ? $(slotId) : null, foco = p.contains(document.activeElement) ? document.activeElement : null;
  if (p.parentNode === slot) return;
  if (MN.casa?.parentNode) { MN.casa.replaceWith(p); MN.casa = null; }   // antes de ir a outro lugar, volta para casa
  if (slot) { MN.casa = document.createComment('painel'); p.before(MN.casa); slot.append(p); }
  foco?.focus({ preventScroll: true });
}
addEventListener('keydown', e => { if (e.key === 'Escape' && sdAberta) { fecharSessao(); return; } if (e.key === 'Escape' && document.body.classList.contains('painel-sobre')) { painelSobre(false); return; } if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && painelOn) { e.preventDefault(); $('novo').focus(); } });
Voz.aoMudar(() => { if (D) pintarFala(); });
assim.addEventListener('change', () => { if (assim.matches) painelSobre(false); abaPainel(); });
larga.addEventListener('change', () => { acomodar(); if (D && dentroAgora) draw(); });
m1440.addEventListener('change', () => { if (D && dentroAgora) deskVista(); });
assim.addEventListener('change', () => { if (D && dentroAgora) deskVista(); });   // o menu em faixa estreita e a coluna do Poulenc dependem da largura
addEventListener('resize', () => PF.recolher());
let lendo = false, abrirAoCompletar = false;
const esperaDepoisDeFalha = n => n <= ESPERAS.length ? ESPERAS[n - 1] : ESPERA_FIM;   // 5 s, 20 s, 1 min, depois a cada 2 min
async function ler(forcar) {
  if (lendo || !Dados.temAcesso()) return;
  if (!forcar && (Fonte.parada || (Fonte.proxima && Date.now() < Fonte.proxima))) return;
  if (forcar) Fonte.parada = false;
  lendo = true; Fonte.tentando = true; const aviso = setTimeout(() => { if (lendo && D) { lendoVisivel = true; pintarEstado(); } }, 600);
  if (forcar || Fonte.falhas) pintarEstado();
  try {
    if (forcar || !D) {   // os eventos do servidor trazem o que muda
      const primeira = !D; D = await Dados.tudo(); Dados.limpar(D);
      if (primeira) { mostrar(true); montar(); if (D.completo === false) abrirAoCompletar = true; else open = primeiroQueEspera(); draw(); } else redesenhar();   // carga do servidor ainda chegando: o cartão a abrir só se escolhe com tudo na mão
    } else if (document.activeElement?.closest?.('#pq-falar')) { montar(); deskVista(); } else if (!document.activeElement?.matches('input,textarea,select')) redesenhar();
    Fonte.falhas = 0; Fonte.proxima = 0; Fonte.limite = null; Fonte.lidoEm = Date.now();
    estado('Em dia às ' + hh(Date.now()));
    if (Dados.saida().some(i => i.falhou)) Dados.enviar();
    Dados.gravarVista();
  } catch (e) {
    if (e.servidor) {   // erro do servidor da Central: a chave do GitHub não tem nada a ver com isso e não se apaga; ligado o servidor, não há volta ao GitHub
      const recusa = e.status === 401 ? 'chave' : e.status === 403 && e.erro === 'origem' ? 'origem' : '';   // só o 401 é chave; o 403 `origem` é o endereço da página
      Fonte.falhas++; Fonte.proxima = Date.now() + esperaDepoisDeFalha(Fonte.falhas); Fonte.parada = !!recusa;   // recusado: não insiste até a chave ou o endereço mudar
      if (!D) foraDoAr(recusa); else if (recusa === 'chave') estado('O servidor não aceitou a chave. Confira em Servidor da Central.', true); else if (recusa) estado('O servidor não aceita o endereço desta página.', true);
    } else if (e.status === 401 && !Dados.temAcesso()) {   // sem a chave do servidor: só a entrada
      D = null; Object.assign(Fonte, { falhas: 0, proxima: 0, limite: null, inicio: 0 }); mostrar(false);
    } else if (e.status || !navigator.onLine || /fetch|network|load failed|rede|abort|timed?\s?out/i.test(`${e.name} ${e.message}`)) {
      Fonte.falhas++; Fonte.proxima = Date.now() + esperaDepoisDeFalha(Fonte.falhas);
      if (!D) estado('Lendo a Central…');
    } else { console.error(e); estado('Erro na página: ' + e.message, true); }
  } finally { clearTimeout(aviso); lendo = false; Fonte.tentando = false; lendoVisivel = false; pintarEstado(); }
}
/* Servidor ligado e sem resposta na abertura (ou chave recusada): a página não volta ao GitHub; diz o que houve e deixa tentar de novo
   e abrir "Servidor da Central" (o rodapé fica à mostra, o resto do app não). */
function foraDoAr(recusa) {
  $('esqueleto').hidden = true; porta(false); $('fora').hidden = false; $('app').hidden = false; document.body.classList.add('fora');
  $('fora-txt').textContent = recusa === 'origem' ? 'O servidor da Central não aceita o endereço desta página. Abra a Central pelo endereço do servidor.' : recusa ? 'O servidor da Central não aceitou a chave. Troque a chave em Configurações.' : 'O servidor da Central está fora do ar. Tentando de novo…';
  $('fora-tentar').hidden = recusa;
}
$('fora-tentar').onclick = () => { $('fora-txt').textContent = 'Tentando agora…'; Dados.servidor.tentar(); ler(true); };
function iniciar(jaLigado) {
  if (!Dados.temAcesso()) { mostrar(false); return; }
  porta(false); Fonte.inicio = Date.now(); $('esqueleto').classList.remove('parado'); $('esqueleto').hidden = false; estado('Lendo a Central…');
  if (!jaLigado) Dados.servidor.ligar();   // (a entrada já ligou ao configurar) sem servidor configurado, não faz nada; antes da primeira leitura, que com ele ligado divide a mesma carga
  ler(true); Dados.enviar();
}
/* o que chega pelo fluxo do servidor entra na hora: a conversa, as respostas e a voz não esperam a leitura periódica */
Dados.servidor.aoEvento(() => {
  if (!D) { if (Dados.servidor.ativo() && !Fonte.parada) ler(true); return; }   // a carga terminou depois de uma queda na abertura: lê já, sem esperar a próxima tentativa
  const faltava = D.completo === false;
  Dados.servidor.sobre(D); Dados.limpar(D);
  if (faltava && D.completo !== false) { if (abrirAoCompletar && open === null) open = primeiroQueEspera(); abrirAoCompletar = false; Dados.enviar(); }   // carga completa: escolhe o cartão e confere a fila
  if (document.activeElement?.id === 'cv-texto') { montar(); conversa(); const t = $('cv-texto'); if (t) { const s = [t.selectionStart, t.selectionEnd]; t.focus({ preventScroll: true }); t.setSelectionRange(...s); } }   // escrevendo na conversa: a lista atualiza, o campo fica como está
  else if (document.activeElement?.closest?.('#pq-falar')) { montar(); deskVista(); }   // escrevendo um pedido ao Poulenc: o histórico atualiza, o campo fica como está
  else if (document.activeElement?.matches('input,textarea,select')) montar(); else redesenhar();   // montar() também avisa a voz
});
Dados.servidor.aoReligar(() => { Fonte.parada = false; ler(true); });   // chave ou endereço trocados em outra aba
let conexaoAntes = null;
Dados.servidor.aoConexao(c => {
  if (conexaoAntes === 'ok' && c !== 'ok') { okAte = Date.now(); quedaDesde = okAte; }
  if (c === 'ok') { quedaDesde = 0; if (conexaoAntes !== 'ok') Dados.enviar(); }
  if (c === 'ligando') { ligandoDesde = Date.now(); quedaDesde = 0; okAte = 0; }
  if (c === 'chave' && conexaoAntes !== 'chave' && $('porta').hidden) abrirCfg(true);   // a chave foi recusada: a janela abre sozinha, no campo da chave
  conexaoAntes = c; pintarEstado();
});
function situacaoServidor() {
  const S = Dados.servidor, on = S.ativo();
  $('srv-sit').textContent = on ? `Ligado desde ${hh(Date.parse(S.desde()) || Date.now())}` : 'Desligado';
  $('srv-sit').title = on ? S.endereco() : '';
  $('srv-desligar').hidden = !on; $('srv-chave').placeholder = on ? 'Guardada neste aparelho' : '';
  $('srv-ms').textContent = on && S.testeMs() ? `respondeu em ${S.testeMs()} ms` : ''; pintarCfg();
  $('srv-end').placeholder = S.mesmaOrigem() ? 'Esta mesma origem (' + new URL(S.mesmaOrigem()).host + ')' : 'https://central.devtrails.com.br';
}
/* ---------- janela de Configurações: voz, servidor da Central e este aparelho ---------- */
let cfgOrigem = null;
const FUNDO = () => [document.querySelector('main'), $('v-pesq'), $('v-arq'), $('conversa'), $('fab'), $('bbar'), $('faixa')];   // o que fica parado (inert) enquanto a janela está aberta
const cfgAberta = () => !$('cfg').hidden;
function abrirCfg(foco) {
  if (!cfgAberta()) {
    cfgOrigem = document.activeElement; $('cfg').hidden = false; document.body.classList.add('cfg-aberta'); FUNDO().forEach(e => { if (e) e.inert = true; });
    $('srv-abrir').setAttribute('aria-expanded', 'true'); $('srv-end').value = localStorage.getItem('central.servidor.endereco') || ''; $('srv-chave').value = ''; $('srv-msg').textContent = ''; $('sair-conf').hidden = true; situacaoServidor();
  }
  $('cfg-fechar').focus();   // o foco começa sempre no Fechar: nada de teclado levantando sem ninguém pedir
}
function fecharCfg(voltar = true) {
  if (!cfgAberta()) return;
  $('cfg').hidden = true; document.body.classList.remove('cfg-aberta'); FUNDO().forEach(e => { if (e) e.inert = false; }); $('srv-abrir').setAttribute('aria-expanded', 'false');
  const o = cfgOrigem; cfgOrigem = null;
  if (voltar) { const x = o && o !== document.body && document.contains(o) && o.getClientRects().length ? o : $('srv-abrir'); x.focus({ preventScroll: true }); }
}
$('srv-abrir').onclick = () => abrirCfg(false);
$('cfg-fechar').onclick = () => fecharCfg();
let fundoDown = false;
$('cfg').onpointerdown = e => { fundoDown = e.target === $('cfg'); };
$('cfg').onclick = e => { if (e.target === $('cfg') && fundoDown) fecharCfg(); fundoDown = false; };
$('cfg').onkeydown = e => {
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fecharCfg(); return; }
  if (e.key !== 'Tab') return;
  const l = [...$('cfg').querySelectorAll('button,input,select,a[href],[tabindex]')].filter(x => !x.disabled && x.tabIndex >= 0 && x.getClientRects().length);
  if (!l.length) return; const p = l[0], u = l.at(-1);
  if (e.shiftKey && document.activeElement === p) { e.preventDefault(); u.focus(); } else if (!e.shiftKey && document.activeElement === u) { e.preventDefault(); p.focus(); }
};
/* a linha única no painel: ponto e situação do servidor; vermelha, com o motivo, quando há problema */
function pintarCfg() {
  const S = Dados.servidor, on = S.ativo(), c = on ? S.conexao() : null;
  const [cor, t] = !on ? ['', 'servidor desligado'] : c === 'chave' ? ['bad', 'chave recusada'] : c === 'origem' ? ['bad', 'endereço não aceito'] : c === 'ok' ? ['ok', 'servidor ligado'] : c === 'ligando' ? ['at', 'conectando…'] : ['at', 'sem conexão'];
  $('srv-abrir').classList.toggle('al', cor === 'bad'); $('srv-abrir').setAttribute('aria-label', 'Configurações, ' + t); $('srv-abrir').title = 'Configurações: ' + t; $('cfg-dot').className = 'cfg-dot' + (cor ? ' ' + (cor === 'bad' ? 'err' : cor) : ''); $('cfg-sit').textContent = t;
  $('srv-dot').className = 'cfg-dot' + (cor ? ' ' + (cor === 'bad' ? 'err' : cor) : '');
}
$('srv-ver').onclick = () => { const v = $('srv-chave').type === 'password'; $('srv-chave').type = v ? 'text' : 'password'; $('srv-ver').textContent = v ? 'Ocultar' : 'Mostrar'; $('srv-ver').setAttribute('aria-pressed', v); };
$('servidor').onsubmit = async e => {
  e.preventDefault();
  const S = Dados.servidor, chave = $('srv-chave').value.trim() || (S.ativo() ? localStorage.getItem('central.servidor.chave') : ''), bt = $('servidor').querySelector('.go');
  bt.disabled = true; $('srv-msg').textContent = 'Testando…';
  const erro = await S.testar($('srv-end').value, chave);
  bt.disabled = false;
  if (erro) { $('srv-msg').textContent = erro; return; }
  S.configurar($('srv-end').value, chave); $('srv-chave').value = ''; $('srv-msg').textContent = `Testado agora: respondeu em ${S.testeMs()} ms`; situacaoServidor(); ler(true);
};
$('srv-desligar').onclick = () => {
  Dados.servidor.esquecer(); $('srv-chave').value = ''; $('srv-msg').textContent = ''; situacaoServidor();
  D = null; fecharCfg(false); mostrar(false); entMsg('info', '', 'Servidor desligado neste aparelho. Informe a chave da Central para voltar.'); estado('Servidor desligado. Informe a chave da Central para continuar.');   // sem a chave do servidor não há de onde ler: pede a chave
};
/* resposta que ficou na fila: antes de gravar, confere se outra sessão mexeu no cartão enquanto ela esperava */
const assinatura = (j, id) => { const e = (D?.estado[j] || []).find(([x]) => x === id)?.[1]; return e ? `${e.s}|${(e.l || []).length}|${e.q || ''}` : ''; };
Dados.aoConferir(i => {
  if (!D || D.completo === false) return 'esperar';   // com páginas ainda chegando, o cartão pode estar na próxima
  if (Fonte.lidoEm < i.falhouEm) { ler(true); return 'esperar'; }   // a leitura mais nova ainda não chegou
  if (i.base == null || assinatura(i.projeto, i.evento.pedido) === i.base) return null;
  const ult0 = (D.estado[i.projeto] || []).find(([x]) => x === i.evento.pedido)?.[1]?.l?.[0], ult = ult0?.[0], t = typeof ult === 'number' ? ult : Date.parse(ult);
  return { em: isNaN(t) ? Date.now() : t, por: ult0?.[2] || '' };
});
Dados.aoMudar(() => { redesenhar(); pintarEstado(); ler(true); });
/* ---------- a porta: entrar com a chave da Central (sem ela a página não lê nem grava nada) ---------- */
const PADRAO = 'https://central.devtrails.com.br', ESPERA_TESTE = 20000;
const ent = { fase: 'vazio', alterar: false, end: '', ocupado: false, timer: 0 };   // fase: vazio | testando | recusada | fora | aviso
const semEsquema = u => u.replace(/^https:\/\//, ''), padraoEnd = () => Dados.servidor.mesmaOrigem() || PADRAO;
const hostDe = u => { try { return new URL(u).host; } catch { return u; } };
/* o cérebro do cabeçalho é um só: na entrada ele vem para o cartão (pequeno) e volta ao cabeçalho quando a pessoa entra */
function cerebro(naPorta) { const b = $('brain'); if (naPorta) $('ent-cer').append(b); else document.querySelector('.brand').prepend(b); }
function porta(on) { cerebro(on); $('porta').hidden = !on; document.body.classList.toggle('entrando', on); if (!on) clearTimeout(ent.timer); }
function entReset() {
  clearTimeout(ent.timer); Object.assign(ent, { fase: 'vazio', alterar: false, ocupado: false, end: Dados.servidor.endereco() || padraoEnd() });
  $('ent-chave').value = ''; $('ent-chave').type = 'password'; $('ent-ver').textContent = 'Mostrar'; $('ent-ver').setAttribute('aria-pressed', 'false');
  if (localStorage.getItem(Dados.CHAVE)) entMsg('info', 'Este aparelho precisa da chave do servidor.', 'A chave antiga do GitHub não dá mais acesso.'); else entMsg('', '');   // o defeito de 23/12: só a chave antiga guardada
  pintarPorta();
}
/* o aviso sai sempre num elemento novo: o leitor de tela anuncia o que aparece, não o que muda de texto */
function aviso(id, tipo, forte, resto) {
  const n = el('div', 'ent-msg' + (tipo ? ' ' + tipo : '')); n.id = id; n.hidden = !(forte || resto);
  if (forte) n.append(el('b', '', forte), ' '); n.append(resto || ''); n.setAttribute('role', tipo === 'err' ? 'alert' : 'status'); $(id).replaceWith(n);
}
function entMsg(tipo, forte, resto) { aviso('ent-msg', tipo, forte, resto); $('ent-dica').hidden = !!(forte || resto); }
function pintarPorta() {
  const testando = ent.fase === 'testando', fora = ent.fase === 'fora', bt = $('ent-ir');
  const cer = $('brain'), cinza = fora; if (cer.classList.contains('cinza') !== cinza) { cer.classList.toggle('cinza', cinza); cer.dispatchEvent(new Event('tema')); }
  const f = $('ent-chave').parentNode; f.classList.toggle('err', ent.fase === 'recusada'); f.classList.toggle('off', testando); $('ent-chave').readOnly = testando; $('ent-ver').disabled = testando;
  bt.classList.toggle('espera', testando); bt.setAttribute('aria-disabled', testando); bt.replaceChildren(...(testando ? [el('span', 'ent-spin'), 'Conferindo a chave…'] : [fora ? 'Tentar agora' : 'Entrar']));
  $('ent-end-grp').hidden = !ent.alterar; $('ent-srv').hidden = ent.alterar;
  $('ent-host').textContent = hostDe(ent.end); $('ent-dot').classList.toggle('warn', fora); $('ent-alterar').setAttribute('aria-expanded', ent.alterar);
}
const agendarTeste = () => { clearTimeout(ent.timer); ent.timer = setTimeout(() => conferir(true), ESPERA_TESTE); };
const enderecoDigitado = () => { const v = $('ent-end').value.trim(); return v && !/^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? 'https://' + v : v; };
async function conferir(auto) {
  if (ent.ocupado || $('porta').hidden) return;
  clearTimeout(ent.timer);
  const S = Dados.servidor, chave = $('ent-chave').value.trim(); if (ent.alterar) ent.end = enderecoDigitado();
  if (!chave) { ent.fase = 'recusada'; entMsg('err', 'Falta a chave.', 'Cole a chave da Central no campo.'); pintarPorta(); $('ent-chave').focus(); return; }
  ent.ocupado = true; if (!auto) { ent.fase = 'testando'; entMsg('', ''); pintarPorta(); }
  const erro = await S.testar(ent.end, chave), st = S.testeStatus();
  ent.ocupado = false; if ($('porta').hidden) return;
  if (!erro) {
    if (!S.configurar(ent.end, chave)) { ent.fase = 'aviso'; entMsg('err', 'Não consegui guardar a chave.', 'Tente de novo.'); pintarPorta(); return; }
    $('ent-chave').value = ''; ent.fase = 'vazio'; iniciar(true); return;   // a chave segue só para o `Srv`, que a guarda
  }
  if (st === null) { ent.fase = 'aviso'; ent.alterar = true; entMsg('err', 'O endereço do servidor não vale.', 'Confira se está completo.'); pintarPorta(); $('ent-end').focus(); return; }
  if (st === 401) { ent.fase = 'recusada'; entMsg('err', 'O servidor não aceitou esta chave.', 'Confira se copiou inteira e tente de novo.'); }
  else if (st === 403) { ent.fase = 'recusada'; entMsg('err', 'Esta chave não tem permissão.', 'Confira se é a chave de dono.'); }
  else if (st === 429) { ent.fase = 'aviso'; entMsg('warn', 'Muitas tentativas.', 'Espere um instante e tente de novo.'); }
  else if (st === 0 || st >= 500) { ent.fase = 'fora'; entMsg('warn', 'O servidor não respondeu.', `A chave não foi conferida. Tento de novo, sozinha, a cada ${ESPERA_TESTE / 1000} s.`); agendarTeste(); }
  else { ent.fase = 'aviso'; entMsg('warn', 'O servidor não aceitou o pedido.', 'A chave não foi conferida. Tente de novo.'); }
  pintarPorta(); if (!auto) $('ent-chave').focus({ preventScroll: true });
}
$('entrada').onsubmit = e => { e.preventDefault(); conferir(false); };
const verSenha = (campo, botao) => { const c = $(campo), v = c.type === 'password'; c.type = v ? 'text' : 'password'; $(botao).textContent = v ? 'Ocultar' : 'Mostrar'; $(botao).setAttribute('aria-pressed', v); };
$('ent-ver').onclick = () => verSenha('ent-chave', 'ent-ver');
$('ent-alterar').onclick = () => { ent.alterar = true; $('ent-end').value = semEsquema(ent.end); pintarPorta(); $('ent-end').focus(); };
$('ent-padrao').onclick = () => { $('ent-end').value = semEsquema(padraoEnd()); $('ent-end').focus(); };
$('sair').onclick = () => { $('sair-conf').hidden = false; $('sair-sim').focus({ preventScroll: true }); $('sair-conf').scrollIntoView({ block: 'end' }); };   // a confirmação aparece inteira, com os dois botões
$('sair-nao').onclick = () => { $('sair-conf').hidden = true; $('sair').focus(); };
$('sair-sim').onclick = async () => {
  await Dados.enviar(true);
  if (Dados.saida().some(i => !i.foi)) { $('sair-conf').hidden = true; dizer('Há resposta ainda não enviada. Tente de novo com conexão.'); $('sair').focus(); return; }
  localStorage.removeItem(Dados.CHAVE); Dados.servidor.esquecer(); D = null; Object.assign(Fonte, { falhas: 0, proxima: 0, limite: null, inicio: 0, lidoEm: 0 }); mostrar(false); entMsg('info', '', 'Chave esquecida neste aparelho.'); estado('Chave esquecida neste aparelho.');
};
/* a cada segundo: refaz a contagem da faixa e tenta ler quando a hora da próxima tentativa chega.
   Com a voz ligada lê a cada 4 s, inclusive em outra aba; sem ela, a cada 20 s com a aba à vista. */
let volta = 0, tique = 0;
setInterval(() => {
  tique++;
  if (Fonte.falhas) ler();   // a leitura sozinha espera a hora da próxima tentativa (5 s, 20 s, 1 min, depois 2 min)
  else if (tique % 4 === 0) { volta++; if (Voz.ligada() || (!document.hidden && volta % 5 === 0)) ler(); }
  if (!$('faixa').hidden || Fonte.falhas || (Dados.servidor.ativo() && Dados.servidor.conexao() !== 'ok')) pintarEstado();
  if (!D && Fonte.inicio && Date.now() - Fonte.inicio > LIGAR_ATE) $('esqueleto').classList.add('parado');
}, 1000);
document.addEventListener('visibilitychange', () => { if (document.hidden) { Dados.enviar(true); Dados.gravarVista(true); } else ler(); });
addEventListener('online', () => ler(true));
iniciar();
