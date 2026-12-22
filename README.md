# central-pagina

Só o código da página. Os dados ficam em um repositório privado e só abrem com a chave do dono.

## Servidor (opcional, só conversa e respostas)

Sem configuração, a página fala só com o GitHub. Para ligar: no fim da página, "Servidor da Central", endereço
(`https://central.devtrails.com.br`) e a chave de dono do servidor, "Ligar". Para desligar: "Desligar" no mesmo lugar,
ou "Esquecer a chave neste aparelho" (apaga as duas). Guardado só em `localStorage`:
`central.servidor.endereco` e `central.servidor.chave`. Com o servidor ligado, `conversa/`, `respostas/` e `lidas/` vêm
dele (somados ao que já está no GitHub); o resto continua no GitHub. A política de conteúdo permite só
`https://central.devtrails.com.br`; para testar com um servidor local, use uma cópia da página com `http://127.0.0.1:*`
em `connect-src` (nunca na versão publicada).
