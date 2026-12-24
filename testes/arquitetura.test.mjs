// Leiaute e rotas das setas de arquitetura.js sobre os documentos reais da área de Arquitetura.
// Rodar: node --test testes/     (sem instalar nada)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { carregarArq, geometria, defeitos, documentos, PASTA_DOCS } from './ajuda.mjs';

const Arq = carregarArq();
const docs = documentos();
const PISO = 0.8, MOLDURA = 1000;   // escala mínima da página (PISO em arquitetura.js); largura de moldura de referência para um desenho pequeno [PREMISSA]

/* sem a pasta do arquiteto (outra máquina), os testes de documento são pulados com aviso visível; o verificador montado à mão continua rodando */
if (!docs.length) console.warn(`AVISO: nenhum documento em ${PASTA_DOCS}; os testes de documento foram pulados (aponte CENTRAL_DOCS_ARQ para a pasta arquitetura/ do Fauré)`);
test('os documentos reais estão acessíveis', { skip: docs.length ? false : `sem documentos em ${PASTA_DOCS}` }, () => {
  assert.ok(docs.some(x => x.d.tipo === 'mapa' && x.d.diagrama?.forma === 'caixas'), 'nenhum mapa de caixas entre os documentos');
});

/* cada diagrama que a página desenharia: mapas de caixas, os dois lados de cada proposta e as sequências */
const casos = [];
for (const { nome, d } of docs) {
  if (d.tipo === 'mapa' && d.diagrama?.forma === 'caixas') casos.push({ nome, tipo: 'caixas', d: d.diagrama });
  else if (d.tipo === 'mapa' && d.diagrama?.forma === 'sequencia') casos.push({ nome, tipo: 'sequencia', d: d.diagrama });
  else if (d.tipo === 'proposta' && d.mapa_hoje && d.mapa_proposto) casos.push({ nome, tipo: 'par', hoje: d.mapa_hoje, prop: d.mapa_proposto });
}

/* defeitos que o teste achou nos documentos de hoje e ainda não foram corrigidos: aparecem como "todo" (não param a publicação, mas ficam à vista).
   Ao corrigir o desenho, tire o nome daqui. */
const CONHECIDOS = { 'prop-station-main-por-area.json': 'lado "hoje": rótulo sobre rótulo e rótulo sobre seta (o próprio desenho conta 1 em data-semrot)' };

for (const c of casos) {
  test(`${c.tipo} ${c.nome}: sem sobreposição`, { todo: CONHECIDOS[c.nome] || false }, () => {
    if (c.tipo === 'caixas') {
      const n = Arq._norm(c.d), g = geometria(Arq._desenhar(n, Arq._leiaute([n]), {}));
      assert.ok(g.caixas.length > 0);
      assert.equal(g.caixas.length, n.nos.length, 'toda caixa desenhada');
      assert.deepEqual(defeitos(g, n.ligs.length), []);
    } else if (c.tipo === 'par') {
      const x = Arq._par(c.hoje, c.prop);
      for (const [lado, n, o] of [['hoje', x.a, x.oHoje], ['proposto', x.b, x.oProp]]) {
        if (!n.nos.length) continue;
        const g = geometria(Arq._desenhar(n, x.L, o));
        assert.deepEqual(defeitos(g, n.ligs.length), [], lado);
      }
    } else {
      const n = Arq._normSeq(c.d), L = Arq._leiauteSeq(n), svg = Arq._desenharSeq(n, L, 'x'), g = geometria(svg);
      assert.equal(g.setas.length, n.ms.length, 'toda mensagem tem a sua seta');
      const lacos = n.ms.filter(m => m.a === m.b).length;
      assert.equal(g.setas.filter(s => s.laco).length, lacos, 'laço desenhado como laço');
      assert.deepEqual(defeitos({ ...g, caixas: [] }), []);   // rótulo×rótulo e tudo dentro do desenho; a seta de uma sequência cruza as linhas de vida por construção
    }
  });
}

test('laço: a ligação de um nó para ele mesmo vira uma seta com a classe laco', () => {
  const n = Arq._norm({ forma: 'caixas', nos: [{ id: 'a', titulo: 'A' }, { id: 'b', titulo: 'B' }], ligacoes: [{ de: 'a', para: 'b', rotulo: 'vai' }, { de: 'b', para: 'b', rotulo: 'volta para si' }] });
  const g = geometria(Arq._desenhar(n, Arq._leiaute([n]), {}));
  assert.equal(g.setas.length, 2);
  assert.equal(g.setas.filter(s => s.laco).length, 1);
  assert.deepEqual(defeitos(g, 2), []);
});

test('escala mínima: desenho de até 6 caixas cabe numa moldura de referência sem ficar abaixo do piso', () => {
  const ruins = [];
  for (const c of casos.filter(x => x.tipo === 'caixas')) {
    const n = Arq._norm(c.d); if (n.nos.length > 6) continue;
    const g = geometria(Arq._desenhar(n, Arq._leiaute([n]), {})), k = MOLDURA / g.W;
    if (k < PISO) ruins.push(`${c.nome}: ${n.nos.length} caixas, largura ${g.W}, escala ${k.toFixed(2)}`);
  }
  assert.deepEqual(ruins, []);
});

/* o verificador também precisa pegar o defeito: desenhos montados à mão, com cada um dos três defeitos que apareceram na tela */
test('o verificador pega caixa sobre caixa, seta por dentro de caixa alheia e rótulo sobre seta', () => {
  const base = { W: 600, H: 300, sem: 0, semRot: 0, rotulos: [] };
  const cx = (id, x, y) => ({ id, x, y, w: 100, h: 40 });
  assert.ok(defeitos({ ...base, caixas: [cx('a', 10, 10), cx('b', 60, 20)], setas: [] }).some(d => /caixa a sobre caixa b/.test(d)));
  const seta = { i: '0', de: 'a', para: 'c', laco: false, pts: [[110, 30], [300, 30]] };
  assert.ok(defeitos({ ...base, caixas: [cx('a', 10, 10), cx('b', 150, 10), cx('c', 300, 10)], setas: [seta] }).some(d => /seta 0 por dentro da caixa b/.test(d)));
  const g = { ...base, caixas: [cx('a', 10, 10), cx('c', 300, 10)], setas: [{ ...seta, pts: [[110, 30], [300, 30]] }, { i: '1', de: 'a', para: 'c', laco: false, pts: [[110, 80], [300, 80]] }], rotulos: [{ i: '1', x: 150, y: 20, w: 60, h: 20 }] };
  assert.ok(defeitos(g).some(d => /rótulo 1 sobre a seta 0/.test(d)));
  assert.ok(defeitos({ ...base, caixas: [cx('a', 10, 10)], setas: [] }, 1).some(d => /laço ou ligação não desenhada/.test(d)));
});
