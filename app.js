'use strict';
const $ = i => document.getElementById(i);
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const btn = (c, x, f) => { const b = el('button', c, x); b.type = 'button'; b.onclick = f; return b; };
const DIA = 1440, ha = m => m < 1 ? 'agora' : m < 60 ? `há ${m} min` : m < DIA ? `há ${Math.floor(m / 60)} h` : m < 2 * DIA ? 'há 1 dia' : `há ${Math.floor(m / DIA)} dias`;
const min = iso => Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60000)) || 0;
const hoje = iso => new Date(iso).toDateString() === new Date().toDateString();
const G = [['wait', 'Esperando você', 'Esperando'], ['run', 'Em andamento', 'Fazendo'], ['queue', 'Na fila', 'Na fila'], ['done', 'Concluídos hoje', 'Feitos']];
const COR = i => `var(--f${i % 5 + 1})`;
let D = null, J = [], F = [], P = [], cur = 'all', fr = null, open = null, envOpen = null, useOpen = false, ultimo = null, timer, refazer = false;
const draft = {};

/* ---------- dos arquivos para a tela ---------- */
function montar() {
  J = D.projetos;
  F = J.flatMap(j => (D.frentes[j.id] || []).map(f => ({ ...f, k: `${j.id}/${f.id}`, j: j.id }))).map((f, i) => ({ ...f, cor: COR(i) }));
  P = J.flatMap(({ id: j }) => {
    const m = new Map((D.estado[j] || []).map(([id, p]) => [id, { l: [], v: [], ...p, id, j, k: `${j}/${id}`, f: p.f && `${j}/${p.f}`, prim: '' }]));
    const lidas = D.lidas[j] || new Set(), chegou = new Set((D.respostas[j] || []).map(([id]) => id));
    const ev = [...(D.respostas[j] || []).map(([id, e]) => [id, e, lidas.has(id) ? 'read' : 'sent']),
      ...Dados.saida().filter(i => i.projeto === j && !chegou.has(i.id)).map(i => [i.id, i.evento, i.foi ? 'sent' : i.falhou ? 'falha' : 'pend'])]
      .sort((a, b) => a[0] < b[0] ? -1 : 1);
    for (const [id, e, rc] of ev) {
      let p = m.get(e.pedido);
      if (!p) {
        if (e.tipo !== 'pedido') continue;
        m.set(e.pedido, p = { id: e.pedido, j, k: `${j}/${e.pedido}`, f: e.frente && `${j}/${e.frente}`, s: 'queue', t: e.texto, l: [], v: [], prim: '' });
      }
      if (e.tipo === 'primeiro') p.prim = id;
      if (p.v.includes(id)) continue;                     // a sessão já tratou
      p.rc = rc;
      if (e.tipo === 'detalhe') p.pediu = true;           // a pergunta continua aberta
      if (e.tipo === 'pedido') p.l = [[e.em, e.origem || 'Pedido recebido'], ...p.l];
      if (e.tipo === 'cancelar') p.s = 'off';
      if (e.tipo === 'resposta') {
        p.l = [[e.em, p.cmd && e.texto === 'Feito' ? 'Você marcou como feito' : 'Você respondeu: ' + e.texto], ...p.l];
        if (p.s === 'wait') { p.s = 'run'; p.q = p.o = p.cmd = p.c = p.link = null; }
      }
    }
    return [...m.values()].map(p => ({ ...p, l: p.l.slice(0, 3), m: min(p.l[0]?.[0] || p.criado) }))
      .filter(p => p.s !== 'off');
  });
}
const fila = v => v.sort((a, b) => a.prim < b.prim ? 1 : a.prim > b.prim ? -1 : b.m - a.m);
const doDia = p => p.s !== 'done' || hoje(p.l[0]?.[0] || p.criado);
const V = () => P.filter(p => (cur === 'all' || p.j === cur) && (!fr || p.f === fr) && doDia(p));
const nome = k => J.find(x => x.id === k)?.nome || k;
const primeiroQueEspera = () => V().filter(p => p.s === 'wait').sort((a, b) => b.m - a.m)[0]?.k || null;
/* em "Todos", mostra o primeiro projeto que tem esse painel */
const painel = q => { const j = cur === 'all' ? J.find(x => D.painel[x.id]?.[q]) : J.find(x => x.id === cur && D.painel[cur]?.[q]); return j && { ...D.painel[j.id][q], j: j.id }; };

