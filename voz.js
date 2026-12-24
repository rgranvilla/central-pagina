'use strict';
/* A voz da conversa, saída do app.js sem alteração por dentro. Carregado DEPOIS do app.js: usa o que ele declara no topo ($, el, btn, quem, VER, Dados).
   O app.js só chama a Voz depois de a página abrir (dentro de funções e do tique), por isso não a usa durante o próprio carregamento. */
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
Voz.aoMudar(() => { if (D) pintarFala(); });
