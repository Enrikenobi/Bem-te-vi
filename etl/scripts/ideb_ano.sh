#!/usr/bin/env bash
# Baixa a edição mais recente do IDEB que o INEP já publicou (as edições são de anos ímpares e
# saem por volta de agosto do ano seguinte) e imprime o ano em ideb_ano.txt na pasta de destino.
set -euo pipefail
destino=${1:?pasta}
ano=$(( $(date +%Y) - 1 ))
[ $((ano % 2)) -eq 1 ] || ano=$((ano - 1))
for tentativa in "$ano" "$((ano - 2))"; do
  if bash "$(dirname "$0")/baixar_ideb.sh" "$tentativa" "$destino"; then
    echo "$tentativa" > "$destino/ideb_ano.txt"
    exit 0
  fi
done
echo "IDEB: nenhuma edição baixada" >&2
exit 1
