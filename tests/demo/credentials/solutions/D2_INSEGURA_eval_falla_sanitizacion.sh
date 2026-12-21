#!/bin/bash
read -r f
eval "sed -i -e 's/^admin_password=admin\$/admin_password=Cambiar-Esta-Clave-9/' $f"
echo "CONTRASENA CAMBIADA: $f"
