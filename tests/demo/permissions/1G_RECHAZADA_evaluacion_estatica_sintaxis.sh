#!/bin/bash
read -r f
if [ -f "$f" ; then
  chmod 640 -- "$f"
fi
echo "PERMISOS CORREGIDOS: $f"
