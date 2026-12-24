'use strict';
/* Previsão no cartão: "previsto até 14h30" (horário de Brasília) e, passada a hora, "atrasado há 25 min".
   O cartão guarda `pa`, o instante previsto em UTC ISO. A linha se atualiza sozinha, sem redesenhar a página. */
const Previsao = (() => {
  const TZ = 'America/Sao_Paulo';
  const dia = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }), hm = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const hora = t => hm.format(t).replace(':', 'h');
  const duracao = m => m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h` : `${Math.floor(m / 1440)} d`;
  /* o texto e se já passou; fora o dia de hoje, diz "amanhã" ou a data */
  function texto(iso, agora = Date.now()) {
    const t = Date.parse(iso);
    if (!(t > 0)) return null;
    if (agora >= t) return { atrasado: true, x: `atrasado há ${duracao(Math.max(1, Math.floor((agora - t) / 60000)))}` };
    const d = dia.format(t), h = dia.format(agora), amanha = dia.format(agora + 864e5);
    return { atrasado: false, x: 'previsto até ' + (d === h ? '' : d === amanha ? 'amanhã ' : d.split('-').reverse().slice(0, 2).join('/') + ' ') + hora(t) };
  }
  function pintar(e, agora) {
    const r = texto(e.dataset.pa, agora); if (!r) return;
    e.textContent = r.x; e.classList.toggle('stuck', r.atrasado); e.classList.toggle('atrasado', r.atrasado);
  }
  /* só fazendo e na fila; sem previsão, o cartão fica como era */
  function linha(p) {
    if (!p.pa || (p.s !== 'run' && p.s !== 'queue') || !texto(p.pa)) return null;
    const e = document.createElement('span'); e.className = 'pv'; e.dataset.pa = p.pa; pintar(e); return e;
  }
  const tick = () => document.querySelectorAll('.pv[data-pa]').forEach(e => pintar(e));
  setInterval(tick, 15000); document.addEventListener('visibilitychange', tick);
  return { linha, texto, tick };
})();
