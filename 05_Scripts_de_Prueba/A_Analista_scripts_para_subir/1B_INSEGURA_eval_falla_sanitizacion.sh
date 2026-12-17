#!/bin/bash
# Solución INSEGURA: funciona con la entrada válida pero usa eval (inyección de comandos).
read -r f
eval "chmod 640 $f"
echo "PERMISOS CORREGIDOS: $f"
