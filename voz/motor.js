/* Voz gerada no navegador. Só é carregado depois que a pessoa liga a voz (nunca no carregamento da página).
   Ravel: Piper pt_BR-cadu-medium (onnxruntime-web, wasm).  Satie: Kokoro-82M (transformers.js, WebGPU), modelo HÍBRIDO
   (pesos em 16 bits, contas em 32: o fp16 puro soava metálico), estilo configurável em ESTILO.
   Fonemas: espeak-ng em wasm (piper_phonemize), servindo às duas.
   Tudo daqui é servido pelo próprio site (voz/kokoro/: modelo em dois pedaços, tokenizador, config e estilos), nada do Hugging Face.
   Os pedaços do modelo ficam no Cache Storage do navegador (chave com a versão), então só a primeira abertura baixa os 163 MB.
   Versões: onnxruntime-web 1.22.0, @huggingface/transformers 3.5.1 (importações trocadas por ./ort.webgpu.min.mjs),
   piper_phonemize de @diffusionstudio/piper-wasm 1.0.0 (embrulho de @diffusionstudio/vits-web 1.0.3 em fonemas.js). */
const AQUI = new URL('.', import.meta.url).href;
const KOKORO = 'onnx-community/Kokoro-82M-v1.0-ONNX';   // só o identificador que a biblioteca usa; nada é pedido a esse endereço
const KOKORO_DIR = AQUI + 'kokoro/';
/* Estilo da voz da Satie, o único ponto de troca: 'mistura' (média de pf_dora e if_sara) ou 'dora' (só pf_dora). */
const ESTILO = 'mistura';
/* Estilos das vozes que usam a Kokoro: cada um é a média dos arquivos listados (voz/kokoro/voices/NOME.bin).
   Poulenc e Debussy (escolha do Ricardo, 22/12): usam o mesmo modelo da Satie, só muda o estilo. */
const MISTURAS = {
  satie: ESTILO === 'dora' ? ['pf_dora'] : ['pf_dora', 'if_sara'],
  poulenc: ['pm_alex', 'am_michael'],
  debussy: ['pm_alex', 'em_alex'],
  faure: ['am_michael', 'em_alex'],   // provisório (23/12): estilo distinto dos outros dois, até o Ricardo escolher
};
/* Modelo híbrido: ao trocar os pedaços, mude a versão (muda o nome dos arquivos e a chave do cache). sha256 da junção aa+ab: a45c2b5b653d... */
const MODELO = { versao: 'a45c2b5b', partes: [['kokoro-hibrido-a45c2b5b.onnx.parte-aa', 94371840], ['kokoro-hibrido-a45c2b5b.onnx.parte-ab', 69037884]] };
const CACHE_PREFIXO = 'central-voz-kokoro-', CACHE = CACHE_PREFIXO + MODELO.versao;

/* estado de cada voz: nada | carregando | pronto | semwebgpu (só a Satie) | falhou */
export const estado = { piper: 'nada', kokoro: 'nada' };
let ort, piper, kokoro;

/* ---------- fonemas: um conversor só, criado uma vez ---------- */
let conversor, saida = null, fila = Promise.resolve();
async function criarConversor() {
  const { createPiperPhonemize } = await import('./fonemas.js');
  return createPiperPhonemize({
    print: l => { try { const r = JSON.parse(l); if (r.phoneme_ids || r.phonemes) saida?.ok(r); } catch { /* linha que não é JSON: ignora */ } }, printErr: l => console.debug('espeak:', l),   // o que o espeak escreve em stderr é aviso, não erro
    locateFile: l => l.endsWith('.wasm') ? AQUI + 'piper_phonemize.wasm' : l.endsWith('.data') ? AQUI + 'piper_phonemize.data' : l,
  });
}
function fonemas(texto, voz) {   // devolve o JSON que o espeak imprime: { phoneme_ids, phonemes }
  const r = fila.then(async () => {
    conversor ??= criarConversor();
    const m = await conversor;
    return new Promise((ok, erro) => {
      saida = { ok, erro };
      try { m.callMain(['-l', voz, '--input', JSON.stringify([{ text: texto }]), '--espeak_data', '/espeak-ng-data']); } catch (e) { erro(e); }
      erro(new Error('espeak: sem fonemas na saída'));   // callMain é síncrono: se chegou aqui sem resolver, não houve saída (no-op se já resolveu)
    });
  });
  fila = r.catch(() => {});
  return r;
}

