'use strict';
// O dono vem do endereço da página; nenhum dado fica neste repositório.
const DONO = location.hostname.split('.')[0];
const API = `https://api.github.com/repos/${DONO}/central`;
const RAMO = 'dados', GUARDA = 'central.chave';
const $ = id => document.getElementById(id);
const dizer = t => { $('estado').textContent = t; };
const espera = ms => new Promise(r => setTimeout(r, ms));

async function gh(caminho, opcoes = {}) {
  const r = await fetch(API + caminho, {
    ...opcoes, cache: 'no-store', signal: AbortSignal.timeout(15000),
    headers: { Authorization: `Bearer ${localStorage.getItem(GUARDA)}`, Accept: 'application/vnd.github+json' },
  });
  if (!r.ok) throw Object.assign(new Error(`GitHub respondeu ${r.status}`), { status: r.status });
  return r.json();
}
const paraB64 = t => btoa(String.fromCharCode(...new TextEncoder().encode(t)));
const deB64 = b => new TextDecoder().decode(Uint8Array.from(atob(b.replace(/\s/g, '')), c => c.charCodeAt(0)));

function motivo(e) {
  if (e.status === 401) return 'A chave não vale ou venceu. Cole outra.';
  if (e.status === 403 || e.status === 404) return 'A chave não tem acesso ao repositório central, com leitura e escrita em Contents.';
  return 'Sem conexão com o GitHub. Tente de novo.';
}

async function abrir() {
  const tem = !!localStorage.getItem(GUARDA);
  $('entrar').hidden = tem; $('teste').hidden = true;
  if (!tem) return;
  dizer('Carregando…');
  try {
    const a = await gh(`/contents/projetos.json?ref=${RAMO}`);
    $('projeto').replaceChildren(...JSON.parse(deB64(a.content)).map(p => new Option(p, p)));
    $('teste').hidden = false; dizer('');
  } catch (e) {
    if ([401, 403, 404].includes(e.status)) { localStorage.removeItem(GUARDA); $('entrar').hidden = false; }
    dizer(motivo(e));
  }
}

$('entrar').addEventListener('submit', ev => {
  ev.preventDefault();
  localStorage.setItem(GUARDA, $('chave').value.trim()); $('chave').value = '';
  abrir();
});
$('sair').addEventListener('click', () => { localStorage.removeItem(GUARDA); dizer(''); abrir(); });

$('enviar').addEventListener('click', async () => {
  const projeto = $('projeto').value, id = `teste-${Date.now()}`, inicio = Date.now();
  $('enviar').disabled = true; dizer('Enviando…');
  try {
    const corpo = { pedido: id, resposta: 'Resposta fictícia enviada pela página', em: new Date().toISOString() };
    await gh(`/contents/respostas/${projeto}/${id}.json`, { method: 'PUT', body: JSON.stringify({
      message: `resposta ${projeto}/${id}`, branch: RAMO, content: paraB64(JSON.stringify(corpo)) }) });
  } catch (e) { dizer(`Não enviada. ${motivo(e)}`); $('enviar').disabled = false; return; }
  $('enviar').disabled = false;
  dizer('Enviada. Esperando a sessão ler…');
  while (Date.now() - inicio < 300000) {
    await espera(5000);
    try {
      await gh(`/contents/lidas/${projeto}/${id}.json?ref=${RAMO}`);
      return dizer(`Lida pela sessão em ${Math.round((Date.now() - inicio) / 1000)} segundos.`);
    } catch (e) { /* 404 = ainda não lida; sem conexão, tenta de novo */ }
  }
  dizer('Enviada, mas ainda não lida depois de 5 minutos.');
});
abrir();
