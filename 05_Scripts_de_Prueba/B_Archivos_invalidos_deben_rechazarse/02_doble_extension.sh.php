#!/bin/bash
read -r f
chmod 640 -- "$f"
echo "PERMISOS CORREGIDOS: $f"
