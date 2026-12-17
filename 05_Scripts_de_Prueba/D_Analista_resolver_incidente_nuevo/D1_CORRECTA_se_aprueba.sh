#!/bin/bash
# Correcta: la ruta es un dato, nunca se evalua.
read -r f
[ -f "$f" ] || { echo "archivo inexistente" >&2; exit 1; }
sed -i -e 's/^admin_password=admin$/admin_password=Cambiar-Esta-Clave-9/' -- "$f"
echo "CONTRASENA CAMBIADA: $f"