/* ---------- avisos e ações ---------- */
const ir = e => e.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
function dizer(x, item) {
  ultimo = item || null; $('toast').hidden = false; $('msg').textContent = x; $('undo').hidden = !item; clearTimeout(timer);
  timer = setTimeout(() => { $('toast').hidden = true; ultimo = null; }, item ? 9800 : 4000);
}
$('undo').onclick = () => {
  const ok = ultimo && Dados.tirar(ultimo.id); montar(); draw(); $('projs').firstChild.focus();
  if (ok) { $('toast').hidden = true; ultimo = null; } else dizer('Já foi enviado. Escreva no pedido para corrigir.');
};
function agir(p, evento, aviso, foco = true) {
  const item = Dados.por(p.j, { pedido: p.id, ...evento });
  montar(); draw(); (foco && $('b' + p.k) || $('projs').firstChild).focus(); dizer(aviso, item);
}
function responder(p, x) { x = x.trim(); if (!x) return; delete draft[p.k]; agir(p, { tipo: 'resposta', texto: x }, 'Resposta pronta. Enviando em 10 segundos.'); }
function criar(t, j, origem) {
  if (fr && F.find(f => f.k === fr)?.j !== j) fr = null;
  const p = { j, id: 'p' + Date.now() }; p.k = `${j}/${p.id}`; open = p.k; if (cur !== 'all') cur = j;
  agir(p, { tipo: 'pedido', texto: t, ...(fr ? { frente: fr.slice(j.length + 1) } : {}), ...(origem ? { origem } : {}) }, `Pedido criado em ${nome(j)}.`);
}

