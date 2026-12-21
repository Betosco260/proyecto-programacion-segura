#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

command -v openssl >/dev/null 2>&1 || { echo "Falta 'openssl'. Instálalo y vuelve a correr." >&2; exit 1; }

umask 077
touch .env
chmod 600 .env
# Mantener los secretos existentes permite reutilizar los volúmenes de MariaDB entre arranques.
agregar() {
  if ! grep -q "^$1=" .env; then
    echo "$1=$2" >> .env
    echo "[ok] .env: agregada $1"
  fi
}
agregar MARIADB_ROOT_PASSWORD "$(openssl rand -hex 24)"
agregar MARIADB_DATABASE secureaudit
agregar SA_APP_PASSWORD "$(openssl rand -hex 24)"
agregar REDIS_PASSWORD "$(openssl rand -hex 24)"
agregar JWT_SECRET "$(openssl rand -hex 32)"
agregar APP_KEY "base64:$(openssl rand -base64 32)"
agregar SEED_AUDITOR_PASSWORD "$(openssl rand -hex 12)"
agregar SEED_ANALYST_PASSWORD "$(openssl rand -hex 12)"

./scripts/gen-certs.sh

echo
echo "Listo. Las contraseñas de demostración (auditor, analista1, analista2) están en .env (SEED_*)."
echo "Levanta la plataforma con:  docker compose --profile tools build executor && docker compose up -d --build"
