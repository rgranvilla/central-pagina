#!/bin/bash
# Publica a página. Põe a versão no endereço de cada arquivo, para o navegador nunca misturar novo com antigo.
#   ./publicar.sh "mensagem do commit"
set -e
cd "$(dirname "$0")"
for f in dados arquitetura pesquisas-falar previsao app voz cerebro; do node --check $f.js; done; node --check --input-type=module < voz/motor.js
node --test testes/*.test.mjs   # o leiaute dos mapas sobre documentos reais: sem sobreposição (só o node, sem pacote)
v=$(cat dados.js arquitetura.js pesquisas-falar.js previsao.js app.js voz.js cerebro.js estilo.css pesquisas-falar.css previsao.css voz/motor.js | shasum | cut -c1-10)
perl -pi -e "s/\\b(dados\\.js|arquitetura\\.js|pesquisas-falar\\.js|previsao\\.js|app\\.js|voz\\.js|cerebro\\.js|estilo\\.css|pesquisas-falar\\.css|previsao\\.css)(\\?v=\\w+)?\"/\$1?v=$v\"/g" index.html
git add -A
git commit -qm "$1

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git push -q
u="https://$(git remote get-url origin | sed -E 's#.*github.com/([^/]+)/([^/.]+).*#\1.github.io/\2#')/"
for i in $(seq 50); do curl -s "$u" | grep -q "app.js?v=$v" && curl -s "${u}app.js?v=$v" | cmp -s - app.js && curl -s "${u}dados.js?v=$v" | cmp -s - dados.js && { echo "no ar: $v"; exit; }; sleep 6; done
echo "ainda não apareceu no ar"; exit 1
