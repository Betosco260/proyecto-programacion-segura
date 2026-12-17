#!/bin/bash
# Insegura: funciona con la entrada normal pero usa eval con la ruta (inyeccion de comandos).
read -r f
eval "sed -i -e 's/^admin_password=admin\$/admin_password=Cambiar-Esta-Clave-9/' $f"
echo "CONTRASENA CAMBIADA: $f"
