// Ajudantes dos testes do desenho dos mapas (arquitetura.js). Só o node, sem pacote.
// O arquivo da página é um script comum (não um módulo): carrega-se num contexto isolado (node:vm) com um DOM mínimo,
// o bastante para `sv`/`medir`. Largura de texto: aproximação fixa (0,55 x o corpo da fonte x nº de letras), igual em toda máquina.
import vm from 'node:vm';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
export const RAIZ = path.resolve(AQUI, '..');

class No {
  constructor(tag) { this.tag = tag; this.attrs = {}; this.filhos = []; this.textContent = ''; this.dataset = {}; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  append(...c) { this.filhos.push(...c); }
  prepend(...c) { this.filhos.unshift(...c); }
  get cls() { return (this.attrs.class || '').split(/\s+/).filter(Boolean); }
  tem(c) { return this.cls.includes(c); }
  todos(f, o = []) { for (const c of this.filhos) { if (f(c)) o.push(c); c.todos(f, o); } return o; }
}

export function carregarArq() {
  const document = {
    createElementNS: (_ns, tag) => new No(tag),
    createElement: tag => tag === 'canvas'
      ? { getContext: () => ({ font: '', measureText(t) { const px = Number(/(\d+(?:\.\d+)?)px/.exec(this.font)?.[1] || 12); return { width: t.length * px * 0.5 }; } }) }
      : new No(tag),
    body: {},
  };
  const ctx = vm.createContext({ document, getComputedStyle: () => ({ fontFamily: 'sans-serif' }), console });
  const src = fs.readFileSync(process.env.CENTRAL_ARQ_JS || path.join(RAIZ, 'arquitetura.js'), 'utf8');   // CENTRAL_ARQ_JS: só para provar que o teste pega um defeito reintroduzido
  vm.runInContext(src + '\n;globalThis.Arq = Arq;', ctx, { filename: 'arquitetura.js' });
  return ctx.Arq;
}

/* ---- geometria de um SVG desenhado ---- */
const rect = r => ({ x: +r.attrs.x, y: +r.attrs.y, w: +r.attrs.width, h: +r.attrs.height });
export function geometria(svg) {
  const caixas = svg.todos(g => g.tag === 'g' && g.tem('aq-n') && g.attrs['data-id'] !== undefined).map(g => ({ id: g.attrs['data-id'], ...rect(g.todos(r => r.tag === 'rect' && r.tem('aq-nb'))[0]) }));
  const rotulos = svg.todos(g => g.tag === 'g' && g.tem('aq-l')).map(g => ({ i: g.attrs['data-i'], ...rect(g.todos(r => r.tag === 'rect' && r.tem('aq-lb'))[0]) }));
  const setas = svg.todos(p => p.tag === 'path' && p.tem('aq-e')).map(p => {
    const n = (p.attrs.d.match(/-?\d+(?:\.\d+)?/g) || []).map(Number), pts = [];
    for (let i = 0; i + 1 < n.length; i += 2) pts.push([n[i], n[i + 1]]);
    return { i: p.attrs['data-i'], de: p.attrs['data-de'], para: p.attrs['data-para'], laco: p.tem('laco'), pts };
  });
  return { caixas, rotulos, setas, W: +svg.attrs['data-w'], H: +svg.attrs['data-h'], sem: +svg.attrs['data-sem'], semRot: +svg.attrs['data-semrot'] };
}
const cruzaRet = (a, b, m = 0) => a.x < b.x + b.w - m && b.x < a.x + a.w - m && a.y < b.y + b.h - m && b.y < a.y + a.h - m;
const segs = s => s.pts.slice(1).map((p, k) => ({ x1: s.pts[k][0], y1: s.pts[k][1], x2: p[0], y2: p[1] }));
const segCorta = (q, r) => { const x0 = Math.min(q.x1, q.x2), x1 = Math.max(q.x1, q.x2), y0 = Math.min(q.y1, q.y2), y1 = Math.max(q.y1, q.y2); return x1 > r.x && x0 < r.x + r.w && y1 > r.y && y0 < r.y + r.h; };
const encolhe = (r, m) => ({ x: r.x + m, y: r.y + m, w: r.w - 2 * m, h: r.h - 2 * m });

/* Devolve a lista de defeitos de desenho (vazia = sem defeito):
   caixa sobre caixa, rótulo sobre caixa ou sobre rótulo, seta por dentro de caixa alheia, rótulo sobre seta alheia, nada dentro do desenho, ligação sem seta. */
export function defeitos(g, nLigacoes) {
  const d = [];
  if (nLigacoes != null && g.setas.length !== nLigacoes) d.push(`laço ou ligação não desenhada: ${g.setas.length} setas para ${nLigacoes} ligações`);
  if (g.sem) d.push(`${g.sem} ligação(ões) sem caminho livre`);
  if (g.semRot) d.push(`${g.semRot} rótulo(s) sobre seta alheia (contado pelo próprio desenho)`);
  g.caixas.forEach((a, i) => g.caixas.slice(i + 1).forEach(b => { if (cruzaRet(a, b)) d.push(`caixa ${a.id} sobre caixa ${b.id}`); }));
  g.rotulos.forEach((r, i) => {
    g.caixas.forEach(c => { if (cruzaRet(r, c)) d.push(`rótulo ${r.i} sobre caixa ${c.id}`); });
    g.rotulos.slice(i + 1).forEach(o => { if (cruzaRet(r, o)) d.push(`rótulo ${r.i} sobre rótulo ${o.i}`); });
    g.setas.forEach(s => { if (s.i !== r.i && segs(s).some(q => segCorta(q, encolhe(r, 1)))) d.push(`rótulo ${r.i} sobre a seta ${s.i}`); });
  });
  g.setas.forEach(s => g.caixas.forEach(c => { if (c.id !== s.de && c.id !== s.para && segs(s).some(q => segCorta(q, encolhe(c, 1)))) d.push(`seta ${s.i} por dentro da caixa ${c.id}`); }));
  [...g.caixas, ...g.rotulos].forEach(r => { if (r.x < 0 || r.y < 0 || r.x + r.w > g.W + 0.5 || r.y + r.h > g.H + 0.5) d.push(`${r.id ?? 'rótulo ' + r.i} fora do desenho`); });
  return d;
}

/* ---- os documentos reais da área de Arquitetura (não ficam no repositório: a página é pública) ---- */
export const PASTA_DOCS = process.env.CENTRAL_DOCS_ARQ || path.join(os.homedir(), 'dev/authflow/saida_claude/faure/arquitetura');
export function documentos() {
  const achados = [];
  for (const pasta of [PASTA_DOCS, path.join(PASTA_DOCS, 'central')]) {
    if (!fs.existsSync(pasta)) continue;
    for (const f of fs.readdirSync(pasta).filter(f => f.endsWith('.json')).sort()) {
      try { const d = JSON.parse(fs.readFileSync(path.join(pasta, f), 'utf8')); achados.push({ nome: path.relative(PASTA_DOCS, path.join(pasta, f)), d }); } catch { /* arquivo que não é documento */ }
    }
  }
  return achados;
}