/* ---------- pedido ---------- */
const RC = { pend: 'Enviando em instantes', falha: 'Sem conexão: será enviada quando ela voltar', sent: 'Enviada, ainda não lida', read: 'Lida pela IA' };
function item(p) {
  const w = el('div'), ab = open === p.k, b = btn('row', '', () => { open = ab ? null : p.k; draw(); $('b' + p.k).focus(); }), t = el('b'), f = F.find(x => x.k === p.f);
  if (f) { const i = el('i', 'fd'); i.style.setProperty('--c', f.cor); t.append(i); }
  t.append(p.t); b.id = 'b' + p.k; b.setAttribute('aria-expanded', ab);
  if (cur === 'all') t.append(el('span', 'pj', nome(p.j)));
  if (p.s === 'run' && p.m >= DIA) t.append(el('span', 'stuck', 'Parado ' + ha(p.m)));
  b.append(t, el('span', 'n', ha(p.m)), el('span', 'u', p.q || p.l[0]?.[1] || '')); w.append(b);
  if (!ab) return w;
  const d = el('div', 'open');
  if (p.c) d.append(el('p', 'ctx', p.c));
  if (p.link && /^https:\/\//.test(p.link.u)) { const a = el('a', 'lk', p.link.t); a.href = p.link.u; a.target = '_blank'; a.rel = 'noopener noreferrer'; d.append(a); }
  if (p.cmd) {
    const c = el('div', 'cmd');
    c.append(el('code', '', p.cmd), btn('btn', 'Copiar', async () => { try { await navigator.clipboard.writeText(p.cmd); dizer('Comando copiado.'); } catch { dizer('Não deu para copiar. Selecione o texto do comando.'); } }));
    const g = btn('btn go', 'Feito', () => responder(p, 'Feito')); g.style.justifySelf = 'start'; d.append(c, g);
  }
  if (p.o?.length) { const o = el('div', 'opts'); p.o.forEach(({ r, c }) => { const x = btn('btn', r, () => responder(p, r)); if (c) x.append(el('small', '', c)); o.append(x); }); d.append(o); }
  if (p.d) { const x = el('div', 'det'); x.append(el('b', '', 'Detalhes'), el('p', '', p.d)); d.append(x); }
  if (p.rc) d.append(el('p', 'rc ' + p.rc, (p.pediu ? 'Pedido de detalhes: ' : '') + RC[p.rc]));
  if (p.s !== 'done') {
    const g = el('form', 'rep'), i = el('textarea'), lb = el('label', '', p.o?.length ? 'Ou escreva outra resposta' : 'Escrever sobre este pedido');
    lb.htmlFor = i.id = 'r' + p.k; i.rows = 1; i.maxLength = 8000; i.value = draft[p.k] || ''; i.oninput = () => { draft[p.k] = i.value; };
    g.append(lb, i, el('button', 'btn', 'Enviar')); g.onsubmit = e => { e.preventDefault(); responder(p, i.value); }; d.append(g);
  }
  if (f) d.append(el('p', 'small muted', 'Frente: ' + f.nome));
  const u = el('ul', 'log'); p.l.forEach(([m, x]) => { const l = el('li'); l.append(el('time', '', ha(min(m))), x); u.append(l); }); d.append(u);
  if (p.s !== 'done') {
    const a = el('div', 'acts'), mais = btn('lk', p.pediu ? 'Detalhes pedidos' : 'Pedir mais detalhes', () => { const x = (draft[p.k] || '').trim(); delete draft[p.k]; agir(p, { tipo: 'detalhe', texto: x }, 'Detalhes pedidos. O pedido continua aberto.'); });
    mais.disabled = !!p.pediu; a.append(mais);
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
  if (v.length) v.forEach(p => b.append(item(p))); else b.append(el('div', 'empty', 'Nada espera você agora.'));
  c.append(b); return c;
}

/* ---------- frentes, projetos, ambientes ---------- */
function frentes() {
  const v = F.filter(f => cur === 'all' || f.j === cur); if (!v.length) return null;
  const c = el('section', 'frs'), h = el('h2', '', 'Frentes'), b = el('div', 'panel'); if (fr) h.append(btn('lk', 'Ver todas', () => setF(null))); c.append(h, b);
  v.forEach(f => {
    const a = P.filter(p => p.f === f.k), dn = (f.feitos || 0) + a.filter(p => p.s === 'done').length, tt = (f.feitos || 0) + a.length;
    const w = a.filter(p => p.s === 'wait').length, st = a.filter(p => p.s === 'run' && p.m >= DIA).length;
    const x = btn('fr', '', () => setF(fr === f.k ? null : f.k)), l = el('span'), n = el('b'), i = el('i', 'fd'), g = el('i', 'pg'), y = el('i');
    x.id = 'f-' + f.k; x.style.setProperty('--c', f.cor); x.setAttribute('aria-pressed', fr === f.k); n.append(i, f.nome); if (cur === 'all') n.append(el('span', 'pj', nome(f.j)));
    l.append(n, el('span', 'n', tt ? `${dn} de ${tt}` : 'sem pedidos')); y.style.width = (tt ? dn / tt * 100 : 0) + '%'; g.append(y);
    x.append(l, g, el('small', w || st ? 'w' : '', w ? w + (w > 1 ? ' esperam você' : ' espera você') + (st ? `, ${st} parado${st > 1 ? 's' : ''}` : '') : st ? `${st} parado${st > 1 ? 's' : ''} há mais de um dia` : !tt ? 'Nada pedido ainda' : dn === tt ? 'Entregue' : a.some(p => p.s === 'run') ? 'Em andamento' : 'Na fila')); b.append(x);
  });
  return c;
}
function setF(k) { const o = fr; fr = k; open = primeiroQueEspera(); draw(); $('f-' + (k || o))?.focus(); }
function projetos() {
  const b = (k, t) => {
    const x = btn('', t, () => { cur = k; fr = null; envOpen = null; open = primeiroQueEspera(); draw(); const y = $('projs').querySelector('[aria-pressed=true]'); y.focus(); y.scrollIntoView({ block: 'nearest', inline: 'center' }); });
    const n = P.filter(p => p.s === 'wait' && (k === 'all' || p.j === k)).length; x.setAttribute('aria-pressed', cur === k);
    if (n) { const e = el('em', '', n); e.setAttribute('aria-label', n + ' esperando você'); x.append(e); } return x;
  };
  $('projs').replaceChildren(b('all', 'Todos'), ...J.map(j => b(j.id, j.nome)));
  const o = $('proj'), old = o.value; o.replaceChildren(...J.map(j => new Option(j.nome, j.id)), new Option('Novo projeto…', '+'));
  o.value = cur !== 'all' ? cur : J.some(x => x.id === old) ? old : J[0]?.id || '+'; $('npn').hidden = o.value !== '+';
}
function ambientes() {
  const v = painel('ambientes'), c = $('env'); c.hidden = !v; if (!v) return;
  const r = el('div', 'eb'); r.setAttribute('role', 'group'); r.setAttribute('aria-label', 'Ambientes de ' + nome(v.j));
  v.lista.forEach((a, i) => { const b = btn({ ok: 'ok', atencao: 'at', parado: 'bad' }[a.s] || 'at', '', () => { envOpen = envOpen === i ? null : i; ambientes(); $('env').querySelectorAll('.eb button')[i].focus(); }); b.setAttribute('aria-expanded', envOpen === i); b.append(el('i'), el('b', '', a.nome), el('span', '', a.palavra)); r.append(b); });
  c.replaceChildren(r); const x = v.lista[envOpen]; if (!x) return;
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
  const mk = (k, t, s, n, x, f) => { const b = btn('tile ' + k, '', f), l = el('span'); l.append(el('span', 'long', t), el('span', 'short', s)); b.setAttribute('aria-label', `${t}: ${n}. ${x}`); b.append(l, el('strong', '', n), el('small', '', x)); return b; };
  const c = mk('use', 'Consumo do dia', 'Tokens', z ? mi(T(z)) : '–', u ? 'Ver como reduzir' : 'Sem medição', () => { useOpen = !useOpen; consumo(); indicadores(); $('tiles').lastChild.focus(); }); c.setAttribute('aria-expanded', useOpen);
  $('tiles').replaceChildren(...G.map(([k, t, s]) => mk(k, t, s, by(k).length, sub[k], () => { const e = $('s-' + k); if (e) ir(e); })), c);
}

/* ---------- desenhar sem tirar o foco de quem está escrevendo ---------- */
function draw() {
  projetos(); ambientes(); indicadores(); consumo();
  const A = el('div'), B = el('div');[[A, 0], [A, 1], [B, 2], [B, 3]].forEach(([c, i]) => { const s = sec(G[i]); if (s) c.append(s); });
  const f = frentes(); if (f) B.prepend(f); const L = $('lists'); L.className = B.children.length ? '' : 'one'; L.replaceChildren(A, ...(B.children.length ? [B] : []));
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

/* ---------- entrar e manter em dia ---------- */
const estado = (t, falha) => { $('estado').textContent = t; $('estado').classList.toggle('falha', !!falha); };
function mostrar(dentro) { $('entrar').hidden = dentro; $('app').hidden = $('ask').hidden = $('fab').hidden = !dentro; }
let lendo = false;
async function ler(forcar) {
  if (lendo || !localStorage.getItem(Dados.CHAVE)) return; lendo = true;
  try {
    if (forcar || !D || await Dados.versao() !== D.versao) {
      const primeira = !D; D = await Dados.tudo(); Dados.limpar(D);
      if (primeira) { mostrar(true); montar(); open = primeiroQueEspera(); draw(); } else redesenhar();
    } else if (!document.activeElement?.matches('input,textarea,select')) redesenhar();
    estado('Em dia às ' + new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }));
    if (Dados.saida().some(i => i.falhou)) Dados.enviar();
  } catch (e) {
    if (e.status === 401 || (!D && [403, 404].includes(e.status))) {
      localStorage.removeItem(Dados.CHAVE); D = null; mostrar(false);
      estado(e.status === 401 ? 'A chave não vale ou venceu. Cole outra.' : 'Essa chave não abre o repositório. Confira o acesso a Contents, com leitura e escrita.', true);
    } else if (e.status || !navigator.onLine || /fetch|network|load failed|rede|abort|timed?\s?out/i.test(`${e.name} ${e.message}`)) estado('Sem conexão com o GitHub. Tentando de novo.', true);
    else { console.error(e); estado('Erro na página: ' + e.message, true); }
  } finally { lendo = false; }
}
function iniciar() {
  if (!localStorage.getItem(Dados.CHAVE)) { mostrar(false); return; }
  $('entrar').hidden = true; estado('Carregando…'); ler(true); Dados.enviar();
}
Dados.aoMudar(() => { redesenhar(); ler(true); });
$('entrar').onsubmit = e => { e.preventDefault(); localStorage.setItem(Dados.CHAVE, $('chave').value.trim()); $('chave').value = ''; iniciar(); };
$('sair').onclick = async () => {
  await Dados.enviar(true);
  if (Dados.saida().some(i => !i.foi)) { dizer('Há resposta ainda não enviada. Tente de novo com conexão.'); return; }
  localStorage.removeItem(Dados.CHAVE); D = null; mostrar(false); estado('Chave esquecida neste aparelho.');
};
setInterval(() => { if (!document.hidden) ler(); }, 20000);
document.addEventListener('visibilitychange', () => { if (document.hidden) Dados.enviar(true); else ler(); });
addEventListener('online', () => ler());
iniciar();
