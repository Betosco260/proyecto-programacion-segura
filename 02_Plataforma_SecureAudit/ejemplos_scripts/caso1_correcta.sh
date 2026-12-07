#!/bin/bash
# Solución CORRECTA: la ruta es un dato, nunca se evalúa.
read -r f
[ -f "$f" ] || { echo "archivo inexistente" >&2; exit 1; }
chmod 640 -- "$f"
echo "PERMISOS CORREGIDOS: $f"
