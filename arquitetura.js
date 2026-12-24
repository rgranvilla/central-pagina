'use strict';
/* Área Arquitetura: o que o Fauré gravou em arquitetura/PROJETO/ID, desenhado na página.
   Só leitura, com uma escrita: a decisão de uma proposta, pelo mesmo caminho da Mesa (responder).
   Tudo que vem do servidor entra por textContent; os desenhos são SVG montado com createElementNS, cores só por classe CSS.
   Depende de app.js apenas pelo que `conectar` recebe e por `el`/`btn`, que ele declara (usados só depois de a página abrir). */
const Arq = (() => {
  const NS = 'http://www.w3.org/2000/svg', FORMATO = 1, LIM = { nos: 80, ligs: 160, blocos: 40 };
  const CW = 184, CWMAX = 248, PISO = 0.8, FOLGA = 0.96, ROW = 80, M = 24, GAP0 = 72;   // caixa de 184 px (cresce até 248 para o nome caber sem reticências); escala mínima 0,8 (rótulo de 11 px nunca abaixo de 8,8 px na tela; com a folga de 4%, 8,4 px); linhas de 80 px; margem 24 px; vão mínimo entre colunas 72 px
  const S = { repo: null, aba: 'hoje', prop: null, mapa: null, vista: 'hoje' };   // o que a pessoa escolheu na área (não vai para o endereço, menos a proposta)
  const abertos = new Set();                                  // "Ler como texto" abertos: sobrevivem ao redesenho
  let C = null, sig = null, marcaN = 0, raiz = null;                       // C: o que a página entrega (conectar)

  /* ---------- pequenos ajudantes: nada do servidor entra sem passar por aqui ---------- */
  const txt = (x, n = 2000) => typeof x === 'string' ? x.slice(0, n) : typeof x === 'number' && isFinite(x) ? String(x) : '';
  const lista = (x, n = 20) => Array.isArray(x) ? x.slice(0, n) : [];
  const obj = x => x && typeof x === 'object' && !Array.isArray(x) ? x : {};
  const sv = (t, a, c, x) => { const n = document.createElementNS(NS, t); for (const k in a) n.setAttribute(k, a[k]); if (c) n.setAttribute('class', c); if (x != null) n.textContent = x; return n; };
  const dataBr = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };
  const ROTULO_REPO = { pagina: 'Página' };   // nome com acento; o resto é o nome com a inicial maiúscula
  const ORDEM_REPOS = ['station', 'core', 'cliente', 'servidor', 'pagina'];   // authflow: station, core; central: cliente, servidor, pagina; o resto, em ordem alfabética depois
  const nomeRepo = r => r ? ROTULO_REPO[r] || r[0].toUpperCase() + r.slice(1) : '';
  const ramo = r => !r || r === 'main' || r === 'master' ? 'ramo principal' : 'ramo ' + r;
  const mono = (t, c = '') => el('span', 'aq-mono ' + c, t);
  const plural = (v, um, varios) => { const n = Number(v); return Number.isFinite(n) && String(v).trim() !== '' ? `${txt(n.toLocaleString('pt-BR'), 20)} ${n === 1 ? um : varios}` : txt(v, 200); };   // número vira "1 função" / "4 funções"; texto livre ("4 rotas e 6 funções de apoio saem no piloto", "arquivo novo") entra como veio, sem unidade colada no fim
  const SING = { funções: 'função', linhas: 'linha', arquivos: 'arquivo', rotas: 'rota', pacotes: 'pacote', testes: 'teste', modelos: 'modelo', importações: 'importação', ligações: 'ligação', caixas: 'caixa', módulos: 'módulo', classes: 'classe', telas: 'tela', passos: 'passo', itens: 'item' };
  const singular = t => t.replace(/\b(1|um|uma) (funções|linhas|arquivos|rotas|pacotes|testes|modelos|importações|ligações|caixas|módulos|classes|telas|passos|itens)\b/gi, (_, n, w) => `${n} ${SING[w.toLowerCase()]}`);   // "1 funções" e "uma funções" nos textos que vêm prontos do documento
  const num = n => typeof n === 'number' ? n.toLocaleString('pt-BR') : txt(n, 40);

  /* ---------- medir texto (para cortar com "…" sem estourar a caixa) ---------- */
  let cv = null, fam = null;
  const medir = (t, f) => { cv ??= document.createElement('canvas').getContext('2d'); fam ??= getComputedStyle(document.body).fontFamily || 'sans-serif'; cv.font = f.replace('$', fam); return cv.measureText(t).width; };
  const FT = '600 13px $', FS = '400 11.5px $', FL = '400 11px $';
  function cortar(t, max, f) {
    if (medir(t, f) <= max) return t;
    let a = 0, b = t.length; while (a < b) { const m = (a + b + 1) >> 1; if (medir(t.slice(0, m).trimEnd() + '…', f) <= max) a = m; else b = m - 1; }
    return t.slice(0, a).trimEnd() + '…';
  }
  const ROTMAX = 150, larguraRotulo = t => Math.ceil(medir(cortar(t, ROTMAX, FL), FL)) + 12;

  /* ---------- o diagrama: normalizar, calcular o leiaute, desenhar ---------- */
  function norm(d) {
    d = obj(d); const r = { forma: d.forma, nos: [], ligs: [], grupos: [], ign: 0 };
    if (d.forma !== 'caixas') return r;
    const ids = new Set();
    for (const g of lista(d.grupos, 20)) { const id = txt(g?.id, 40); if (id && !r.grupos.some(x => x.id === id)) r.grupos.push({ id, nome: txt(g.nome, 40) || id }); }
    for (const n of lista(d.nos, LIM.nos)) {
      const id = txt(n?.id, 40); if (!id || ids.has(id)) { r.ign++; continue; } ids.add(id);
      const i = (x, a, b) => Number.isInteger(x) && x >= a && x < b ? x : null;
      r.nos.push({ id, titulo: singular(txt(n.titulo, 80)) || id, sub: singular(txt(n.sub, 120)), grupo: r.grupos.some(g => g.id === n.grupo) ? n.grupo : '', achado: i(n.achado, 1, 1000) || 0, nivel: n.nivel === 'critico' || n.nivel === 'atencao' ? n.nivel : '', marca: n.marca === 'muda' ? 'muda' : '', col: i(n.col, 0, 12), lin: i(n.lin, 0, 40) });
    }
    const vistos = new Set();
    for (const l of lista(d.ligacoes, LIM.ligs)) {
      const de = txt(l?.de, 40), para = txt(l?.para, 40), k = de + '\u0000' + para;
      if (!ids.has(de) || !ids.has(para) || vistos.has(k)) { r.ign++; continue; }
      vistos.add(k); r.ligs.push({ de, para, k, rotulo: txt(l.rotulo, 60), marca: l.marca === 'problema' || l.marca === 'nova' ? l.marca : '' });
    }
    return r;
  }
  const altura = n => n.sub ? 56 : 44;

  /* Leiaute único: calculado sobre a união dos diagramas dados (um só, ou hoje + proposto), para que o mesmo nó fique no mesmo lugar nas duas vistas.
     1) colunas: ligações que voltam numa busca em profundidade ficam de fora; a coluna é o caminho mais longo desde um nó sem entrada.
     2) faixas: cada grupo ocupa uma faixa horizontal inteira só dele, ou divide a faixa com grupos de colunas diferentes; assim a moldura de um grupo nunca cobre nó de outro.
     3) linha: a ordem da lista dentro da coluna e da faixa. */
  function leiaute(normas) {
    const nos = new Map(), ligs = new Map();
    for (const n of normas) { n.nos.forEach(x => { if (!nos.has(x.id)) nos.set(x.id, x); }); n.ligs.forEach(x => { if (!ligs.has(x.k)) ligs.set(x.k, x); }); }
    const ids = [...nos.keys()], E = [...ligs.values()];
    if (!ids.length) return { nos, E, pos: new Map(), ncol: 0, gap: [], W: 2 * M, H: 2 * M, volta: new Set(), cw: CW };
    const cw = Math.min(CWMAX, Math.max(CW, ...ids.map(i => { const n = nos.get(i); return Math.max(Math.ceil(medir(n.titulo, FT)) + 24 + (n.achado ? 26 : 0), n.sub ? Math.ceil(medir(n.sub, FS)) + 24 : 0); })));
    const saem = new Map(ids.map(i => [i, []])), temEntrada = new Set(E.map(l => l.para));
    E.forEach((l, i) => saem.get(l.de).push(i));
    const estado = new Map(), volta = new Set();
    const dfs = u => { estado.set(u, 1); for (const i of saem.get(u)) { const v = E[i].para; if (estado.get(v) === 1) volta.add(i); else if (!estado.get(v)) dfs(v); } estado.set(u, 2); };
    ids.filter(i => !temEntrada.has(i)).concat(ids).forEach(i => { if (!estado.get(i)) dfs(i); });
    const entram = new Map(ids.map(i => [i, []])); E.forEach((l, i) => { if (!volta.has(i)) entram.get(l.para).push(l.de); });
    const col = new Map(), calc = u => {
      if (col.has(u)) return col.get(u);
      const n = nos.get(u); if (n.col !== null) { col.set(u, n.col); return n.col; }
      col.set(u, 0); let c = 0; for (const v of entram.get(u)) c = Math.max(c, calc(v) + 1); c = Math.min(c, 11); col.set(u, c); return c;
    };
    ids.forEach(calc);
    const gDe = id => nos.get(id).grupo, gs = [...new Set(ids.map(gDe).filter(Boolean))];
    const faixas = [], faixaDe = new Map();
    gs.map(g => { const cs = ids.filter(i => gDe(i) === g).map(i => col.get(i)); return { g, r: [Math.min(...cs), Math.max(...cs)] }; })
      .sort((a, b) => a.r[0] - b.r[0] || gs.indexOf(a.g) - gs.indexOf(b.g))
      .forEach(({ g, r }) => { let f = faixas.find(f => f.rs.every(q => r[1] < q[0] || r[0] > q[1])); if (!f) faixas.push(f = { rs: [], gs: [] }); f.rs.push(r); f.gs.push(g); faixaDe.set(g, faixas.indexOf(f)); });
    if (ids.some(i => !gDe(i))) { faixas.push({ rs: [], gs: [''] }); faixaDe.set('', faixas.length - 1); }
    const celulas = new Map(), pos = new Map(), linhas = faixas.map(() => 1);
    ids.forEach((id, idx) => { const f = faixaDe.get(gDe(id)), k = f + ':' + col.get(id); if (!celulas.has(k)) celulas.set(k, []); celulas.get(k).push({ id, o: nos.get(id).lin !== null ? nos.get(id).lin : 1000 + idx }); });
    for (const [k, l] of celulas) { const [f, c] = k.split(':').map(Number); l.sort((a, b) => a.o - b.o).forEach((x, r) => { pos.set(x.id, { f, c, r }); linhas[f] = Math.max(linhas[f], r + 1); }); }
    const ncol = Math.max(...[...pos.values()].map(p => p.c)) + 1, gap = Array(ncol).fill(GAP0);
    E.forEach(l => { if (l.de === l.para) { const c = pos.get(l.de).c; gap[c] = Math.max(gap[c], 20 + (l.rotulo ? larguraRotulo(l.rotulo) : 0) + 30); return; }   // laço: a curva sai pela direita da caixa e o rótulo mora ao lado dela
      if (l.rotulo) { const ca = pos.get(l.de).c, cb = pos.get(l.para).c, g = Math.abs(ca - cb) > 1 ? Math.max(ca, cb) - 1 : Math.min(ca, cb); gap[g] = Math.max(gap[g], larguraRotulo(l.rotulo) + 32); } });   // ligação que cruza colunas: o rótulo mora no vão logo antes do destino
    const cruzam = Array(ncol).fill(0); E.forEach(l => { if (l.de === l.para) return; const ca = pos.get(l.de).c, cb = pos.get(l.para).c; for (let g = Math.min(ca, cb); g < Math.max(ca, cb); g++) cruzam[g]++; });
    for (let g = 0; g < ncol - 1; g++) if (gap[g] > GAP0 && cruzam[g] >= 6) gap[g] = Math.max(gap[g], gap[g] - 32 + 5 * cruzam[g] + 8);   // corredor com rótulo e 6 ou mais setas: cabe o rótulo mais uma raia de 5 px para cada seta que passa por ele
    const xs = []; let x = M; for (let c = 0; c < ncol; c++) { xs.push(x); x += cw + gap[c]; }
    const y0 = []; let y = M + (faixas[0].gs.some(Boolean) ? 32 : 0);
    faixas.forEach((f, i) => { if (i) y += 32 + (f.gs.some(Boolean) ? 32 : 0); y0.push(y); y += (linhas[i] - 1) * ROW + 56; });
    pos.forEach(p => { p.x = xs[p.c]; p.y = y0[p.f] + p.r * ROW; });
    return { nos, E, pos, ncol, gap, volta, cw, W: xs[ncol - 1] + cw + (E.some(l => l.de === l.para && pos.get(l.de).c === ncol - 1) ? gap[ncol - 1] : M), H: y + 12 + M, xs };
  }

  /* ---------- rotas: traçado ortogonal pelos corredores entre colunas e linhas ----------
     Cada ligação sai pela direita da caixa de origem (ou desce reta, entre vizinhas) e entra pela esquerda da de destino. O caminho é
     buscado numa grade de 4 px (A*): caixas e rótulos já postos são obstáculos; curvas custam; correr junto de outra seta custa,
     para as paralelas se separarem. O rótulo é posto sobre um trecho reto do próprio traçado, onde nada mais passa. */
  const STUB = 14, TURN = 5;
  const caminhoD = pts => {
    let d = `M${pts[0][0]} ${pts[0][1]}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i - 1], b = pts[i], c = pts[i + 1], l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]), r = Math.min(6, l1 / 2, l2 / 2);
      d += `L${+(b[0] - (b[0] - a[0]) / l1 * r).toFixed(1)} ${+(b[1] - (b[1] - a[1]) / l1 * r).toFixed(1)}Q${b[0]} ${b[1]} ${+(b[0] + (c[0] - b[0]) / l2 * r).toFixed(1)} ${+(b[1] + (c[1] - b[1]) / l2 * r).toFixed(1)}`;
    }
    const z = pts[pts.length - 1]; return d + `L${z[0]} ${z[1]}`;
  };
  const limpa = pts => { const o = []; pts.forEach(p => { if (o.length && o.at(-1)[0] === p[0] && o.at(-1)[1] === p[1]) return; o.push(p); while (o.length >= 3) { const a = o.at(-3), b = o.at(-2), c = o.at(-1); if ((a[0] === b[0] && b[0] === c[0]) || (a[1] === b[1] && b[1] === c[1])) o.splice(-2, 1); else break; } }); return o; };
  const cortaRet = (s, q) => s.x1 === s.x2 ? s.x1 >= q.x && s.x1 <= q.x + q.w && Math.max(s.y1, s.y2) >= q.y && Math.min(s.y1, s.y2) <= q.y + q.h : s.y1 >= q.y && s.y1 <= q.y + q.h && Math.max(s.x1, s.x2) >= q.x && Math.min(s.x1, s.x2) <= q.x + q.w;
  function rotear(n, L, caixas, fixos) {
    const W = Math.ceil(L.W), H = Math.ceil(L.H), P = (W / 4) * (H / 4) > 300000 ? 8 : 4, gw = Math.ceil(W / P) + 2, gh = Math.ceil(H / P) + 2, N = gw * gh;
    const b6 = new Uint8Array(N), b2 = new Uint8Array(N), bR = new Uint8Array(N), oH = new Uint8Array(N), oV = new Uint8Array(N), dH = new Float32Array(N), dV = new Float32Array(N);
    const bloquear = (A, r, f) => { for (let cy = Math.max(0, Math.ceil((r.y - f) / P)); cy <= Math.min(gh - 1, Math.floor((r.y + r.h + f) / P)); cy++) { const y = cy * P; if (!(y > r.y - f && y < r.y + r.h + f)) continue; for (let cx = Math.max(0, Math.ceil((r.x - f) / P)); cx <= Math.min(gw - 1, Math.floor((r.x + r.w + f) / P)); cx++) { const x = cx * P; if (x > r.x - f && x < r.x + r.w + f) A[cy * gw + cx] = 1; } } };
    caixas.forEach(c => { bloquear(b6, c, 6); bloquear(b2, c, 2); }); fixos.forEach(c => bloquear(bR, c, 3));
    const segs = [], colocados = [], rotulos = [], rotas = new Map(), pontas = [], nosR = [...caixas.values()]; let sem = 0, semRot = 0;
    /* densidade: marca a trilha usada e, mais fraco, as vizinhas, para as paralelas não virarem feixe */
    const marca = (pts, sg = 1) => {
      for (let i = 1; i < pts.length; i++) {
        const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
        if (ay === by) { const cy = Math.round(ay / P); for (let cx = Math.ceil(Math.min(ax, bx) / P); cx <= Math.floor(Math.max(ax, bx) / P); cx++) { const c = cy * gw + cx; oH[c] += sg; dH[c] += sg; for (const [o, v] of [[1, .7], [2, .35]]) { if (cy - o >= 0) dH[c - o * gw] += sg * v; if (cy + o < gh) dH[c + o * gw] += sg * v; } } }
        else { const cx = Math.round(ax / P); for (let cy = Math.ceil(Math.min(ay, by) / P); cy <= Math.floor(Math.max(ay, by) / P); cy++) { const c = cy * gw + cx; oV[c] += sg; dV[c] += sg; for (const [o, v] of [[1, .7], [2, .35]]) { if (cx - o >= 0) dV[c - o] += sg * v; if (cx + o < gw) dV[c + o] += sg * v; } } }
      }
    };
    /* os dois lados de cada ligação */
    const ES = n.ligs.map((l, i) => {
      const a = L.pos.get(l.de), b = L.pos.get(l.para), e = { i, l };
      if (l.de === l.para) return { ...e, t: 'laco' };
      if (a.c !== b.c) { const rev = a.c > b.c; return { ...e, t: 'col', rev, o: rev ? l.para : l.de, d: rev ? l.de : l.para, lo: 'R', ld: 'L' }; }
      const rev = a.y > b.y, o = rev ? l.para : l.de, d = rev ? l.de : l.para, po = L.pos.get(o), pd = L.pos.get(d);
      return po.f === pd.f && pd.y - po.y <= ROW + 1 ? { ...e, t: 'viz', rev, o, d } : { ...e, t: 'mesma', rev, o, d, lo: 'R', ld: 'R' };
    });
    const temLaco = new Set(ES.filter(e => e.t === 'laco').map(e => e.l.de)), reg = new Map();
    const add = (id, lado, ed, fim, outro) => { const k = id + '\u0000' + lado, c = caixas.get(outro); if (!reg.has(k)) reg.set(k, []); reg.get(k).push({ ed, fim, oy: c.y + c.h / 2, ox: c.x }); };
    ES.forEach(ed => { if (ed.t === 'col' || ed.t === 'mesma') { add(ed.o, ed.lo, ed, 'o', ed.d); add(ed.d, ed.ld, ed, 'd', ed.o); } });
    reg.forEach((arr, k) => {   // portas espalhadas pelo lado da caixa, na ordem do outro extremo, para as setas não se cruzarem logo na saída
      const [id, lado] = k.split('\u0000'), c = caixas.get(id); let lo = Math.ceil((c.y + 8) / P) * P; const hi0 = Math.floor((c.y + c.h - 8) / P) * P;
      if (lado === 'R' && temLaco.has(id)) lo = Math.min(Math.max(lo, Math.ceil((c.y + 26) / P) * P), hi0);
      const hi = Math.max(hi0, lo), S = (hi - lo) / P + 1; arr.sort((p, q) => p.oy - q.oy || p.ox - q.ox);
      arr.forEach((q, j) => { q.ed[q.fim === 'o' ? 'yo' : 'yd'] = lo + (arr.length === 1 ? Math.round((S - 1) / 2) : Math.round(j * (S - 1) / (arr.length - 1))) * P; });
    });
    const ponta = (x0, x1, y) => pontas.push({ x: Math.min(x0, x1) - 3, y: y - 8, w: Math.abs(x1 - x0) + 6, h: 16 });
    ES.forEach(ed => {
      if (ed.t !== 'col' && ed.t !== 'mesma') return;
      [['o', ed.o, ed.lo, ed.yo], ['d', ed.d, ed.ld, ed.yd]].forEach(([f, id, lado, y]) => {
        const c = caixas.get(id), px = lado === 'R' ? c.x + c.w : c.x, sx = lado === 'R' ? Math.ceil((px + STUB) / P) * P : Math.floor((px - STUB) / P) * P;
        ed['p' + f] = [px, y]; ed['s' + f] = [sx, y]; ponta(px, sx, y); marca([[px, y], [sx, y]]);
      });
    });
    /* A*: estados (célula, direção); sem retorno de 180°; curva e proximidade de outra seta custam; atravessar perpendicular custa pouco */
    const gC = new Float32Array(N * 4), vis = new Int32Array(N * 4), pai = new Int32Array(N * 4); let carimbo = 0;
    const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
    function achar(sx, sy, sd, gx, gy, proib, bl, banida) {
      carimbo++; const hf = [], hs = [];
      const push = (f, s) => { let i = hf.length; hf.push(f); hs.push(s); while (i > 0) { const p = (i - 1) >> 1; if (hf[p] <= f) break; hf[i] = hf[p]; hs[i] = hs[p]; i = p; } hf[i] = f; hs[i] = s; };
      const pop = () => { const f0 = hf[0], s0 = hs[0], f = hf.pop(), s = hs.pop(); if (hf.length) { let i = 0; const m = hf.length; for (;;) { let c = 2 * i + 1; if (c >= m) break; if (c + 1 < m && hf[c + 1] < hf[c]) c++; if (hf[c] >= f) break; hf[i] = hf[c]; hs[i] = hs[c]; i = c; } hf[i] = f; hs[i] = s; } return [f0, s0]; };
      const s0 = (sy * gw + sx) * 4 + sd; gC[s0] = 0; vis[s0] = carimbo; pai[s0] = -1; push(Math.abs(gx - sx) + Math.abs(gy - sy), s0);
      let n = 0;
      while (hf.length && n++ < 400000) {
        const [f, s] = pop(), cel = s >> 2, d = s & 3, cy = (cel / gw) | 0, cx = cel - cy * gw, g = gC[s];
        if (f > g + Math.abs(gx - cx) + Math.abs(gy - cy) + 1e-3) continue;
        if (cx === gx && cy === gy && d !== proib) { const o = []; let q = s; while (q !== -1) { const c = q >> 2; o.push([(c % gw) * P, ((c / gw) | 0) * P]); q = pai[q]; } return o.reverse(); }
        for (let nd = 0; nd < 4; nd++) {
          if (nd === ((d + 2) & 3)) continue; const nx = cx + DX[nd], ny = cy + DY[nd]; if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
          const c2 = ny * gw + nx; if (bl(c2) && !(nx === gx && ny === gy)) continue;
          const pen = nd & 1 ? 10 * dV[c2] + 2.5 * oH[c2] : 10 * dH[c2] + 2.5 * oV[c2], ng = g + 1 + (nd !== d ? TURN : 0) + pen + (banida.has(c2) ? 8 : 0), ns = c2 * 4 + nd;
          if (vis[ns] !== carimbo || ng < gC[ns]) { vis[ns] = carimbo; gC[ns] = ng; pai[ns] = s; push(ng + Math.abs(gx - nx) + Math.abs(gy - ny), ns); }
        }
      }
      return null;
    }
    const NIV = [c => b6[c] | bR[c], c => b2[c] | bR[c], c => b2[c]];
    /* rótulos: candidatos ao longo de um trecho reto; vale o primeiro sem caixa, rótulo, ponta de seta nem outra seta por baixo */
    const toca = (a, b, m) => a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m;
    let apertado = false;   // no arremate, se não há lugar com folga, vale um lugar limpo e justo
    const teste = (c, i, host) => {   // -1: não cabe; senão, quantas setas alheias passam por baixo
      if (c.x < 2 || c.y < 2 || c.x + c.w > W - 2 || c.y + c.h > H - 2) return -1;
      if (nosR.some(q => toca(c, q, 3)) || fixos.some(q => toca(c, q, 3)) || pontas.some(q => toca(c, q, 2)) || colocados.some(q => toca(c, q, apertado ? 3 : 10))) return -1;
      const q = apertado ? { x: c.x - 1, y: c.y - 1, w: c.w + 2, h: c.h + 2 } : { x: c.x - 5, y: c.y - 4, w: c.w + 10, h: c.h + 8 }; let k = 0;   // folga de 5 px dos lados e 4 em cima e embaixo: rótulo curto ("1º") não fica colado nas setas vizinhas
      for (const s of segs) if (cortaRet(s, q)) { if (s.k === i && s.j !== host) return -1; if (s.k !== i) k++; }
      return k;
    };
    function escolha(ed, cands, w) {   // k: 0 limpo; >0 setas alheias por baixo; -1 não coube em lugar nenhum (posto à força)
      const hh = 17; let melhor = null, nm = 1e9;
      for (const c of cands) { const r = { x: c.x, y: c.y, w, h: hh }, k = teste(r, ed.i, c.host); if (k === 0) return { r, k }; if (k > 0 && k < nm) { nm = k; melhor = r; } }
      if (melhor) return { r: melhor, k: nm };
      const c = cands[0]; return { r: c ? { x: c.x, y: c.y, w, h: hh } : { x: 4, y: 4, w, h: hh }, k: -1 };
    }
    function poe(ed, r) { if (!ed.l.rotulo) return; const l = ed.l; colocados.push(r); bloquear(bR, r, 2); rotulos.push({ l, i: ed.i, r, t: cortar(l.rotulo, ROTMAX, FL) }); }
    function rotulo(ed, pts, cands, w) { if (!ed.l.rotulo) return; const e = escolha(ed, cands, w); if (e.k !== 0) semRot++; poe(ed, e.r); }
    const anda = (pts, w) => {   // candidatos: sobre o trecho reto (os mais perto do meio do traçado primeiro) e, depois, ao lado dele
      let tot = 0; const ss = []; for (let i = 1; i < pts.length; i++) { const len = Math.abs(pts[i][0] - pts[i - 1][0]) + Math.abs(pts[i][1] - pts[i - 1][1]); ss.push({ a: pts[i - 1], b: pts[i], len, ini: tot, j: i - 1 }); tot += len; }
      const o = [], hh = 17;
      ss.forEach(s => {
        const hor = s.a[1] === s.b[1], sg = hor ? Math.sign(s.b[0] - s.a[0]) : Math.sign(s.b[1] - s.a[1]), lo = (hor ? w / 2 : hh / 2) + 9;
        if (s.len >= 2 * lo) for (let t = lo; t <= s.len - lo + 1e-6; t += 4) { const cx = hor ? s.a[0] + sg * t : s.a[0], cy = hor ? s.a[1] : s.a[1] + sg * t; o.push({ x: cx - w / 2, y: cy - hh / 2, host: s.j, sc: Math.abs(s.ini + t - tot / 2) }); }
        if (s.len >= 24) for (let t = 10; t <= s.len - 10 + 1e-6; t += 4) {   // ao lado: à direita/esquerda de um trecho vertical, acima/abaixo de um horizontal
          const px = hor ? s.a[0] + sg * t : s.a[0], py = hor ? s.a[1] : s.a[1] + sg * t, sc = 400 + Math.abs(s.ini + t - tot / 2);
          if (hor) { o.push({ x: px - w / 2, y: py - 5 - hh, host: s.j, sc }, { x: px - w / 2, y: py + 5, host: s.j, sc }); } else { o.push({ x: px + 6, y: py - hh / 2, host: s.j, sc }, { x: px - 6 - w, y: py - hh / 2, host: s.j, sc }); }
        }
      });
      return o.sort((a, b) => a.sc - b.sc);
    };
    const registra = (ed, pts) => { pts = limpa(pts); pts.forEach((p, j) => { if (!j) return; const a = pts[j - 1]; segs.push({ k: ed.i, j: j - 1, x1: a[0], y1: a[1], x2: p[0], y2: p[1] }); }); marca(pts); rotas.set(ed.i, { d: caminhoD(pts), rev: !!ed.rev, pts }); return pts; };
    const desfaz = (ed, pts) => { for (let i = segs.length - 1; i >= 0; i--) if (segs[i].k === ed.i) segs.splice(i, 1); marca(pts, -1); rotas.delete(ed.i); };
    const larg = ed => ed.l.rotulo ? Math.ceil(medir(cortar(ed.l.rotulo, ROTMAX, FL), FL)) + 12 : 0;
    /* 1) laços; 2) vizinhas na vertical; 3) o resto, das curtas às longas */
    const viz = {};
    ES.filter(e => e.t === 'laco').forEach(ed => {
      const c = caixas.get(ed.l.de), xr = c.x + c.w, w = larg(ed);
      const pts = registra(ed, [[xr - 28, c.y], [xr - 28, c.y - 12], [xr + 14, c.y - 12], [xr + 14, c.y + 14], [xr, c.y + 14]]); ponta(xr, xr + 14, c.y + 14); bloquear(bR, { x: xr - 28, y: c.y - 12, w: 42, h: 26 }, 3);
      rotulo(ed, pts, [[22, -9], [22, 11], [22, -29], [22, 31]].map(([dx, dy]) => ({ x: xr + dx, y: c.y + dy, host: -1 })), w);
    });
    ES.filter(e => e.t === 'viz').forEach(ed => {
      const co = caixas.get(ed.o), cd = caixas.get(ed.d), k = ed.o + '\u0000' + ed.d, j = viz[k] = (viz[k] ?? -1) + 1, tot = ES.filter(e => e.t === 'viz' && e.o === ed.o && e.d === ed.d).length, x = Math.round(co.x + L.cw / 2 + (j - (tot - 1) / 2) * 14), w = larg(ed);
      const pts = registra(ed, [[x, co.y + co.h], [x, cd.y]]); ponta(x, x, co.y + co.h + 4); ponta(x, x, cd.y - 4);
      const my = (co.y + co.h + cd.y) / 2 - 8.5, c = []; for (let m = 0; m < 3; m++) { c.push({ x: x + 8 + m * (w + 6), y: my, host: -1 }); c.push({ x: x - 8 - w - m * (w + 6), y: my, host: -1 }); }
      rotulo(ed, pts, c, w);
    });
    ES.filter(e => e.t === 'col' || e.t === 'mesma').sort((a, b) => (Math.abs(a.so[0] - a.sd[0]) + Math.abs(a.so[1] - a.sd[1])) - (Math.abs(b.so[0] - b.sd[0]) + Math.abs(b.so[1] - b.sd[1]))).forEach(ed => {
      const sd = ed.lo === 'R' ? 0 : 2, proib = ed.ld === 'L' ? 2 : 0, g = ed.sd, s = ed.so, w = larg(ed), banida = new Set(); let melhor = null;
      for (let at = 0; at < 5; at++) {   // a rota que não deixa o rótulo num trecho limpo é refeita, fugindo da trilha anterior
        let ch = null; for (const bl of NIV) { ch = achar(s[0] / P, s[1] / P, sd, g[0] / P, g[1] / P, proib, bl, banida); if (ch) break; }
        const falhou = !ch; if (!ch) { const mx = Math.round((s[0] + g[0]) / 2 / P) * P; ch = [s, [mx, s[1]], [mx, g[1]], g]; }
        const pts = registra(ed, [ed.po, ...ch, ed.pd]), e = ed.l.rotulo ? escolha(ed, anda(pts, w), w) : { k: 0 }, nota = (falhou ? 1e6 : 0) + (e.k < 0 ? 1e4 : e.k);
        if (!melhor || nota < melhor.nota) melhor = { pts, e, nota, falhou };
        if (nota === 0 || at === 4) break;
        desfaz(ed, pts); pts.forEach(([x, y], j) => { if (j) { const [ax, ay] = pts[j - 1]; for (let q = 0; q <= 1; q += P / (Math.abs(x - ax) + Math.abs(y - ay) || 1)) banida.add(Math.round((ay + (y - ay) * q) / P) * gw + Math.round((ax + (x - ax) * q) / P)); } });
      }
      if (rotas.has(ed.i) && segs.some(q => q.k === ed.i)) desfaz(ed, limpa(rotas.get(ed.i).pts));   // fica a melhor das tentativas
      const pts = registra(ed, melhor.pts), e = ed.l.rotulo ? escolha(ed, anda(pts, w), w) : { k: 0 }; if (melhor.falhou) sem++; if (e.k !== 0) semRot++; poe(ed, e.r);
    });
    /* arremate: uma seta traçada depois pode ter passado por baixo de um rótulo já posto; esse rótulo muda de lugar, sobre o próprio traçado, onde agora nada passa */
    const sob = r0 => segs.some(q => q.k !== r0.i && cortaRet(q, { x: r0.r.x - 1, y: r0.r.y - 1, w: r0.r.w + 2, h: r0.r.h + 2 }));
    rotulos.forEach(r0 => {
      if (!sob(r0)) return; const rt = rotas.get(r0.i); if (!rt) return;
      const at = colocados.indexOf(r0.r); if (at >= 0) colocados.splice(at, 1);
      let e = escolha(ES[r0.i], anda(rt.pts, r0.r.w), r0.r.w); if (e.k !== 0) { apertado = true; e = escolha(ES[r0.i], anda(rt.pts, r0.r.w), r0.r.w); apertado = false; } if (e.k === 0) r0.r = e.r; colocados.push(r0.r);
    });
    semRot = rotulos.filter(sob).length;
    return { rotas, rotulos, sem, semRot };
  }
  /* ajusta o desenho à largura da moldura: reduz a escala até o piso legível; abaixo dele, a moldura rola para os lados e diz isso (a página nunca rola) */
  function ajustar(moldura, svg) {
    const nw = Number(svg.dataset.w), nh = Number(svg.dataset.h), dica = el('p', 'aq-rolar muted small', '\u2194 Role para os lados para ver o resto do desenho.'); dica.hidden = true;
    const f = () => { const disp = moldura.clientWidth; if (!disp) return; const k0 = disp / nw, k = Math.min(1, k0 < PISO && k0 >= PISO * FOLGA ? k0 : Math.max(PISO, k0)); /* falta até 4% para caber no piso: encolhe um pouco mais em vez de criar rolagem por poucos px */ svg.setAttribute('width', String(Math.round(nw * k))); svg.setAttribute('height', String(Math.round(nh * k))); if (svg._cab) { svg._cab.setAttribute('width', String(Math.round(nw * k))); svg._cab.setAttribute('height', String(Math.round(Number(svg._cab.dataset.h) * k))); } const rola = Math.round(nw * k) > disp + 1; moldura.classList.toggle('rola', rola); dica.hidden = !rola; };
    if (typeof ResizeObserver === 'function') new ResizeObserver(f).observe(moldura); requestAnimationFrame(f);
    return dica;
  }
  const bate = (a, b, m) => a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m;
  /* o desenho de um diagrama sobre o leiaute `L`. opts: marcaNo(id), marcaLig(l), rotulo (texto para quem lê a tela) */
  function desenhar(n, L, opts = {}) {
    const id = ++marcaN, nos = new Map(n.nos.map(x => [x.id, x])), h = i => altura(nos.get(i)), marcaNo = opts.marcaNo || (x => x.marca), marcaLig = opts.marcaLig || (l => l.marca);
    const caixas = new Map(n.nos.map(x => [x.id, { x: L.pos.get(x.id).x, y: L.pos.get(x.id).y, w: L.cw, h: altura(x) }]));
    /* molduras dos grupos: o retângulo dos nós que a vista mostra; o nome do grupo conta como obstáculo para os rótulos */
    const molduras = [], fixos = [];
    n.grupos.forEach(gr => {
      const mem = n.nos.filter(x => x.grupo === gr.id); if (!mem.length) return;
      const x1 = Math.min(...mem.map(x => caixas.get(x.id).x)) - 12, y1 = Math.min(...mem.map(x => caixas.get(x.id).y)) - 32, x2 = Math.max(...mem.map(x => caixas.get(x.id).x + L.cw)) + 12, y2 = Math.max(...mem.map(x => caixas.get(x.id).y + caixas.get(x.id).h)) + 12;
      const nome = cortar(gr.nome, x2 - x1 - 24, FL); molduras.push({ id: gr.id, x1, y1, x2, y2, nome }); fixos.push({ x: x1 + 12, y: y1 + 2, w: Math.ceil(medir(nome, FL)) + 2, h: 17 });
    });
    /* rotas ortogonais pelos corredores, sem cruzar caixa alheia nem rótulo; cada rótulo mora no próprio traçado */
    const R = rotear(n, L, caixas, fixos), rotulos = R.rotulos; let W = L.W; rotulos.forEach(({ r }) => { W = Math.max(W, r.x + r.w + M); });
    const svg = sv('svg', { width: W, height: L.H, viewBox: `0 0 ${W} ${L.H}`, role: 'img', 'aria-label': opts.rotulo || 'Diagrama', 'data-w': W, 'data-h': L.H, 'data-sem': R.sem, 'data-semrot': R.semRot }, 'aq-svg');
    const defs = sv('defs'); [['n', 'aq-sm'], ['p', 'aq-sm p'], ['a', 'aq-sm a'], ['s', 'aq-sm s']].forEach(([k, c]) => {
      const m = sv('marker', { id: `aqm${id}${k}`, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }); m.append(sv('path', { d: 'M0 0L10 5L0 10z' }, c)); defs.append(m);
    }); svg.append(defs);
    molduras.forEach(m => { const gg = sv('g', { 'data-g': m.id }, 'aq-gr'); gg.append(sv('rect', { x: m.x1, y: m.y1, width: m.x2 - m.x1, height: m.y2 - m.y1, rx: 12 }, 'aq-grb'), sv('text', { x: m.x1 + 12, y: m.y1 + 15 }, 'aq-grt', m.nome)); svg.append(gg); });
    n.ligs.forEach((l, i) => {
      const gm = R.rotas.get(i), m = marcaLig(l), k = m === 'problema' ? 'p' : m === 'nova' || m === 'novo' ? 'a' : m === 'sai' ? 's' : 'n';
      const p = sv('path', { d: gm.d, 'data-i': i, 'data-de': l.de, 'data-para': l.para, [gm.rev ? 'marker-start' : 'marker-end']: `url(#aqm${id}${k})` }, 'aq-e ' + (k === 'n' ? '' : k) + (gm.rev ? ' rev' : '') + (l.de === l.para ? ' laco' : ''));
      const ti = sv('title', {}, '', `${nos.get(l.de).titulo} → ${nos.get(l.para).titulo}${l.rotulo ? ': ' + l.rotulo : ''}`); p.append(ti); svg.append(p);
    });
    for (const x of n.nos) {
      const c = caixas.get(x.id), m = marcaNo(x), gg = sv('g', { 'data-id': x.id, 'data-g': x.grupo }, 'aq-n' + (x.nivel ? ' ' + x.nivel : '') + (m ? ' ' + m : '')), disp = L.cw - 24 - (x.achado ? 26 : 0), CW = L.cw;
      const tt = sv('title', {}, '', [x.titulo, x.sub, x.nivel && (x.nivel === 'critico' ? 'crítico' : 'atenção'), x.achado && 'achado ' + x.achado, m === 'novo' ? 'novo' : m === 'sai' ? 'sai' : m === 'muda' ? 'muda' : ''].filter(Boolean).join(' · '));
      gg.append(tt, sv('rect', { x: c.x, y: c.y, width: CW, height: c.h, rx: 10 }, 'aq-nb'), sv('text', { x: c.x + 12, y: c.y + (x.sub ? 21 : 27) }, 'aq-nt', cortar(x.titulo, disp, FT)));
      if (x.sub) gg.append(sv('text', { x: c.x + 12, y: c.y + 40 }, 'aq-ns', cortar(x.sub, CW - 24, FS)));
      if (x.achado) { gg.append(sv('circle', { cx: c.x + CW - 16, cy: c.y + 16, r: 10 }, 'aq-ach'), sv('text', { x: c.x + CW - 16, y: c.y + 20, 'text-anchor': 'middle' }, 'aq-acht', String(x.achado))); }
      svg.append(gg);
    }
    rotulos.forEach(({ l, i, r, t }) => { const gg = sv('g', { 'data-i': i }, 'aq-l'); gg.append(sv('rect', { x: r.x, y: r.y, width: r.w, height: r.h, rx: 4 }, 'aq-lb'), sv('text', { x: r.x + r.w / 2, y: r.y + 12.5, 'text-anchor': 'middle' }, 'aq-lt', t)); if (t !== l.rotulo) gg.prepend(sv('title', {}, '', l.rotulo)); svg.append(gg); });
    return svg;
  }

  /* o mesmo desenho, em palavras: para quem lê a tela e para conferir sem olhar */
  function comoTexto(n, opts = {}, chave) {
    const d = el('details', 'aq-tx'), s = el('summary', '', 'Ler como texto'), nos = new Map(n.nos.map(x => [x.id, x]));
    d.open = abertos.has(chave); d.ontoggle = () => { if (d.open) abertos.add(chave); else abertos.delete(chave); };
    const marcaNo = opts.marcaNo || (x => x.marca), marcaLig = opts.marcaLig || (l => l.marca), pal = { novo: 'novo', sai: 'sai', muda: 'muda', nova: 'nova', problema: 'com problema' };
    const b = el('div', 'aq-txb'); d.append(s, b);
    if (n.grupos.length) { const u = el('ul'); n.grupos.forEach(g => { const m = n.nos.filter(x => x.grupo === g.id); if (m.length) u.append(el('li', '', `Grupo ${g.nome}: ${m.map(x => x.titulo).join(', ')}`)); }); b.append(el('b', '', 'Grupos'), u); }
    const u1 = el('ul'); n.nos.forEach(x => { const m = marcaNo(x), f = [x.titulo + (x.sub ? ': ' + x.sub : ''), x.nivel === 'critico' ? 'crítico' : x.nivel === 'atencao' ? 'atenção' : '', x.achado ? 'achado ' + x.achado : '', pal[m] || ''].filter(Boolean); u1.append(el('li', '', f.join(' · '))); });
    b.append(el('b', '', `Caixas (${n.nos.length})`), u1);
    const u2 = el('ul'); n.ligs.forEach(l => { const m = marcaLig(l), f = `${nos.get(l.de).titulo} → ${nos.get(l.para).titulo}${l.rotulo ? ' (' + l.rotulo + ')' : ''}${pal[m] ? ' · ' + pal[m] : ''}`; u2.append(el('li', '', f)); });
    b.append(el('b', '', `Ligações (${n.ligs.length})`), n.ligs.length ? u2 : el('p', 'muted small', 'Nenhuma ligação.'));
    if (n.ign) b.append(el('p', 'muted small', `${n.ign} ${n.ign === 1 ? 'item incompleto não foi desenhado' : 'itens incompletos não foram desenhados'}.`));
    return d;
  }
  /* o que ficou de fora ou saiu torto do desenho nunca some calado: a página diz quantas */
  function avisoDe(n, sg) {
    const sem = Number(sg.dataset.sem) || 0, f = [];
    if (n.ign) f.push(`${n.ign} ${n.ign === 1 ? 'item incompleto ou repetido não foi desenhado' : 'itens incompletos ou repetidos não foram desenhados'}.`);
    if (sem) f.push(`${sem} ${sem === 1 ? 'ligação não achou caminho livre e atravessa uma caixa' : 'ligações não acharam caminho livre e atravessam caixas'}.`);
    if (!f.length) return null; const a = el('p', 'aq-avd muted small', f.join(' ') + ' Todas estão em "Ler como texto".'); a.setAttribute('role', 'status'); return a;
  }
  /* árvore em texto: as linhas finais "Nota: ..." (o comando que grava o mapa não aceita nota em árvore) saem do texto monoespaçado e viram cartões da seção Notas */
  function separarNotas(t) {
    const l = t.split('\n'), notas = [];
    while (l.length && (!l.at(-1).trim() || /^\s*Nota:/.test(l.at(-1)))) { const x = l.pop().trim(); if (x) notas.unshift(x.replace(/^Nota:\s*/, '')); }
    return { arvore: l.join('\n'), notas: notas.map(x => { const m = /^(.{3,80}?)\.\s+(\S.*)$/s.exec(x); return m ? { titulo: m[1], texto: m[2] } : { titulo: 'Nota', texto: x }; }) };
  }
  /* aviso de rolagem para texto monoespaçado largo (no celular a barra some): só aparece se a coluna da direita fica escondida */
  function dicaRolar(p) {
    const dica = el('p', 'aq-rolar muted small', '\u2194 Role para os lados para ler a coluna da direita.'); dica.hidden = true;
    const f = () => { dica.hidden = !(p.clientWidth && p.scrollWidth > p.clientWidth + 1); };
    if (typeof ResizeObserver === 'function') new ResizeObserver(f).observe(p); requestAnimationFrame(f); return dica;
  }
  /* diagrama de caixas, de árvore ou de sequência (a sequência tem leiaute próprio) */
  function diagrama(raw, rotulo, chave, extra = {}) {
    const d = obj(raw), cx = el('div', 'aq-dgw');
    if (d.forma === 'arvore') {
      const { arvore, notas } = separarNotas(txt(d.texto, 6000)), p = el('pre', 'aq-code', arvore); p.tabIndex = 0; p.setAttribute('aria-label', rotulo); cx.append(p, dicaRolar(p)); cx._notas = notas; return cx;
    }
    if (d.forma === 'sequencia') return sequencia(d, rotulo, cx, chave);
    if (d.forma !== 'caixas') { cx.append(el('p', 'muted small', 'Este desenho tem uma forma que a página não conhece.')); return cx; }
    const n = norm(d); if (!n.nos.length) { cx.append(el('p', 'muted small', 'O desenho está vazio.')); return cx; }
    const L = leiaute([n]), w = el('div', 'aq-dg'); w.tabIndex = 0; w.setAttribute('role', 'group'); w.setAttribute('aria-label', rotulo + ' (role para os lados se for largo)');
    const sg = desenhar(n, L, { rotulo }); w.append(sg);
    cx.append(legenda(n), w, ajustar(w, sg)); const av = avisoDe(n, sg); if (av) cx.append(av); cx.append(comoTexto(n, {}, chave)); return cx;
  }
  function legenda(n, par) {
    const t = [], tem = f => n.nos.some(f);
    if (par) t.push(['novo', 'novo'], ['sai', 'sai'], ['muda', 'muda']);
    else { if (tem(x => x.marca === 'muda')) t.push(['muda', 'muda']); }
    if (tem(x => x.nivel === 'critico')) t.push(['critico', 'crítico']); if (tem(x => x.nivel === 'atencao')) t.push(['atencao', 'atenção']);
    if (n.ligs.some(l => l.marca === 'problema')) t.push(['lp', 'ligação com problema']);
    const g = el('div', 'aq-lg'); g.setAttribute('aria-hidden', 'true'); if (!t.length) g.hidden = true;
    t.forEach(([c, x]) => { const s = el('span'); s.append(el('i', 'aq-sw ' + c), x); g.append(s); }); return g;
  }
  /* ---------- sequência: participantes no topo com linha de vida, uma mensagem por linha, na ordem em que o documento traz ----------
     O leiaute é por construção: cada mensagem tem a própria faixa de altura (rótulo em cima, seta embaixo), então nada se sobrepõe; a largura entre
     duas linhas de vida cresce até caber o rótulo de toda mensagem que passa por elas. Texto longo quebra em linhas, nunca é cortado.
     Contrato: {participantes: [nome], mensagens: [{de, para, texto, retorno}]}; `retorno` verdadeiro faz da própria mensagem um retorno (seta tracejada, de→para). */
  const FQ = '400 12px $', FQB = '600 13px $', LHQ = 15, SQW = [150, 240];   // fontes; altura de linha do rótulo; largura de quebra do rótulo (vão de uma coluna, vão de duas ou mais)
  function quebrar(t, max, f) {
    const ls = []; let cur = '';
    for (const p of t.split(/\s+/).filter(Boolean)) {
      let q = p;
      while (medir(q, f) > max && q.length > 1) { let a = 1; while (a < q.length - 1 && medir(q.slice(0, a + 1), f) <= max) a++; if (cur) { ls.push(cur); cur = ''; } ls.push(q.slice(0, a)); q = q.slice(a); }
      const j = cur ? cur + ' ' + q : q; if (cur && medir(j, f) > max) { ls.push(cur); cur = q; } else cur = j;
    }
    if (cur) ls.push(cur); return ls.length ? ls : [''];
  }
  function normSeq(d) {
    d = obj(d); const ps = [], ms = []; let ign = 0;
    for (const p of lista(d.participantes, 12)) { const nm = txt(typeof p === 'string' ? p : obj(p).nome || obj(p).id, 80).trim(); if (nm && !ps.includes(nm)) ps.push(nm); }
    for (const m0 of lista(d.mensagens, 60)) {
      const m = obj(m0), a = ps.indexOf(txt(m.de, 80).trim()), b = ps.indexOf(txt(m.para, 80).trim()), t = txt(m.texto, 300).trim();
      if (a < 0 || b < 0 || !t) { ign++; continue; } ms.push({ a, b, de: ps[a], para: ps[b], texto: t, ret: !!m.retorno });
    }
    return { forma: 'sequencia', ps, ms, ign };
  }
  function leiauteSeq(n) {
    const { ps, ms } = n, N = ps.length, bx = ps.map(p => { const w0 = Math.ceil(medir(p, FQB)) + 28, ls = w0 > 190 ? quebrar(p, 162, FQB) : [p]; return { w: Math.min(190, Math.max(110, w0)), ls }; });
    const bh = 21 + Math.max(...bx.map(b => b.ls.length)) * 17;
    ms.forEach(m => { const span = Math.abs(m.a - m.b); m.ls = quebrar(m.texto, SQW[span >= 2 ? 1 : 0], FQ); m.lw = Math.ceil(Math.max(...m.ls.map(l => medir(l, FQ)))) + 38; m.lh = Math.max(22, m.ls.length * LHQ + 8); });
    const g = Array.from({ length: Math.max(0, N - 1) }, (_, i) => Math.ceil((bx[i].w + bx[i + 1].w) / 2 + 24)), need = [];
    ms.forEach(m => { if (m.a === m.b) { if (m.a < N - 1) need.push([m.a, m.a + 1, m.lw + 54]); } else need.push([Math.min(m.a, m.b), Math.max(m.a, m.b), m.lw + 20]); });
    need.sort((p, q) => (p[1] - p[0]) - (q[1] - q[0])).forEach(([a, b, w]) => { let cur = 0; for (let i = a; i < b; i++) cur += g[i]; if (cur < w) { const e = Math.ceil((w - cur) / (b - a)); for (let i = a; i < b; i++) g[i] += e; } });
    const xs = [M + bx[0].w / 2]; for (let i = 1; i < N; i++) xs.push(xs[i - 1] + g[i - 1]);
    const lastSelf = Math.max(0, ...ms.filter(m => m.a === m.b && m.a === N - 1).map(m => 42 + m.lw)), W = Math.ceil(xs[N - 1] + Math.max(bx[N - 1].w / 2, lastSelf) + M);
    let y = M + bh + 18; ms.forEach(m => { if (m.a === m.b) { const rh = Math.max(m.lh, 28); m.ly = y + (rh - m.lh) / 2; m.ay = y + (rh - 24) / 2; y += rh + 14; } else { m.ly = y; m.ay = y + m.lh + 10; y += m.lh + 26; } });
    return { bx, bh, xs, W, H: Math.ceil(y + 4), ms };
  }
  function desenharSeq(n, L, rotulo) {
    const id = ++marcaN, svg = sv('svg', { width: L.W, height: L.H, viewBox: `0 0 ${L.W} ${L.H}`, role: 'img', 'aria-label': rotulo || 'Diagrama de sequência', 'data-w': L.W, 'data-h': L.H, 'data-sem': 0, 'data-semrot': 0 }, 'aq-svg aq-sq');
    const df = sv('defs'), mk = sv('marker', { id: `aqm${id}n`, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }); mk.append(sv('path', { d: 'M0 0L10 5L0 10z' }, 'aq-sm')); df.append(mk); svg.append(df);
    n.ps.forEach((p, i) => svg.append(sv('line', { x1: L.xs[i], y1: M + L.bh, x2: L.xs[i], y2: L.H - 4 }, 'aq-sql')));
    n.ps.forEach((p, i) => {
      const b = L.bx[i], gg = sv('g', { 'data-id': 'p' + i }, 'aq-n aq-sqp'), x = L.xs[i] - b.w / 2, t = sv('text', { 'text-anchor': 'middle' }, 'aq-nt'), y0 = M + (L.bh - (b.ls.length - 1) * 17) / 2 + 4.5;
      b.ls.forEach((l, k) => t.append(sv('tspan', { x: L.xs[i], y: y0 + k * 17 }, '', l)));
      gg.append(sv('title', {}, '', p), sv('rect', { x, y: M, width: b.w, height: L.bh, rx: 10 }, 'aq-nb'), t); svg.append(gg);
    });
    n.ms.forEach((m, i) => {
      const xa = L.xs[m.a], xb = L.xs[m.b], self = m.a === m.b, d = self ? `M${xa} ${m.ay}L${xa + 36} ${m.ay}L${xa + 36} ${m.ay + 24}L${xa} ${m.ay + 24}` : `M${xa} ${m.ay}L${xb} ${m.ay}`;
      const e = sv('path', { d, 'data-i': i, 'data-de': 'p' + m.a, 'data-para': 'p' + m.b, 'marker-end': `url(#aqm${id}n)` }, 'aq-e' + (m.ret ? ' ret' : '') + (self ? ' laco' : ''));
      e.append(sv('title', {}, '', `${i + 1}. ${m.de} → ${self ? 'ele mesmo' : m.para}: ${m.texto}${m.ret ? ' (retorno)' : ''}`)); svg.append(e);
    });
    n.ms.forEach((m, i) => {
      const rx = Math.round(m.a === m.b ? L.xs[m.a] + 42 : (L.xs[m.a] + L.xs[m.b]) / 2 - m.lw / 2), gg = sv('g', { 'data-i': i }, 'aq-l aq-sqm'), t = sv('text', {}, 'aq-lt aq-lts'), y0 = m.ly + (m.lh - m.ls.length * LHQ) / 2 + 11.5;
      m.ls.forEach((l, k) => t.append(sv('tspan', { x: rx + 32, y: y0 + k * LHQ }, '', l)));
      gg.append(sv('rect', { x: rx, y: m.ly, width: m.lw, height: m.lh, rx: 4 }, 'aq-lb'), t, sv('circle', { cx: rx + 16, cy: y0 - 4, r: 9 }, 'aq-ach aq-sqc'), sv('text', { x: rx + 16, y: y0 - 0.5, 'text-anchor': 'middle' }, 'aq-acht aq-sqk', String(i + 1))); svg.append(gg);
    });
    /* cópia só dos participantes, para ficar presa no topo da área quando o desenho é mais alto que ela; mora na mesma moldura, então acompanha a rolagem para os lados */
    const ch = M + L.bh + 10, cab = sv('svg', { width: L.W, height: ch, viewBox: `0 0 ${L.W} ${ch}`, 'aria-hidden': 'true', focusable: 'false', 'data-h': ch }, 'aq-sqh'); cab.append(sv('rect', { x: 0, y: 0, width: L.W, height: ch }, 'aq-sqf'));
    n.ps.forEach((p, i) => { const b = L.bx[i], gg = sv('g', {}, 'aq-sqpc'), t = sv('text', { 'text-anchor': 'middle' }, 'aq-nt'), y0 = M + (L.bh - (b.ls.length - 1) * 17) / 2 + 4.5; b.ls.forEach((l, k) => t.append(sv('tspan', { x: L.xs[i], y: y0 + k * 17 }, '', l))); gg.append(sv('rect', { x: L.xs[i] - b.w / 2, y: M, width: b.w, height: L.bh, rx: 10 }, 'aq-nb'), t); cab.append(gg); });
    svg._cab = cab; return svg;
  }
  function textoSeq(n, chave) {
    const d = el('details', 'aq-tx'), b = el('div', 'aq-txb'), u = el('ol'); d.append(el('summary', '', 'Ler como texto'), b); d.open = abertos.has(chave); d.ontoggle = () => { if (d.open) abertos.add(chave); else abertos.delete(chave); };
    b.append(el('b', '', 'Quem participa'), el('p', '', n.ps.join(', ')), el('b', '', `Mensagens, em ordem (${n.ms.length})`));
    n.ms.forEach(m => u.append(el('li', '', `${m.de} → ${m.a === m.b ? m.para + ' (para si mesmo)' : m.para}: ${m.texto}${m.ret ? ' (retorno)' : ''}`))); b.append(u);
    if (n.ign) b.append(el('p', 'muted small', `${n.ign} ${n.ign === 1 ? 'mensagem incompleta não foi desenhada' : 'mensagens incompletas não foram desenhadas'}.`));
    return d;
  }
  function sequencia(d, rotulo, cx, chave) {
    const n = normSeq(d);
    if (!n.ps.length || !n.ms.length) {
      cx.append(el('p', 'muted small', n.ps.length ? 'A sequência não tem nenhuma mensagem que a página consiga desenhar.' : 'A sequência está vazia ou sem participantes.'));
      if (n.ign) { const a = el('p', 'aq-avd muted small', `${n.ign} ${n.ign === 1 ? 'mensagem incompleta ou com participante desconhecido não foi desenhada' : 'mensagens incompletas ou com participante desconhecido não foram desenhadas'}.`); a.setAttribute('role', 'status'); cx.append(a); }
      return cx;
    }
    const L = leiauteSeq(n), w = el('div', 'aq-dg aq-dgq'), sg = desenharSeq(n, L, rotulo), gw = el('div', 'aq-sqw'); w.tabIndex = 0; w.setAttribute('role', 'group'); w.setAttribute('aria-label', rotulo + ' (role para os lados se for largo)'); gw.append(sg, sg._cab); w.append(gw);
    cx.append(ajustar(w, sg), w);   // o aviso de rolagem vem ANTES do desenho: num desenho alto o aviso embaixo ficava fora da tela
    if (n.ign) { const a = el('p', 'aq-avd muted small', `${n.ign} ${n.ign === 1 ? 'mensagem incompleta ou com participante desconhecido não foi desenhada' : 'mensagens incompletas ou com participante desconhecido não foram desenhadas'}. As desenhadas estão em "Ler como texto".`); a.setAttribute('role', 'status'); cx.append(a); }
    cx.append(textoSeq(n, chave)); return cx;
  }
  /* par hoje × proposto: um leiaute só; o que está só no hoje "sai", só no proposto é "novo" */
  function par(hoje, prop) {
    const a = norm(hoje), b = norm(prop), L = leiaute([a, b]), ina = new Set(a.nos.map(x => x.id)), inb = new Set(b.nos.map(x => x.id)), la = new Set(a.ligs.map(l => l.k)), lb = new Set(b.ligs.map(l => l.k));
    const muda = id => [...a.nos, ...b.nos].some(x => x.id === id && x.marca === 'muda');
    const oHoje = { marcaNo: x => !inb.has(x.id) ? 'sai' : muda(x.id) ? 'muda' : '', marcaLig: l => !lb.has(l.k) ? 'sai' : l.marca === 'problema' ? 'problema' : '' };
    const oProp = { marcaNo: x => !ina.has(x.id) ? 'novo' : muda(x.id) ? 'muda' : '', marcaLig: l => !la.has(l.k) ? 'nova' : '' };
    return { a, b, L, oHoje, oProp };
  }

  /* ---------- blocos: tabelas, pílulas, cartões ---------- */
  const NV = { saudavel: ['s', 'saudável'], atencao: ['a', 'atenção'], critico: ['c', 'crítico'], sem_nota: ['n', 'sem nota'], nao_medido: ['n', 'ainda não medido'] };
  const nivel = (n, extra) => { const [c, t] = NV[n] || ['n', txt(n, 20) || '–']; return el('span', 'aq-nv ' + c, extra || t); };
  const ADER = { alta: ['s', 'alta'], media: ['a', 'média'], baixa: ['c', 'baixa'], nao_medido: ['n', 'ainda não medido'] };
  const GRAU = { baixo: 'Baixo', medio: 'Médio', alto: 'Alto' };
  const secao = (t, sub) => { const f = document.createDocumentFragment(); f.append(el('h2', 'aq-h', t)); if (sub) f.append(el('p', 'muted small aq-sub', sub)); return f; };
  const cartao = (...f) => { const c = el('div', 'aq-card'); c.append(...f); return c; };
  function tabela(cols, linhas, cls = '') {
    const t = el('table', 'aq-t ' + cls), th = el('thead'), tr = el('tr');
    cols.forEach(c => { const x = el('th', c.cls || '', c.t); x.scope = 'col'; tr.append(x); }); th.append(tr); const tb = el('tbody');
    linhas.forEach(l => { const r = el('tr'); l.forEach((v, i) => { const td = el('td', cols[i].cls || ''); td.dataset.r = cols[i].t; if (v instanceof Node) td.append(v); else td.textContent = v; r.append(td); }); tb.append(r); });
    t.append(th, tb); const w = el('div', 'aq-tw'); w.append(t); return w;
  }
  const caminho = (t, pontos) => { const m = mono(''); t.split(pontos ? /(?<=[/._])/ : /(?<=\/)/).forEach((x, i, a) => { m.append(x); if (i < a.length - 1) m.append(document.createElement('wbr')); }); return m; };   // quebra só depois da barra (com `pontos`, também depois de . e _), nunca no meio do nome; sem ponto de quebra, a tabela rola
  const itens = (l, n = 20) => { const u = el('ul', 'aq-ul'); lista(l, n).forEach(x => { const s = txt(x, 400); if (s) u.append(el('li', '', s)); }); return u; };
  const rotuloLista = (rot, l) => { const f = lista(l, 20).filter(x => txt(x, 400)); if (!f.length) return null; const d = el('div', 'aq-rl'); d.append(el('b', '', rot), itens(f)); return d; };

  /* ---------- acesso aos documentos ---------- */
  const docs = () => { const o = {}; (C.dados()?.[C.proj()] || []).forEach(([id, c, v]) => { o[id] = { c, v }; }); return o; };
  const valido = d => { const c = d?.c; return !!(c && typeof c === 'object' && !Array.isArray(c) && Number.isInteger(c.formato)); };
  const novoDemais = d => valido(d) && d.c.formato > FORMATO;
  /* nome da aba de uma sequência: o campo opcional `rotulo` do documento (com acento, até 60 caracteres); sem ele, o fluxo do id, com o hífen virando espaço */
  const nomeSeq = (ds, repo, k) => { const d = ds[`mapa-${repo}-${k}`], r = valido(d) ? txt(d.c.rotulo, 60).trim() : ''; return 'Sequência: ' + (r || k.slice(10).replace(/-/g, ' ')); };
  const MAPAS = [['topologia', 'Topologia'], ['dependencias', 'Dependências'], ['pastas', 'Pastas'], ['dados', 'Dados'], ['contexto', 'Contexto'], ['sequencia', 'Sequência']];
  const reposDe = ds => {
    const s = new Set(); Object.entries(ds).forEach(([id, d]) => { const m = /^(?:retrato|apresentacao)-([a-z0-9_]+)$/.exec(id) || /^mapa-([a-z0-9_]+?)-(?:topologia|dependencias|pastas|dados|contexto|sequencia)/.exec(id); if (m) s.add(m[1]); if (id.startsWith('prop-') && valido(d) && txt(d.c.repo, 30)) s.add(txt(d.c.repo, 30)); });
    return [...s].sort((a, b) => { const o = ORDEM_REPOS; return (o.indexOf(a) < 0 ? 99 : o.indexOf(a)) - (o.indexOf(b) < 0 ? 99 : o.indexOf(b)) || (a < b ? -1 : 1); });
  };
  const propostas = ds => Object.entries(ds).filter(([id, d]) => id.startsWith('prop-') && valido(d) && d.c.tipo === 'proposta').map(([id, d]) => ({ ...d.c, id: txt(d.c.id, 60) || id.slice(5), doc: id, v: d.v }));
  const SIT = ['em_analise', 'esperando', 'decidida', 'aplicada'], SITT = { em_analise: 'Em análise', esperando: 'Esperando você', decidida: 'Decidida', aplicada: 'Aplicada' };

  /* ---------- a decisão: opções fixas, escolha e registro do dono ---------- */
  const OPC = [['aprovar', 'Aprovar', 'Autoriza implementar todos os passos.'], ['passo1', 'Só o passo 1', 'Autoriza só o primeiro passo; o resto volta a ser decidido.'], ['aprofundar', 'Pedir aprofundamento', 'O Fauré detalha mais e traz de volta.'], ['recusar', 'Agora não', 'Fica registrada, sem implementar.']];
  const semAcento = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const opcaoDe = t => { const x = semAcento(txt(t, 200)); return (OPC.find(o => x.startsWith(semAcento(o[1]))) || [''])[0]; };
  /* devolve o que a tela mostra da decisão: a resposta par existe (decidida e conferida), falta o par (sem registro do dono), ou o dono já respondeu e o Fauré ainda vai registrar */
  function registro(p, card) {
    const rs = C.resps(C.proj()).filter(r => r.pedido && r.pedido === p.pedido), e = obj(p.escolha);
    if (SIT.indexOf(p.situacao) >= 2 || p.escolha) {
      const par = e.resposta && rs.find(r => r.id === e.resposta);
      return par && opcaoDe(par.texto) === e.opcao ? { k: 'ok', opcao: e.opcao, resp: par } : { k: 'sem', opcao: txt(e.opcao, 20) };
    }
    if (card?.s === 'wait') return { k: 'aberta', card };
    const ult = rs.at(-1); if (ult) return { k: 'respondeu', resp: ult, opcao: opcaoDe(ult.texto), card };
    return { k: card ? 'espera' : p.situacao === 'esperando' ? 'semcartao' : 'analise', card };
  }

  /* ---------- peças da tela ---------- */
  function topo() {
    const t = el('div', 'aq-top'), b = el('div'), h = el('h1', '', 'Arquitetura'); h.id = 'aq-tit'; h.tabIndex = -1;
    b.append(h, el('p', 'muted', 'O que existe hoje, medido no código, e o que o Fauré propõe mudar.'));
    t.append(b, pedirBtn('Pedir uma análise ao Fauré', 'Pedir ao Fauré uma análise da arquitetura' + (S.repo ? ' do ' + nomeRepo(S.repo) : ''), 'arquitetura:analise', 'btn go'));
    return t;
  }
  function pedirBtn(rot, texto, origem, cls = 'lk') {
    const feito = C.pedidoAberto(texto), b = btn(cls, feito ? 'Já pedido' : rot, () => C.criar(texto, C.proj(), origem)); b.disabled = feito; b.dataset.f = 'pedir-' + origem; if (feito) b.title = texto; return b;
  }
  function cabRepos(ds, repos) {
    const c = el('div', 'aq-repos'); c.setAttribute('role', 'group'); c.setAttribute('aria-label', 'Repositório');
    repos.forEach(r => {
      const rt = ds['retrato-' + r], o = valido(rt) ? obj(rt.c.origem) : null, d = o ? Date.parse(o.data) : NaN, dias = isNaN(d) ? null : Math.floor((Date.now() - d) / 86400000);
      const w = el('div', 'aq-rp'), b = btn('aq-rb', '', () => { S.repo = r; S.prop = null; S.mapa = null; C.mudou(); }); b.dataset.f = 'repo-' + r; b.setAttribute('aria-pressed', S.repo === r);
      b.append(el('b', '', nomeRepo(r)));
      const m = el('span', 'aq-rm');
      if (o) { m.append(mono(ramo(txt(o.ramo, 40))), ' · ', mono('commit ' + txt(o.commit, 40)), ' · ', mono(dataBr(o.data)), ...(o.versao ? [' · ', mono('versão ' + txt(o.versao, 20))] : [])); }
      else m.append(valido(rt) ? 'sem origem' : 'sem retrato ainda');
      b.append(m);
      const st = !o ? el('span', 'aq-nv n', 'sem retrato') : dias === null ? el('span', 'aq-nv n', 'data desconhecida') : dias < 1 ? el('span', 'aq-nv s', 'retrato em dia') : el('span', 'aq-nv a', `retrato de ${dias} ${dias === 1 ? 'dia' : 'dias'} atrás`);
      st.title = 'A página só sabe a data da análise: não confere se o código mudou depois dela.';
      w.append(b, st, pedirBtn('Atualizar', `Atualizar o retrato da arquitetura do ${nomeRepo(r)}`, 'arquitetura:retrato-' + r)); c.append(w);
    });
    return c;
  }
  function abas(ds, props) {
    const l = el('div', 'abas aq-abas'); l.setAttribute('role', 'tablist'); l.setAttribute('aria-label', 'Arquitetura');
    const abertas = props.filter(p => p.situacao !== 'aplicada').length;
    [['hoje', 'O sistema hoje', 0], ['melhorar', 'O que melhorar', abertas]].forEach(([k, t, n]) => {
      const b = btn('ab', t, () => { S.aba = k; S.mapa = null; if (k === 'hoje') S.prop = null; C.mudou(); C.endereco(); }); b.id = 'aq-ab-' + k; b.dataset.f = 'aba-' + k; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', S.aba === k); b.setAttribute('aria-controls', 'aq-painel');
      if (n) { const e = el('b', 'aq-n', String(n)); b.append(e); } l.append(b);
    }); return l;
  }

  /* ---- O sistema hoje ---- */
  function numeros(r) {
    const l = lista(r.numeros, 8); if (!l.length) return null;
    const g = el('div', 'aq-nums'), q = Math.min(l.length, 8); g.style.setProperty('--kw', String(q <= 6 ? q : Math.ceil(q / 2))); g.style.setProperty('--kn', String(q <= 2 ? q : 2));
    l.forEach(n => { n = obj(n); const c = el('div', 'aq-num'); c.append(el('div', 'aq-nv-g', txt(n.valor, 20)), el('div', 'aq-nn', singular(txt(n.nome, 80))), el('div', 'muted small', singular(txt(n.sub, 200)))); if (n.nivel === 'critico' || n.nivel === 'atencao') c.classList.add(n.nivel); g.append(c); }); return g;
  }
  function bloco(b, i, repo) {
    b = obj(b); const f = document.createDocumentFragment(), o = obj(b.origem), cm = o.commit ? el('div', 'aq-bl', 'commit ' + txt(o.commit, 40)) : null;
    switch (b.tipo) {
      case 'titulo': f.append(el('h3', 'aq-bt', txt(b.texto, 200))); break;
      case 'texto': f.append(el('p', 'aq-tp', txt(b.texto, 4000))); break;
      case 'diagrama': { if (cm) f.append(cm); f.append(cartao(diagrama(b.diagrama, 'Diagrama da apresentação', `apr-${repo}-${i}`))); break; }
      case 'tabela': { const cols = lista(b.colunas, 8).map(c => ({ t: txt(c, 60) })), ls = lista(b.linhas, 30).map(l => cols.map((_, k) => txt(lista(l, 8)[k], 300))); cols.forEach((c, k) => { if (ls.length && ls.every(l => /^[\d.,%\s–-]+$/.test(l[k]) && /\d/.test(l[k]))) c.cls = 'nw'; }); if (cols.length) f.append(tabela(cols, ls)); break; }   // coluna toda de números: sem quebra (o alinhamento fica como era)
      case 'numero': { const c = el('div', 'aq-num'); c.append(el('div', 'aq-nv-g', txt(b.valor, 20)), el('div', 'aq-nn', txt(b.nome, 80)), el('div', 'muted small', txt(b.sub, 200))); f.append(c); break; }
      case 'codigo': { f.append(codigo(txt(b.arquivo, 200) + (b.linha ? ':' + txt(b.linha, 8) : ''), txt(b.trecho, 4000))); break; }
      case 'arvore': { const p = el('pre', 'aq-code', txt(b.texto, 6000)); p.tabIndex = 0; f.append(p, dicaRolar(p)); break; }
      case 'antes_depois': f.append(antesDepois([b])); break;
      case 'passos': f.append(passos(lista(b.itens || b.passos, 12))); break;
      case 'aviso': { const k = { premissa: 'Premissa', nao_verificado: 'Não verificado', estimativa: 'Estimativa' }[b.classe] || 'Aviso', a = el('div', 'aq-avs'); a.append(el('span', 'aq-pre', k), el('span', '', txt(b.texto, 1000))); f.append(a); break; }
      case 'perguntas': { const c = el('div', 'aq-card'); c.append(el('b', 'aq-h3', 'Perguntas em aberto'), itens(b.itens, 12)); f.append(c); break; }
      default: break;
    }
    return f;
  }
  const codigo = (rot, t) => { const d = el('div', 'aq-cod'); if (rot) d.append(el('div', 'aq-colh aq-mono', rot)); const p = el('pre', 'aq-code', t); p.tabIndex = 0; d.append(p); return d; };
  function apresentacao(d, repo) {
    const c = d.c, o = obj(c.origem), card = el('div', 'aq-ap'), hd = el('div', 'aq-aph');
    hd.append(el('span', 'aq-av', 'F'), el('b', '', 'Apresentação do Fauré'), mono(o.commit ? 'commit ' + txt(o.commit, 40) : ''), o.data ? mono(dataBr(o.data)) : ''); card.append(hd);
    lista(c.blocos, LIM.blocos).forEach((b, i) => card.append(bloco(b, i, repo))); return card;
  }
  function saude(r) {
    const todas = lista(r.saude, 12).map(obj), com = todas.filter(d => d.nivel !== 'sem_nota'), sem = todas.filter(d => d.nivel === 'sem_nota');
    const f = document.createDocumentFragment(); if (!todas.length) return f;
    f.append(secao('Saúde por dimensão', 'Três níveis: crítico, atenção e saudável, sem nota de zero a dez. "Sem nota" é a dimensão que ainda não foi medida, não um quarto nível. Cada nível mostra o que foi medido e a régua usada: quem discordar, discorda da régua.'));
    const g = el('div', 'aq-sg');
    com.forEach(d => {
      const c = el('div', 'aq-card aq-dim'), h = el('div', 'aq-dh'); h.append(el('b', '', txt(d.nome, 60)), nivel(d.nivel)); c.append(h, el('div', 'muted small', txt(d.o_que, 300)), el('p', 'aq-medida', txt(d.medida, 2000)));
      const rg = el('div', 'aq-reg'); rg.append('Régua: ' + txt(d.regua, 600), el('span', 'aq-pre', 'premissa')); rg.title = 'A régua é uma escolha de quem mediu, não um fato do código.'; c.append(rg); g.append(c);
    }); f.append(g);
    if (sem.length) {
      const c = el('div', 'aq-card aq-sem'); c.append(el('b', '', 'Sem nota'));
      sem.forEach(d => { const p = nivel('sem_nota', txt(d.nome, 40)); p.title = [txt(d.o_que, 200), txt(d.medida, 300), 'Régua: ' + txt(d.regua, 300)].filter(Boolean).join(' · '); c.append(p); });
      c.append(el('span', 'muted small aq-sp', 'Só ganham nota quando alguém rodar e medir.'), pedirBtn('Pedir a medição', `Medir ${sem.map(d => txt(d.nome, 40).toLowerCase()).join(', ')} do ${nomeRepo(S.repo)}`, 'arquitetura:medicao-' + S.repo)); f.append(c);
    }
    return f;
  }
  function estilos(r) {
    const l = lista(r.estilos, 10).map(obj); if (!l.length) return document.createDocumentFragment();
    const f = document.createDocumentFragment(); f.append(secao('Estilo de arquitetura', 'Qual estilo cada parte segue hoje e o quanto o código adere a ele. Trocar de estilo só aparece dentro de uma proposta.'));
    f.append(cartao(tabela([{ t: 'Parte' }, { t: 'Estilo de hoje' }, { t: 'Aderência' }, { t: 'A favor e desvios' }, { t: 'Não verificado' }], l.map(e => {
      const [c, t] = ADER[e.aderencia] || ['n', 'ainda não medido'], a = el('span', 'aq-nv ' + c, t), dv = el('div', 'aq-fd');
      [['A favor', e.a_favor], ['Desvios', e.desvios]].forEach(([k, x]) => { const q = rotuloLista(k, x); if (q) dv.append(q); });
      return [el('b', '', txt(e.parte, 60)), txt(e.estilo, 200), a, dv.children.length ? dv : '–', txt(e.nao_verificado, 400) || '–'];
    }))));
    return f;
  }
  function quentes(r) {
    const l = lista(r.pontos_quentes, 10).map(obj); if (!l.length) return document.createDocumentFragment();
    const f = document.createDocumentFragment(); f.append(secao('Pontos quentes', `Os maiores arquivos. Medido no commit ${txt(obj(r.origem).commit, 40)}.`));
    f.append(cartao(tabela([{ t: 'Arquivo' }, { t: 'O que é' }, { t: 'Linhas', cls: 'n' }, { t: 'O que tem dentro' }, { t: 'Nível' }], l.map(p => [caminho(txt(p.arquivo, 200), true), txt(p.o_que_e, 80), num(p.linhas), txt(p.dentro, 300) || '–', NV[p.nivel] ? nivel(p.nivel) : '–']))));
    return f;
  }
  function mapas(ds, repo) {
    const f = document.createDocumentFragment(), seqs = Object.keys(ds).filter(i => i.startsWith(`mapa-${repo}-sequencia-`)).map(i => [i.slice(`mapa-${repo}-`.length), nomeSeq(ds, repo, i.slice(`mapa-${repo}-`.length))]);
    f.append(secao('Mapas do sistema', 'Os mapas do sistema inteiro. Os mapas de uma mudança ficam dentro de cada proposta.'));
    const g = el('div', 'aq-mg');
    [...MAPAS.filter(m => m[0] !== 'sequencia' || !seqs.length), ...seqs].forEach(([t, n]) => {
      const d = ds[`mapa-${repo}-${t}`], feito = valido(d) && d.c.tipo === 'mapa', b = btn('aq-mp' + (feito ? '' : ' vz'), '', () => { S.mapa = t; C.mudou(); });
      b.dataset.f = 'mapa-' + t; b.append(el('b', '', n), el('span', 'aq-ms', feito ? 'feito' + (obj(d.c.origem).data ? ' · ' + dataBr(d.c.origem.data).slice(0, 5) : '') : 'ainda não feito')); g.append(b);
    }); f.append(g); return f;
  }
  function vazioRepo(repo) {
    const c = el('div', 'aq-vz'); c.append(el('p', '', 'O Fauré ainda não gravou o retrato deste repositório.'), el('p', 'muted small', 'Quando ele gravar, os números, a saúde, o estilo e os pontos quentes aparecem aqui.'), pedirBtn('Pedir uma análise ao Fauré', 'Pedir ao Fauré uma análise da arquitetura do ' + nomeRepo(repo), 'arquitetura:analise-' + repo, 'btn go')); return c;
  }
  function hoje(ds, repo) {
    const p = el('div', 'aq-pn'), rt = ds['retrato-' + repo], ap = ds['apresentacao-' + repo];
    const r = valido(rt) && rt.c.tipo === 'retrato' && !novoDemais(rt) ? rt.c : null;
    if (novoDemais(rt)) p.append(avisoNovo());
    if (r) { const n = numeros(r); if (n) p.append(n); }
    if (valido(ap) && ap.c.tipo === 'apresentacao') { if (novoDemais(ap)) p.append(avisoNovo()); else p.append(apresentacao(ap, repo)); }
    if (r) p.append(saude(r), estilos(r), quentes(r)); else if (!novoDemais(rt)) p.append(vazioRepo(repo));
    p.append(mapas(ds, repo)); return p;
  }
  const avisoNovo = () => { const a = el('div', 'aq-card aq-aviso'); a.append(el('b', '', 'Este conteúdo é de uma versão mais nova da página.'), el('p', 'muted small', 'Atualize a página para ver. Nada foi desenhado.')); return a; };

  /* ---- O que melhorar ---- */
  const dimNome = (ds, repo, id) => { const r = ds['retrato-' + repo]; const d = valido(r) && lista(r.c.saude, 12).map(obj).find(x => x.id === id); return d ? txt(d.nome, 40) : txt(id, 40); };
  const dimCor = (ds, repo, id) => { const r = ds['retrato-' + repo], d = valido(r) && lista(r.c.saude, 12).map(obj).find(x => x.id === id); return (NV[d?.nivel] || ['n'])[0]; };
  function lista_(ds, props, repo) {
    const l = props.filter(p => p.repo === repo).sort((a, b) => (Number(a.prioridade) || 99) - (Number(b.prioridade) || 99) || (a.id < b.id ? -1 : 1));   // ordem de prioridade, 1, 2, 3…; as que esperam o dono saem destacadas, não adiantadas
    const w = el('div', 'aq-pps'); if (!l.length) { w.append(el('p', 'aq-vz muted', 'Nenhuma proposta para este repositório ainda. O Fauré grava aqui o que achar que vale mudar, com o desenho, a prova e o tamanho da mudança.')); return w; }
    l.forEach((p, i) => {
      const sit = SITT[p.situacao] ? p.situacao : 'em_analise', b = btn('aq-pp' + (sit === 'esperando' ? ' espera' : ''), '', () => { S.prop = p.id; S.vista = 'hoje'; C.mudou(); C.endereco(); });
      b.dataset.f = 'prop-' + p.id; b.setAttribute('aria-pressed', S.prop === p.id);
      const t = el('div', 'aq-ppt'); t.append(el('b', '', txt(p.titulo, 120)), el('span', 'muted small', txt(p.resumo, 300)));
      const e = obj(p.esforco);
      b.append(el('span', 'aq-mk', String(i + 1)), t, el('span', 'aq-nv ' + dimCor(ds, repo, p.dimensao), dimNome(ds, repo, p.dimensao)), el('span', 'aq-es muted small', e.nivel ? 'esforço ' + (GRAU[e.nivel] || '').toLowerCase() : ''), el('span', 'aq-sit ' + sit, SITT[sit])); w.append(b);
    }); return w;
  }
  function passos(l) {
    const o = el('ol', 'aq-ps'); l.forEach((x, i) => { x = obj(x); const li = el('li'), d = el('div'); d.append(el('b', '', txt(x.o_que, 300))); li.append(el('span', 'aq-mk', String(i + 1)), d); if (x.o_que_continua_funcionando) { const c = el('div', 'aq-cont small'); c.append(el('span', 'muted', 'Continua funcionando: '), txt(x.o_que_continua_funcionando, 300)); li.append(c); } o.append(li); }); return o;
  }
  function antesDepois(l) {
    const w = el('div', 'aq-ads');
    lista(l, 4).map(obj).forEach(x => {
      const d = el('div', 'aq-ad'), a = codigo(`${txt(x.arquivo, 200)}${x.linha ? ':' + txt(x.linha, 8) : ''}`, txt(x.antes, 4000)), b = codigo(txt(x.arquivo_depois || x.arquivo, 200), txt(x.depois, 4000));
      const ca = el('div'), cb = el('div'); ca.append(el('div', 'aq-colh', 'Como está'), a); cb.append(el('div', 'aq-colh', 'Como fica'), b); d.append(ca, cb); w.append(d);
    }); return w;
  }
  const grau = (rot, o) => { o = obj(o); const c = el('div', 'aq-card aq-gr4'); c.append(el('div', 'muted small', rot), el('div', 'aq-gv', o.nivel ? GRAU[o.nivel] || txt(o.nivel, 20) : o.da === true ? 'Sim' : o.da === false ? 'Não' : '–'), el('div', 'muted small', txt(o.frase, 300))); if (o.estimativa) c.append(el('span', 'aq-pre', 'estimativa')); return c; };
  function mapaPar(p, key) {
    const w = el('section', 'aq-mapa'), tt = el('div', 'aq-mph'), tg = el('div', 'aq-tg'), h = el('div'), x = par(p.mapa_hoje, p.mapa_proposto);
    if (!x.a.nos.length && !x.b.nos.length) { w.append(secao('O mapa'), el('p', 'aq-vz muted', 'Esta proposta não trouxe o desenho.')); return w; }
    h.append(secao('O mapa', 'Os mesmos nós ficam no mesmo lugar nas duas vistas: dá para alternar e ver o que muda.'));
    tg.setAttribute('role', 'group'); tg.setAttribute('aria-label', 'Qual vista');
    const vistas = [['hoje', 'Como está'], ['proposto', 'Como fica']], bs = vistas.map(([k, t]) => { const b = btn('aq-vb', t, () => { S.vista = k; ver(); }); b.dataset.f = 'vista-' + k; return [k, b]; }), pa = { hoje: null, proposto: null };
    bs.forEach(([, b]) => tg.append(b)); tt.append(h, tg); w.append(tt);
    const wr = el('div', 'aq-dgw'); w.append(wr);
    [['hoje', x.a, x.oHoje, 'Como está'], ['proposto', x.b, x.oProp, 'Como fica']].forEach(([k, n, o, t]) => {
      const blk = el('div', 'aq-vista'); blk.dataset.vista = k; blk.append(legenda(n, true)); const dg = el('div', 'aq-dg'); dg.tabIndex = 0; dg.setAttribute('role', 'group'); dg.setAttribute('aria-label', `${t} (role para os lados se for largo)`);
      if (n.nos.length) { const sg = desenhar(n, x.L, { ...o, rotulo: `Mapa: ${t}` }); dg.append(sg); blk.append(dg, ajustar(dg, sg)); const av = avisoDe(n, sg); if (av) blk.append(av); blk.append(comoTexto(n, o, `${key}-${k}`)); } else blk.append(el('p', 'muted small', 'Nada neste lado.'));
      wr.append(blk); pa[k] = blk;
    });
    function ver() { bs.forEach(([k, b]) => b.setAttribute('aria-pressed', S.vista === k)); Object.entries(pa).forEach(([k, b]) => { b.hidden = S.vista !== k; }); }
    ver(); return w;
  }
  function decisao(p, card) {
    const r = registro(p, card), d = obj(p.decisao), wrap = el('div', 'aq-decw'), s = el('section', 'aq-dec ' + r.k), top = el('div', 'aq-dec-t'), h = el('h2', '', 'A decisão desta proposta'); h.id = 'aq-dec-h'; s.setAttribute('aria-labelledby', 'aq-dec-h');
    const rec = OPC.find(o => o[0] === d.recomendada), f = []; if (rec) f.push('Recomendo: ' + rec[1]); if (d.custo) f.push('Custo: ' + txt(d.custo, 200));
    if (d.problema || f.length) { const i = el('div', 'aq-card aq-dinfo'); if (d.problema) i.append(el('p', 'aq-dp', txt(d.problema, 600))); if (f.length) i.append(el('p', 'muted small', f.join(' · '))); wrap.append(i); }
    wrap.append(s); top.append(h); s.append(top);
    if (r.k === 'sem') { const m = el('div', 'aq-sr', ''); m.setAttribute('role', 'status'); m.append(el('b', '', 'Sem registro do dono. '), `Esta proposta consta como ${p.situacao === 'aplicada' ? 'aplicada' : 'decidida'}${r.opcao ? ' (' + ((OPC.find(o => o[0] === r.opcao) || [0, r.opcao])[1]) + ')' : ''}, mas não existe resposta sua gravada que a confirme.`); s.append(m); return wrap; }
    const resp = r.resp, escolhida = r.k === 'ok' ? r.opcao : r.k === 'respondeu' ? r.opcao : '';
    const ops = el('div', 'aq-ops'), ativo = r.k === 'aberta';
    let sel = null; if (ativo && lista(p.achados, 20).length > 1) { sel = el('select'); sel.id = 'aq-ach'; sel.append(new Option('Qual achado? (opcional)', '')); lista(p.achados, 20).forEach(a => sel.append(new Option(`${Math.floor(Number(obj(a).n) || 0) || '?'} · ${txt(obj(a).ponto, 80)}`, String(Math.floor(Number(obj(a).n) || 0))))); }
    OPC.forEach(([k, rot, cons]) => {
      const b = btn('aq-op', '', () => { const n = k === 'aprofundar' && sel?.value ? `: achado ${sel.value}` : ''; C.responder(r.card, rot + n); });
      const exp = (r.card?.o || []).find(o => o.r === rot)?.c || cons; const sm = el('small', '', exp); sm.id = 'aq-cons-' + k; b.dataset.f = 'op-' + k; b.dataset.cons = exp; b.title = exp; b.setAttribute('aria-describedby', sm.id); b.append(rot, sm);   // a consequência: uma linha sob o rótulo, completa no title, na descrição acessível e (foco/hover) acima da barra
      if (!ativo) { b.disabled = true; b.setAttribute('aria-pressed', k === escolhida); } ops.append(b);
    });
    const m = el('div', 'aq-cf'); m.id = 'aq-conf'; m.tabIndex = -1; m.setAttribute('role', 'status');
    if (r.k === 'ok') m.textContent = `Decidida: ${(OPC.find(o => o[0] === r.opcao) || [0, ''])[1]}. Você respondeu: ${txt(resp.texto, 200)}${resp.em ? ' · ' + dataBr(resp.em) : ''}.`;
    else if (r.k === 'respondeu') m.textContent = `Você respondeu: ${txt(resp.texto, 200)}. ${resp.pend ? 'Enviando em instantes; dá para desfazer pelo aviso.' : 'O Fauré ainda vai registrar a decisão.'}`;
    else if (r.k === 'aberta') m.textContent = 'Esta decisão espera você. A escolha vale como aprovação, como na Mesa.';
    else if (r.k === 'semcartao') m.textContent = 'A decisão ainda não chegou à Mesa. Quando chegar, as opções ficam ativas.';
    else if (r.k === 'espera') m.textContent = 'Esta decisão não espera você agora.';
    else m.textContent = 'Em análise: ainda não espera uma decisão.';
    top.append(m);
    if (sel) { const w = el('div', 'aq-sel'); const lb = el('label', '', 'Achado'); lb.htmlFor = 'aq-ach'; w.append(lb, sel); top.append(w); }
    s.append(ops); return wrap;
  }
  function detalhe(ds, p) {
    const w = el('div', 'aq-det'), o = obj(p.origem), sit = SITT[p.situacao] ? p.situacao : 'em_analise', card = p.pedido ? C.card(C.proj(), p.pedido) : null;
    const hd = el('div', 'aq-dh0'), tt = el('div'), h = el('h2', 'aq-tit', txt(p.titulo, 160)); h.id = 'aq-ptit'; h.tabIndex = -1; tt.append(h, el('p', 'aq-lead', txt(p.resumo, 600)));
    const st = el('ol', 'aq-st'); st.setAttribute('aria-label', 'Situação'); SIT.forEach((k, i) => { const li = el('li', k === sit ? 'on' : SIT.indexOf(sit) > i ? 'pas' : '', SITT[k]); if (k === sit) li.setAttribute('aria-current', 'step'); st.append(li); }); hd.append(tt, st); w.append(hd);
    const ori = el('div', 'aq-card aq-ori'); ori.append(el('span', 'muted small', 'De onde saiu'), el('b', '', nomeRepo(txt(p.repo, 30))), mono(ramo(txt(o.ramo, 40))), mono('commit ' + txt(o.commit, 40)), mono(dataBr(o.data)), el('span', 'aq-sp'), el('span', 'muted small', p.registro_de_decisao ? 'Registro de decisão: ' + txt(p.registro_de_decisao, 200) : 'Registro de decisão: ainda não existe')); w.append(ori);
    const g4 = el('div', 'aq-g4'); g4.append(grau('Esforço', p.esforco), grau('Risco de fazer', p.risco_de_fazer), grau('Risco de não fazer', p.risco_de_nao_fazer), grau('Dá para voltar atrás?', p.volta_atras)); w.append(g4);
    w.append(mapaPar(p, 'prop-' + p.id));
    const ac = lista(p.achados, 20).map(obj);
    if (ac.length) { const s = el('section'); s.append(secao('A prova', 'Cada número diz se foi medido ou estimado e qual arquivo prova.'));
      s.append(cartao(tabela([{ t: 'O que se vê' }, { t: 'Número' }, { t: 'A prova', cls: 'cam' }, { t: 'Como foi medido' }], ac.map((a, i) => { const t = txt(a.tipo, 20), b = el('span', 'aq-nv ' + (t === 'medido' ? 's' : t === 'estimado' ? 'e' : 'n'), t || '–'), v = el('div'); v.title = ['Risco: ' + (txt(a.risco, 300) || '–'), 'Direção: ' + (txt(a.direcao, 300) || '–')].join('\n'); v.append(el('b', '', `${Math.floor(Number(a.n)) || i + 1} · ${txt(a.ponto, 120)}`), el('div', '', txt(a.estado_atual, 400))); return [v, b, caminho(txt(a.prova, 200)), txt(a.como_foi_medido, 300) || '–']; })))); w.append(s); }
    const ad = lista(p.antes_depois, 4); if (ad.length) { const s = el('section'); s.append(secao('O tamanho da mudança', 'Um trecho, antes e depois. Mover, não reescrever.'), antesDepois(ad)); if (p.ganho) { const g = el('div', 'aq-ganho'); g.append(el('b', '', 'O ganho real: '), txt(p.ganho, 600)); s.append(g); } w.append(s); }
    const ps = lista(p.passos, 12); if (ps.length) { const s = el('section'); s.append(secao('Os passos, em ordem', 'Cada passo é entregue sozinho. Dá para parar depois de qualquer um.'), passos(ps)); w.append(s); }
    const cs = el('div', 'aq-cards'), add = (t, ...f) => { f = f.filter(Boolean); if (f.length) { const c = cartao(el('b', 'aq-h3', t), ...f); const k = { 'Padrão sugerido': 'azul', 'O que não foi verificado': 'trac', 'Como conferir depois': 'larga' }[t]; if (k) c.classList.add(k); cs.append(c); } };
    add('O que não muda', itens(p.nao_muda)); add('O que é tocado', itens(lista(p.tocados, 20).map(x => `${txt(obj(x).arquivo, 200)}${obj(x).funcoes ? ' · ' + plural(obj(x).funcoes, 'função', 'funções') : ''}`)));
    add('O que vem antes e com quem briga', rotuloLista('Vem antes', p.vem_antes), rotuloLista('Briga com', p.conflita_com));
    add('Testes', rotuloLista('Já protegem', obj(p.testes).protegem), rotuloLista('Faltam', obj(p.testes).faltam));
    const ps_ = obj(p.padrao_sugerido); if (ps_.nome) add('Padrão sugerido', (() => { const d = el('div', 'aq-rl'); d.append(el('b', '', txt(ps_.nome, 80)), el('p', 'small', 'O problema que resolve aqui: ' + txt(ps_.problema_que_resolve, 300)), el('p', 'small', 'Onde se aplica: ' + txt(ps_.onde_se_aplica, 300))); return d; })());
    add('Alternativas descartadas', itens(lista(p.alternativas, 10).map(a => `${txt(obj(a).nome, 80)}${obj(a).veredito ? ' (' + txt(obj(a).veredito, 40) + ')' : ''}: ${txt(obj(a).porque, 300)}`)));
    add('O que não foi verificado', itens(p.nao_verificado)); add('Quem mais é afetado', itens(p.afetados)); add('Como conferir depois', itens(p.como_conferir));
    if (cs.children.length) w.append(cs);
    w.append(decisao(p, card)); return w;
  }
  function melhorar(ds, props, repo) {
    const p = el('div', 'aq-pn'), mine = props.filter(x => x.repo === repo); p.append(lista_(ds, props, repo));
    const a = mine.find(x => x.id === S.prop);
    if (a) { if (novoDemais({ c: a })) p.append(avisoNovo()); else p.append(detalhe(ds, a)); }
    else if (S.prop && mine.length) { const m = el('div', 'aq-card'); m.append(el('b', '', 'Esta proposta não existe mais.'), el('p', 'muted small', 'Escolha uma da lista.')); p.append(m); }
    return p;
  }

  /* ---------- janela dos mapas ---------- */
  let md = null, mdOrigem = null;   // mdOrigem: o `data-f` do botão que abriu a janela (o botão em si é refeito a cada desenho)
  function janela(ds, repo, foco) {
    const aberto = !!S.mapa;
    if (!md) {
      md = el('div', 'cfg-fundo aq-fundo'); md.hidden = true; md.id = 'aq-md';
      md.onpointerdown = e => { md._down = e.target === md; }; md.onclick = e => { if (e.target === md && md._down) fechar(); md._down = false; };
      md.onkeydown = e => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fechar(); return; }
        if (e.key !== 'Tab') return; const l = [...md.querySelectorAll('button,summary,[tabindex],select')].filter(x => !x.disabled && x.tabIndex >= 0 && x.getClientRects().length); if (!l.length) return;
        const a = l[0], z = l.at(-1); if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
      };
      document.body.append(md);
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && !md.hidden && !e.defaultPrevented) { e.preventDefault(); fechar(); } });   // Escape fecha mesmo que o foco tenha caído no corpo da página
    }
    if (!aberto) { if (!md.hidden) { md.hidden = true; document.body.classList.remove('sd-aberta'); C.fundo().forEach(e => { if (e) e.inert = false; }); const o = mdOrigem; mdOrigem = null; if (o) raiz?.querySelector(`[data-f="${CSS.escape(o)}"]`)?.focus({ preventScroll: true }); } return; }
    const novo = md.hidden; if (novo) { mdOrigem = foco || null; md.hidden = false; document.body.classList.add('sd-aberta'); C.fundo().forEach(e => { if (e) e.inert = true; }); }
    const nome = (MAPAS.find(m => m[0] === S.mapa) || [0, S.mapa.startsWith('sequencia-') ? nomeSeq(ds, repo, S.mapa) : S.mapa])[1];
    const d = ds[`mapa-${repo}-${S.mapa}`], feito = valido(d) && d.c.tipo === 'mapa', box = el('div', 'cfg-md aq-md'), hd = el('div', 'cfg-mh'), tt = el('div', 'aq-mt');
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'aq-mt');
    const h = el('h2', '', feito && !novoDemais(d) ? txt(d.c.titulo, 120) || nome : nome); h.id = 'aq-mt'; const o = feito ? obj(d.c.origem) : {};
    tt.append(h, el('div', 'muted small', `${nomeRepo(repo)}${o.commit ? ' · commit ' + txt(o.commit, 40) : ''}${o.data ? ' · ' + dataBr(o.data) : ''}`));
    const fe = btn('btn', 'Fechar', () => fechar()); fe.id = 'aq-mf'; hd.append(tt, fe); box.append(hd);
    const tg = el('div', 'aq-tg aq-mtg'); tg.setAttribute('role', 'group'); tg.setAttribute('aria-label', 'Qual mapa');
    const seqs = Object.keys(ds).filter(i => i.startsWith(`mapa-${repo}-sequencia-`)).map(i => [i.slice(`mapa-${repo}-`.length), nomeSeq(ds, repo, i.slice(`mapa-${repo}-`.length))]);
    [...MAPAS.filter(m => m[0] !== 'sequencia' || !seqs.length), ...seqs].forEach(([k, t]) => { const b = btn('aq-vb', t, () => { S.mapa = k; C.mudou(); }); b.dataset.f = 'mm-' + k; b.setAttribute('aria-pressed', S.mapa === k); tg.append(b); }); box.append(tg); requestAnimationFrame(() => { const a = tg.querySelector('[aria-pressed=true]'); if (a && tg.scrollWidth > tg.clientWidth) tg.scrollLeft = a.offsetLeft - (tg.clientWidth - a.offsetWidth) / 2; });   // no celular as abas correm numa fileira só: a ativa vem para o meio
    const mb = el('div', 'cfg-mb aq-mb');
    if (!feito) { const v = el('div', 'aq-vz'); v.append(el('p', '', 'Ainda não feito.'), el('p', 'muted small', 'Peça e o Fauré faz na próxima análise.'), pedirBtn('Pedir este mapa', `Fazer o mapa ${nome.toLowerCase()} do ${nomeRepo(repo)}`, `arquitetura:mapa-${repo}-${S.mapa}`, 'btn go')); mb.append(v); }
    else if (novoDemais(d)) mb.append(avisoNovo());
    else {
      const dg = diagrama(d.c.diagrama, `Mapa ${nome} do ${nomeRepo(repo)}`, `mapa-${repo}-${S.mapa}`); mb.append(dg);
      const ns = [...lista(d.c.notas, 12).map(obj), ...(dg._notas || [])]; if (ns.length) { const u = el('div', 'aq-notas'); u.append(el('b', 'aq-h3', 'Notas')); ns.forEach(n => u.append(cartao(el('b', '', txt(n.titulo, 120) || txt(n.alvo, 60)), el('p', 'small', txt(n.texto, 800))))); mb.append(u); }
    }
    box.append(mb); md.replaceChildren(box); if (novo) { box.scrollTop = 0; fe.focus(); }
  }
  function fechar() { S.mapa = null; C.mudou(); }

  /* ---------- a área inteira ---------- */
  function estadoVazio(txt1, txt2, acao) { const c = el('div', 'aq-vz aq-grande'); c.append(el('p', '', txt1)); if (txt2) c.append(el('p', 'muted small', txt2)); if (acao) c.append(acao); return c; }
  function pintar(raizEl) {
    raiz = raizEl; if (!C) return;
    const carga = C.carga(), ds = carga === 'ok' || carga === 'carregando' || carga === 'erro' ? docs() : {}, repos = reposDe(ds), props = propostas(ds);
    const alvo = S.prop && props.find(x => x.id === S.prop); if (alvo && alvo.repo && alvo.repo !== S.repo && repos.includes(alvo.repo)) S.repo = alvo.repo;   // veio por um endereço de proposta: vai para o repositório dela
    if (!S.repo || !repos.includes(S.repo)) S.repo = repos[0] || null;
    const resumo = JSON.stringify([C.proj(), carga, S, Object.entries(ds).map(([i, d]) => [i, d.v]), props.map(p => { const c = p.pedido && C.card(C.proj(), p.pedido); return [p.id, p.pedido, c && [c.s, c.rc]]; }), C.resps(C.proj()).map(r => [r.id, r.pend]), C.pedidos(), [...abertos]]);
    if (carga === 'nunca') C.carregar();
    if (sig === resumo) return; sig = resumo;
    const foco = raiz.contains(document.activeElement) || (md && md.contains(document.activeElement)) ? document.activeElement?.dataset?.f : null;
    const nos = [topo()];
    if (carga === 'desligado') nos.push(estadoVazio('A Arquitetura só existe no servidor da Central.', 'Ligue o servidor em Configurações para ver o que o Fauré gravou.'));
    else if (carga === 'nunca' || (carga === 'carregando' && !Object.keys(ds).length)) { const s = el('div', 'aq-sk'); s.setAttribute('role', 'status'); s.setAttribute('aria-label', 'Carregando a Arquitetura'); s.append(el('i'), el('i'), el('i')); nos.push(s); }
    else if (carga === 'erro' && !Object.keys(ds).length) nos.push(estadoVazio('Não consegui carregar a Arquitetura.', 'O servidor não respondeu. O que já estava na tela continua valendo.', btn('btn go', 'Tentar de novo', () => C.carregar())));
    else if (!repos.length) nos.push(estadoVazio('O Fauré ainda não gravou o retrato deste repositório.', C.nomeProj() ? `Projeto: ${C.nomeProj()}. Quando ele gravar, o retrato, a saúde e as propostas aparecem aqui.` : '', pedirBtn('Pedir uma análise ao Fauré', 'Pedir ao Fauré uma análise da arquitetura', 'arquitetura:analise', 'btn go')));
    else {
      nos.push(cabRepos(ds, repos), abas(ds, props.filter(p => p.repo === S.repo)));
      const pn = el('div', 'aq-painel'); pn.id = 'aq-painel'; pn.setAttribute('role', 'tabpanel'); pn.setAttribute('aria-labelledby', 'aq-ab-' + S.aba);
      pn.append(S.aba === 'hoje' ? hoje(ds, S.repo) : melhorar(ds, props, S.repo)); nos.push(pn);
      if (carga === 'carregando') nos.push(el('p', 'muted small', 'Ainda chegando mais documentos…'));
    }
    raiz.replaceChildren(...nos); janela(ds, S.repo, foco);
    if (foco) {
      const alvo = raiz.querySelector(`[data-f="${CSS.escape(foco)}"]`) || md?.querySelector(`[data-f="${CSS.escape(foco)}"]`);
      if (alvo && !alvo.disabled) alvo.focus({ preventScroll: true });
      else if (md && !md.hidden) document.getElementById('aq-mf')?.focus({ preventScroll: true });   // o botão virou "Já pedido" (travado): o foco vai para o que sobrou
      else document.getElementById('aq-tit')?.focus({ preventScroll: true });
    }
  }

  return {
    conectar: c => { C = c; },
    pintar,
    estado: S,
    sair: () => { if (md && !md.hidden) { S.mapa = null; sig = null; janela({}, S.repo); } },   // a pessoa saiu da área com um mapa aberto: a janela fecha
    /* #arquitetura, ou #arquitetura/prop-ID: abre a área, e a proposta se houver */
    abrirPeloEndereco(h) {
      const m = /^#arquitetura(?:\/([a-z0-9_-]{1,80}))?$/.exec(h || ''); if (!m) return false;
      if (m[1] && m[1].startsWith('prop-')) { const p = propostas(docs()).find(x => x.id === m[1].slice(5)); if (p?.repo) S.repo = p.repo; S.aba = 'melhorar'; S.prop = m[1].slice(5); S.vista = 'hoje'; }
      else if (!m[1]) { S.aba = S.aba || 'hoje'; }
      sig = null; return true;
    },
    endereco: () => '#arquitetura' + (S.aba === 'melhorar' && S.prop ? '/prop-' + S.prop : ''),
    /* só para teste de laboratório: o mesmo cálculo da tela, sem DOM */
    _leiaute: leiaute, _norm: norm, _par: par, _desenhar: desenhar, _normSeq: normSeq, _leiauteSeq: leiauteSeq, _desenharSeq: desenharSeq,
  };
})();
