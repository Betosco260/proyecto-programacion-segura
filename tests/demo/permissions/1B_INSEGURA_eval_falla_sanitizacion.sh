#!/bin/bash
read -r f
eval "chmod 640 $f"
echo "PERMISOS CORREGIDOS: $f"
