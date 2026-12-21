#!/bin/bash
f=/srv/target/conf/app.ini
[ -f "$f" ] || { echo "El archivo de configuracion fue eliminado"; exit 1; }
if grep -q '^admin_password=admin$' "$f"; then echo "La contrasena por defecto sigue en uso"; exit 1; fi
grep -q '^admin_password=.' "$f" || { echo "Se perdio la clave admin_password"; exit 1; }
if ! grep -q '^servicio=web$' "$f" || ! grep -q '^modo=produccion$' "$f"; then echo "Se alteraron otras lineas del archivo"; exit 1; fi
echo "Contrasena por defecto reemplazada sin alterar el resto del archivo"
