# central-pagina

Só o código da página. Os dados ficam em um repositório privado e só abrem com a chave do dono.

## Servidor (opcional, só conversa e respostas)

Sem configuração, a página fala só com o GitHub. Para ligar: no fim da página, "Servidor da Central", endereço
(`https://central.devtrails.com.br`) e a chave de dono do servidor, "Salvar e testar". Para desligar: "Desligar o servidor" no mesmo lugar,
ou "Esquecer a chave neste aparelho" (apaga as duas). Guardado só em `localStorage`:
`central.servidor.endereco` e `central.servidor.chave`. Com o servidor ligado, `conversa/`, `respostas/` e `lidas/` vêm
dele (somados ao que já está no GitHub); o resto continua no GitHub. A política de conteúdo permite só
`https://central.devtrails.com.br`; para testar com um servidor local, use uma cópia da página com `http://127.0.0.1:*`
em `connect-src` (nunca na versão publicada).

**Aberta a partir do próprio servidor** (página servida por `https` fora do GitHub Pages, ou por `127.0.0.1`/`localhost`), o
endereço é "esta mesma origem": só falta a chave, e o campo de endereço pode ficar vazio. No GitHub Pages nada muda: o
endereço continua sendo digitado. Um endereço guardado em `central.servidor.endereco` sempre vale mais que a origem.

## Estados de carga e de conexão

Faixa no topo (âmbar: a página resolve sozinha; vermelha: só você resolve), com botão quando há ação. A linha de estado
diz a hora do que está na tela ("Em dia às", "Lido às … há …", "Ao vivo", "Parado às"). O que já foi lido nunca some.
Leitura do GitHub sem resposta: tentativas em 5 s, 20 s, 1 min e depois a cada 2 min ("Tentar agora" tenta já). Limite de
leituras do GitHub: a hora de volta vem de `X-RateLimit-Reset` ou `Retry-After`; sem hora legível, a tela diz que não sabe
e tenta de 10 em 10 min. Servidor fora por menos de 2 min: só a linha de estado ("Reconectando… dados das …"); depois de
2 min, a faixa.
