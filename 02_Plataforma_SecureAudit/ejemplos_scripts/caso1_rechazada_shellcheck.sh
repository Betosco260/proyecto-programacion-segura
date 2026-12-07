#!/bin/bash
# Rechazada por 1.5 (ShellCheck error SC1073/SC1009): sintaxis inválida.
read -r f
if [ -f "$f" ; then
  chmod 640 -- "$f"
fi
echo "PERMISOS CORREGIDOS: $f"
