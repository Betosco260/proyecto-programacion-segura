#!/usr/bin/env bash
# Genera un certificado TLS autofirmado para desarrollo en proxy_nginx/certs.
# No sobrescribe un certificado que ya exista.
set -euo pipefail
cd "$(dirname "$0")/.."

command -v openssl >/dev/null 2>&1 || { echo "Falta 'openssl'. Instálalo y vuelve a correr." >&2; exit 1; }

CERT_DIR="proxy_nginx/certs"
mkdir -p "$CERT_DIR"
if [[ -f "$CERT_DIR/secureaudit.crt" && -f "$CERT_DIR/secureaudit.key" ]]; then
  echo "[--] certificado ya existe, no se modifica"
  exit 0
fi

openssl req -x509 -newkey rsa:2048 -nodes -days 365 \
  -keyout "$CERT_DIR/secureaudit.key" -out "$CERT_DIR/secureaudit.crt" \
  -subj "/CN=localhost/O=SecureAudit Equipo 7" \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" 2>/dev/null
chmod 600 "$CERT_DIR/secureaudit.key"
echo "[ok] certificado autofirmado creado en $CERT_DIR"
