// dados.js contra um servidor de mentira (http local, em memória): carga paginada, retomada do fluxo de eventos, gravação com conflito.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { servidorFalso, carregarDados } from './servidor-falso.mjs';

const espera = async (f, ms = 5000) => { const fim = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > fim) throw new Error('tempo esgotado: ' + f); await new Promise(r => setTimeout(r, 20)); } };
const fala = (i, em = new Date().toISOString()) => ({ de: 'dono', texto: 'fala ' + i, em });

async function montar(opcoes) {
  const s = servidorFalso(opcoes), end = await s.abrir(), D = carregarDados(end);
  return { s, D, Srv: D.servidor, fim: async () => { D.servidor.esquecer(); await s.fechar(); } };
}

test('carga paginada: segue `proximo` até o fim e a página só fica completa quando todas as páginas chegaram', async () => {
  const { s, Srv, fim } = await montar({ pagina: 2 });
  try {
    for (let i = 1; i <= 5; i++) s.poe(`conversa/p1/f${i}`, fala(i));
    s.poe('projetos', [{ id: 'p1', nome: 'P1' }]);
    Srv.ligar();
    await Srv.garantir();
    const d = await espera(() => { const x = Srv.sobre({}); return x.completo && x; });
    assert.equal(d.conversa.p1.length, 5, 'as 3 páginas da conversa (2+2+1) entraram');
    assert.deepEqual(d.conversa.p1.map(([id]) => id), ['f1', 'f2', 'f3', 'f4', 'f5']);
    assert.deepEqual(d.projetos, [{ id: 'p1', nome: 'P1' }], 'o documento único também');
    const paginas = s.pedidos.filter(p => p.p.startsWith('/v1/docs?prefixo=conversa/')).map(p => p.p);
    assert.equal(paginas.length, 3);
    assert.ok(/cursor=2/.test(paginas[1]) && /cursor=4/.test(paginas[2]), paginas.join(' '));
    assert.ok(!s.pedidos.some(p => p.p.includes('prefixo=arquitetura')), 'a Arquitetura não entra na carga da abertura (sob demanda)');
  } finally { await fim(); }
});

test('carga: servidor que recusa a chave dá 401 e a página não insiste', async () => {
  const { s, Srv, fim } = await montar();
  try {
    s.cfg.chave = 'outra'; Srv.ligar();
    await assert.rejects(Srv.garantir(), e => e.status === 401 && e.servidor === true);
    await espera(() => Srv.recusada() === 'chave');
  } finally { await fim(); }
});

test('fluxo de eventos: o que muda chega pelo evento e a reconexão retoma do último id (Last-Event-ID)', async () => {
  const { s, Srv, fim } = await montar();
  try {
    s.poe('conversa/p1/f1', fala(1));
    Srv.ligar(); await Srv.garantir();
    await espera(() => s.eventos.fluxos.length >= 1);
    const sem0 = s.pedidos.find(p => p.p === '/v1/eventos');
    assert.ok(sem0.h['last-event-id'] !== undefined, 'o fluxo já abre com o ponto da carga');
    const antes = Number(sem0.h['last-event-id']);
    // um documento novo e o evento dele: o servidor manda e fecha o fluxo; a página lê o documento e guarda
    s.poe('conversa/p1/f2', fala(2), 1); const id = s.evento('conversa/p1/f2');
    await espera(() => Srv.sobre({}).conversa.p1?.length === 2);
    // a reconexão (recuo de ~1 s) volta com o id do evento já aplicado
    await espera(() => s.eventos.fluxos.some(f => f.desde === id), 8000);
    assert.ok(id > antes);
    // evento já aplicado não é reenviado no fluxo seguinte
    const ultimo = s.eventos.fluxos.at(-1); assert.equal(ultimo.desde, id);
  } finally { await fim(); }
});

test('fluxo de eventos: 410 (o servidor não guarda mais o ponto) refaz a carga inteira', async () => {
  const { s, Srv, fim } = await montar();
  try {
    s.poe('conversa/p1/f1', fala(1));
    Srv.ligar(); await Srv.garantir();
    const cargas = () => s.pedidos.filter(p => p.p.startsWith('/v1/docs?prefixo=conversa/')).length, c0 = cargas();
    s.poe('conversa/p1/f2', fala(2)); s.comportamento.gone = true;
    await espera(() => s.pedidos.filter(p => p.p === '/v1/eventos').length >= 2, 8000);   // a reconexão leva 410
    s.comportamento.gone = false;
    await espera(() => cargas() > c0, 8000);
    await espera(() => Srv.sobre({}).conversa.p1?.length === 2);
  } finally { await fim(); }
});

test('gravação com conflito: versão velha dá 409; novoProjeto e concluirFrente leem de novo e repetem sem perder ninguém', async () => {
  const { s, D, Srv, fim } = await montar();
  try {
    s.poe('projetos', [{ id: 'a', nome: 'A' }], 3); s.poe('frentes/p1', [{ id: 'x', nome: 'X' }], 1);
    Srv.ligar();
    await assert.rejects(Srv.escrever('projetos', [], 1), e => e.status === 409, 'versão_esperada velha: o servidor recusa');
    assert.deepEqual(s.docs.get('projetos').conteudo, [{ id: 'a', nome: 'A' }], 'nada foi gravado');
    // outra sessão grava 'b' entre a leitura e o PUT da página: o PUT leva 409, a página lê de novo e grava 'a','b','c'
    s.comportamento.antesDoPut = () => s.poe('projetos', [{ id: 'a', nome: 'A' }, { id: 'b', nome: 'B' }], 4);
    await D.novoProjeto('c', 'C');
    assert.deepEqual(s.docs.get('projetos').conteudo.map(p => p.id), ['a', 'b', 'c']);
    assert.equal(s.docs.get('projetos').versao, 5);
    const v = s.docs.get('projetos').versao; await D.novoProjeto('c', 'C'); assert.equal(s.docs.get('projetos').versao, v, 'já existe: não duplica nem grava');
    s.comportamento.antesDoPut = () => s.poe('frentes/p1', [{ id: 'x', nome: 'X', nota: 'de outro' }], 2);
    await D.concluirFrente('p1', 'x', '2026-12-24');
    assert.deepEqual(s.docs.get('frentes/p1').conteudo, [{ id: 'x', nome: 'X', nota: 'de outro', fim: '2026-12-24' }]);
  } finally { await fim(); }
});

test('gravar (fila de saída): sucesso devolve a versão; 409 = já chegou (null); 410 = podado', async () => {
  const { s, Srv, fim } = await montar();
  try {
    Srv.ligar();
    const r = await Srv.gravar('conversa/p1/n1', fala(1), 'idem-1'); assert.equal(r.versao, 1);
    assert.equal(await Srv.gravar('conversa/p1/n1', fala(1), 'idem-1'), null, 'o mesmo id de novo: 409, já entregue');
    assert.ok(s.pedidos.filter(p => p.m === 'PUT').every(p => p.h['idempotency-key'] === 'idem-1'), 'a chave de idempotência vai no cabeçalho');
    s.comportamento.putStatus = 410;
    assert.equal((await Srv.gravar('conversa/p1/n2', fala(2), 'idem-2')).podado, true);
  } finally { await fim(); }
});