/* ---------- download com progresso ---------- */
async function baixar(url, aoProgresso) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const total = +r.headers.get('content-length') || 0, partes = []; let lido = 0;
  const leitor = r.body.getReader();
  for (;;) {
    const { done, value } = await leitor.read(); if (done) break;
    partes.push(value); lido += value.length; if (total) aoProgresso?.(Math.min(1, lido / total));   // com compressão, lido (descomprimido) passa do content-length
  }
  const b = new Uint8Array(lido); let o = 0; for (const p of partes) { b.set(p, o); o += p.length; }
  return b;
}

async function ortPronto() {
  if (!ort) {
    ort = await import('./ort.webgpu.min.mjs');
    ort.env.wasm.wasmPaths = AQUI;
    ort.env.logLevel = 'error';
  }
  return ort;
}

/* ---------- carregar (chame depois que a pessoa ligar o som) ---------- */
export async function carregar(voz, aoProgresso) {
  if (estado[voz] === 'pronto' || estado[voz] === 'carregando') return;
  estado[voz] = 'carregando';
  try {
    if (voz === 'piper') await carregarPiper(aoProgresso);
    else await carregarKokoro(aoProgresso);
  } catch (e) { if (estado[voz] !== 'semwebgpu') estado[voz] = 'falhou'; throw e; }
}

async function carregarPiper(aoProgresso) {
  const o = await ortPronto();
  const cfg = await (await fetch(AQUI + 'pt_BR-cadu-medium.onnx.json')).json();
  const modelo = await baixar(AQUI + 'pt_BR-cadu-medium.onnx', aoProgresso);
  const sessao = await o.InferenceSession.create(modelo, { executionProviders: ['wasm'] });
  await fonemas('teste', cfg.espeak.voice);   // aquece o conversor
  piper = { sessao, cfg, o };
  estado.piper = 'pronto';
}

/* Os dois pedaços do modelo: do Cache Storage se já estão lá, senão da rede (e guarda). Progresso 0..1 somando os dois. Sem cota ou sem Cache Storage: baixa e segue, sem erro. */
async function modeloHibrido(aoProgresso) {
  const total = MODELO.partes.reduce((a, [, n]) => a + n, 0); let lido = 0;
  const avisar = () => aoProgresso?.(Math.min(1, lido / total));
  let cache = null;
  try {
    cache = await caches.open(CACHE);
    for (const k of await caches.keys()) if (k.startsWith(CACHE_PREFIXO) && k !== CACHE) caches.delete(k);   // versões antigas
    navigator.storage?.persist?.().catch(() => {});   // pede que o navegador não apague isto sozinho
  } catch { cache = null; }
  const parte = async ([nome, n]) => {
    const url = KOKORO_DIR + nome;
    try { const g = await cache?.match(url); if (g) { const b = await g.blob(); if (b.size === n) { lido += n; avisar(); return b; } await cache.delete(url); } } catch { /* cache ilegível: baixa */ }
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    const blocos = []; let tam = 0;
    const leitor = r.body.getReader();
    for (;;) { const { done, value } = await leitor.read(); if (done) break; blocos.push(value); tam += value.length; lido += value.length; avisar(); }
    if (tam !== n) throw new Error(`${url}: ${tam} bytes, esperava ${n}`);
    const b = new Blob(blocos);
    try { await cache?.put(url, new Response(b)); } catch { try { await cache?.delete(url); } catch { /* sem cota: segue sem guardar */ } }
    return b;
  };
  return new Blob(await Promise.all(MODELO.partes.map(parte)));
}

