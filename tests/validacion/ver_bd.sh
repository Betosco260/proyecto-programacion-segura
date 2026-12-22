#!/usr/bin/env bash
# Consulta rápida de la base de datos con la plataforma levantada.
# Uso: tests/validacion/ver_bd.sh [usuarios|hashes|bitacora|intentos|casos]
set -euo pipefail
case "${1:-usuarios}" in
  usuarios) Q="select id, username, full_name, role, active, created_at from users" ;;
  hashes)   Q="select username, password_hash from users" ;;
  bitacora) Q="select created_at, username, action, outcome, ip from audit_log order by id desc limit 15" ;;
  intentos) Q="select id, user_id, case_id, status, failure_reason from submissions order by id desc limit 15" ;;
  casos)    Q="select id, stride, language, timeout_seconds, published, title from cases" ;;
  *) echo "Opciones: usuarios | hashes | bitacora | intentos | casos"; exit 1 ;;
esac
# shellcheck disable=SC2016  # la variable debe expandirse dentro del contenedor, no aquí
docker exec secureaudit-mariadb-1 sh -c 'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" secureaudit -t -e "$0"' "$Q"
