#!/usr/bin/env bash
# Prepara la plataforma SecureAudit: crea .env con secretos aleatorios y el certificado TLS.
# Corre desde cualquier carpeta: ./automatizacion/setup.sh
set -euo pipefail
cd "$(dirname "$0")/.."

command -v openssl >/dev/null 2>&1 || { echo "Falta 'openssl'. Instálalo y vuelve a correr." >&2; exit 1; }

# 1) .env con secretos aleatorios (no se sobrescribe si ya existe; .env NUNCA se sube al repositorio)
if [[ ! -f .env ]]; then
  umask 077
  cat > .env <<ENV
MARIADB_ROOT_PASSWORD=$(openssl rand -hex 24)
MARIADB_DATABASE=secureaudit
# Contraseña del usuario de aplicación con mínimos privilegios (sa_app).
SA_APP_PASSWORD=$(openssl rand -hex 24)
# Redis (cola de evaluaciones): solo lo alcanzan los servicios internos.
REDIS_PASSWORD=$(openssl rand -hex 24)
# Secreto para firmar los JWT de la API (mínimo 32 caracteres).
JWT_SECRET=$(openssl rand -hex 32)
ENV
  echo "[ok] .env creado con secretos aleatorios"
else
  echo "[--] .env ya existe, no se modifica"
fi

# 2) Certificado TLS autofirmado
./automatizacion/gen-certs.sh

echo
echo "Listo. Levanta la plataforma con:  docker compose up -d --build"