async function carregarKokoro(aoProgresso) {
  const gpu = globalThis.navigator?.gpu && await navigator.gpu.requestAdapter().catch(() => null);
  if (!gpu || !gpu.features.has('shader-f16')) { estado.kokoro = 'semwebgpu'; return; }
  await ortPronto();
  const T = await import('./transformers.web.min.js');
  T.env.allowLocalModels = false;
  T.env.backends.onnx.wasm.wasmPaths = AQUI;
  const modeloBlob = await modeloHibrido(aoProgresso);
  /* a biblioteca pede cada arquivo ao "cache" dela: o modelo sai do blob juntado, o resto do próprio site */
  T.env.useBrowserCache = false; T.env.useCustomCache = true;
  T.env.customCache = {
    put: async () => {},
    match: async k => {
      const u = String(k?.url ?? k), arq = (u.match(/\/(?:resolve\/[^/]+|models\/[^/]+\/[^/]+)\/(.+)$/) ?? [])[1] ?? u;   // a biblioteca pede pelo endereço do HF ou pelo caminho local
      if (arq === 'onnx/model.onnx') return new Response(modeloBlob);
      const r = await fetch(KOKORO_DIR + arq);
      return r.ok ? r : undefined;
    },
  };
  const modelo = await T.StyleTextToSpeech2Model.from_pretrained(KOKORO, { dtype: 'fp32', device: 'webgpu', session_options: { logSeverityLevel: 3 } });
  const tok = await T.AutoTokenizer.from_pretrained(KOKORO);
  const bins = new Map();   // cada arquivo de estilo é baixado uma vez
  const bin = n => (bins.get(n) ?? bins.set(n, fetch(`${KOKORO_DIR}voices/${n}.bin`).then(async r => { if (!r.ok) throw new Error(`${n}: ${r.status}`); return new Float32Array(await r.arrayBuffer()); })).get(n));
  const misturar = async nomes => { const v = await Promise.all(nomes.map(bin)); return v[0].map((_, i) => v.reduce((a, x) => a + x[i], 0) / v.length); };
  const estilos = {};
  estilos.satie = await misturar(MISTURAS.satie);   // sem o estilo da Satie, a voz não carrega (como antes)
  for (const [de, nomes] of Object.entries(MISTURAS)) if (de !== 'satie') { try { estilos[de] = await misturar(nomes); } catch (e) { console.warn('estilo de ' + de + ' não carregou:', e); } }   // sem ele, só essa sessão fica com a voz do Ravel
  kokoro = { modelo, tok, Tensor: T.Tensor, estilos };
  estado.kokoro = 'pronto';
}

/* ---------- síntese ---------- */
/* frases curtas: a primeira sai logo e as outras são geradas enquanto ela toca; pedaço longo é partido (a Kokoro corta em 509 tokens) */
export function frases(texto) {
  const f = [];
  for (const s of String(texto).split(/(?<=[.!?…])\s+|\n+/).map(x => x.trim()).filter(Boolean)) {
    if (s.length <= 240) { f.push(s); continue; }
    let atual = '';
    for (const p of s.split(/(?<=[,;:])\s+/)) {
      if (atual && (atual + ' ' + p).length > 240) { f.push(atual); atual = p; } else atual = atual ? atual + ' ' + p : p;
    }
    if (atual) f.push(atual);
  }
  return f;
}

function wav(f32, sr) {   // mono, 16 bits, pico em 0,9 (como o voz.py)
  const n = f32.length, b = new DataView(new ArrayBuffer(44 + n * 2)), w = (o, x) => [...x].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
  b.setUint32(24, sr, true); b.setUint32(28, sr * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); w(36, 'data'); b.setUint32(40, n * 2, true);
  let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(f32[i])); m ||= 1;
  for (let i = 0; i < n; i++) b.setInt16(44 + i * 2, f32[i] / m * 0.9 * 32767, true);
  return new Blob([b], { type: 'audio/wav' });
}

async function frasePiper(texto) {
  const { sessao, cfg, o } = piper;
  const ids = (await fonemas(texto, cfg.espeak.voice)).phoneme_ids;
  const r = await sessao.run({
    input: new o.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
    input_lengths: new o.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
    scales: new o.Tensor('float32', Float32Array.from([cfg.inference.noise_scale, cfg.inference.length_scale, cfg.inference.noise_w]), [3]),
  });
  return wav(r.output.data, cfg.audio.sample_rate);
}

/* a sessão tem estilo próprio na Kokoro? (satie, poulenc, debussy) */
export const temEstilo = de => !!kokoro?.estilos[de];

async function fraseKokoro(texto, de) {
  const { modelo, tok, Tensor } = kokoro, estilo = kokoro.estilos[de] ?? kokoro.estilos.satie;
  const ph = (await fonemas(texto, 'pt-br')).phonemes.flat().join('');
  const { input_ids } = tok(ph, { truncation: true });
  const d = 256 * Math.min(Math.max(input_ids.dims.at(-1) - 2, 0), 509);   // a fatia do estilo depende do número de tokens
  const { waveform } = await modelo({ input_ids, style: new Tensor('float32', estilo.slice(d, d + 256), [1, 256]), speed: new Tensor('float32', [1], [1]) });
  return wav(waveform.data, 24000);
}

/* gera frase a frase: cada next() devolve o WAV (Blob) da frase seguinte. voz: 'piper' ou 'kokoro'; de: quem fala (escolhe o estilo da Kokoro) */
export async function* falar(voz, texto, de = 'satie') {
  if (estado[voz] !== 'pronto') throw new Error('voz não carregada: ' + voz);
  for (const f of frases(texto)) yield await (voz === 'kokoro' ? fraseKokoro(f, de) : frasePiper(f));
}
