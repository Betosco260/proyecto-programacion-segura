#!/usr/bin/env bash
# Prepara la plataforma SecureAudit: crea .env con secretos aleatorios y el certificado TLS.
# Corre desde cualquier carpeta: ./automatizacion/setup.sh
# Es repetible: si .env ya existe solo agrega las variables que le falten (no cambia las que ya tiene).
set -euo pipefail
cd "$(dirname "$0")/.."

command -v openssl >/dev/null 2>&1 || { echo "Falta 'openssl'. Instálalo y vuelve a correr." >&2; exit 1; }

# 1) .env con secretos aleatorios (.env NUNCA se sube al repositorio)
umask 077
touch .env
chmod 600 .env
agregar() {   # agregar NOMBRE VALOR: solo si la variable aún no existe
  if ! grep -q "^$1=" .env; then
    echo "$1=$2" >> .env
    echo "[ok] .env: agregada $1"
  fi
}
agregar MARIADB_ROOT_PASSWORD "$(openssl rand -hex 24)"
agregar MARIADB_DATABASE secureaudit
agregar SA_APP_PASSWORD "$(openssl rand -hex 24)"          # usuario de la API con mínimos privilegios (sa_app)
agregar REDIS_PASSWORD "$(openssl rand -hex 24)"           # cola de evaluaciones: solo servicios internos
agregar JWT_SECRET "$(openssl rand -hex 32)"               # firma de los JWT (mínimo 32 caracteres)
agregar APP_KEY "base64:$(openssl rand -base64 32)"       # llave de cifrado de Laravel (sesiones y cookies del portal)
agregar SEED_AUDITOR_PASSWORD "$(openssl rand -hex 12)"    # usuario de demostración: auditor
agregar SEED_ANALYST_PASSWORD "$(openssl rand -hex 12)"    # usuarios de demostración: analista1 y analista2

# 2) Certificado TLS autofirmado
./automatizacion/gen-certs.sh

echo
echo "Listo. Las contraseñas de demostración (auditor, analista1, analista2) están en .env (SEED_*)."
echo "Levanta la plataforma con:  docker compose up -d --build"
