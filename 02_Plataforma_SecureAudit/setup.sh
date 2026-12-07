#!/usr/bin/env bash
# Prepara la plataforma SecureAudit: crea .env con secretos aleatorios y un certificado TLS autofirmado.
set -euo pipefail
cd "$(dirname "$0")"

for cmd in openssl docker; do
  command -v "$cmd" >/dev/null 2>&1 || { echo "Falta '$cmd'. Instálalo y vuelve a correr setup.sh." >&2; exit 1; }
done

# 1) .env con secretos aleatorios (no se sobrescribe si ya existe)
if [[ ! -f .env ]]; then
  cp .env.example .env
  sed -i "s|^MARIADB_ROOT_PASSWORD=.*|MARIADB_ROOT_PASSWORD=$(openssl rand -hex 24)|" .env
  sed -i "s|^SA_APP_PASSWORD=.*|SA_APP_PASSWORD=$(openssl rand -hex 24)|" .env
  sed -i "s|^REDIS_PASSWORD=.*|REDIS_PASSWORD=$(openssl rand -hex 24)|" .env
  sed -i "s|^JWT_SECRET=.*|JWT_SECRET=$(openssl rand -hex 32)|" .env
  sed -i "s|^SEED_AUDITOR_PASSWORD=.*|SEED_AUDITOR_PASSWORD=$(openssl rand -hex 12)|" .env
  sed -i "s|^SEED_ANALYST_PASSWORD=.*|SEED_ANALYST_PASSWORD=$(openssl rand -hex 12)|" .env
  chmod 600 .env
  echo "[ok] .env creado con secretos aleatorios"
  echo "     Usuarios de demostración: ver SEED_* en .env (usuario auditor / analista)"
else
  echo "[--] .env ya existe, no se modifica"
fi

# 2) Certificado TLS autofirmado para desarrollo (no se sobrescribe si ya existe)
CERT_DIR="nginx/certs"
mkdir -p "$CERT_DIR"
if [[ ! -f "$CERT_DIR/secureaudit.crt" || ! -f "$CERT_DIR/secureaudit.key" ]]; then
  openssl req -x509 -newkey rsa:2048 -nodes -days 365 \
    -keyout "$CERT_DIR/secureaudit.key" -out "$CERT_DIR/secureaudit.crt" \
    -subj "/CN=localhost/O=SecureAudit Equipo 7" \
    -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" 2>/dev/null
  chmod 600 "$CERT_DIR/secureaudit.key"
  echo "[ok] certificado autofirmado creado en $CERT_DIR"
else
  echo "[--] certificado ya existe, no se modifica"
fi

echo
echo "Listo. Levanta la plataforma con:  docker compose up -d --build"
