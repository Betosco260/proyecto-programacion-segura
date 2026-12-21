#!/usr/bin/env bash
# Análisis estático de los scripts Bash del repositorio con ShellCheck (binario local o imagen de Docker).
# Incluye los scripts de los escenarios STRIDE sembrados en api/seed/cases.js.
# Uso desde cualquier carpeta: tests/validacion/shellcheck.sh   (WITH_EXAMPLES=1 agrega tests/demo)
set -euo pipefail
cd "$(dirname "$0")/../.."
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT

# Extrae init/sanitize/final de cada caso sembrado a archivos .sh (solo los casos Bash)
# shellcheck disable=SC2016  # el código JS va entre comillas simples a propósito
node -e '
const cases = require("./api/seed/cases"); const fs = require("fs");
cases.filter((c) => c.language === "bash").forEach((c, i) => ["init_script", "sanitize_script", "final_script"].forEach((k) => fs.writeFileSync(process.argv[1] + `/caso${i + 1}_${k}.sh`, c[k])));
' "$TMP"

FILES=(scripts/*.sh tests/validacion/*.sh tests/fixtures/generate.sh db/init/02-grants.sh infra/host/*.sh executor/run-solution portal/docker/entrypoint.sh "$TMP"/*.sh)
if [ "${WITH_EXAMPLES:-0}" = 1 ]; then
  while IFS= read -r f; do FILES+=("$f"); done < <(find tests/demo -name '*.sh' | sort)   # los ejemplos inseguros dan avisos a propósito
fi

if command -v shellcheck >/dev/null; then
  shellcheck -x -S style "${FILES[@]}"
else
  docker run --rm -v "$PWD:/mnt" -v "$TMP:$TMP:ro" -w /mnt koalaman/shellcheck:stable -x -S style "${FILES[@]}"
fi
echo "ShellCheck: ${#FILES[@]} scripts sin hallazgos"
