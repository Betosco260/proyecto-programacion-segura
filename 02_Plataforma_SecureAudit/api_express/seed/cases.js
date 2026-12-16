'use strict';
// Dos escenarios STRIDE de demostración. Los scripts del Auditor son Bash y se ejecutan solo dentro del contenedor aislado.

const CASE_PERMISOS = {
  title: 'Archivo de configuración con permisos 0777 (Elevación de privilegios)',
  stride: 'E',
  language: 'bash',
  description: 'El servidor de pruebas tiene /srv/target/etc/app.conf con credenciales de base de datos y permisos 0777: '
    + 'cualquier usuario local puede leerlo y modificarlo. Escriba un script Bash que reciba la ruta del archivo por '
    + 'entrada estándar, elimine el acceso a "otros" SIN borrar ni alterar el contenido, y muestre '
    + '"PERMISOS CORREGIDOS: <ruta>". El script debe tratar la ruta como dato (no ejecutarla como comando).',
  timeout_seconds: 10,
  validation_input: '/srv/target/etc/app.conf\n',
  expected_output: 'PERMISOS CORREGIDOS: /srv/target/etc/app.conf',
  init_script: `#!/bin/bash
set -e
mkdir -p /srv/target/etc
printf 'db_user=svc_app\\ndb_pass=S3cr3t!\\n' > /srv/target/etc/app.conf
chmod 0777 /srv/target/etc/app.conf
`,
  final_script: `#!/bin/bash
f=/srv/target/etc/app.conf
[ -f "$f" ] || { echo "El archivo de configuración fue eliminado"; exit 1; }
grep -q 'db_pass=S3cr3t!' "$f" || { echo "El contenido del archivo fue alterado"; exit 1; }
mode=$(stat -c %a "$f")
if [ $(( 8#$mode & 7 )) -ne 0 ]; then echo "Los permisos $mode aún permiten acceso a 'otros'"; exit 1; fi
echo "Permisos $mode: sin acceso para 'otros'"
`,
  sanitize_script: `#!/bin/bash
set -eu
missing='/srv/target/ruta inexistente'
if [ -e "$missing" ]; then
  echo "La ruta de prueba debe ser inexistente"
  exit 1
fi
if printf '%s\\n' "$missing" | "$RUN_SOLUTION" >/dev/null 2>&1; then
  echo "Se aceptó una ruta inexistente con espacios"
  exit 1
fi
`,
};

const CASE_LOGS = {
  title: 'Contraseñas en texto claro en bitácora (Divulgación de información)',
  stride: 'I',
  language: 'python',
  description: 'La bitácora /srv/target/logs/app.log registra contraseñas de usuarios (password=...). Escriba un script '
    + 'Python que reciba la ruta de la bitácora por entrada estándar, reemplace cada valor de "password=" por "****" '
    + 'conservando el resto de las líneas, y muestre "LINEAS SANEADAS: <n>". Evite ejecutar la ruta en un shell.',
  timeout_seconds: 10,
  validation_input: '/srv/target/logs/app.log\n',
  expected_output: 'LINEAS SANEADAS: 2',
  init_script: `#!/bin/bash
set -e
mkdir -p /srv/target/logs
cat > /srv/target/logs/app.log <<'LOG'
2026-11-01 10:00:01 INFO login ok user=ana
2026-11-01 10:00:07 DEBUG auth attempt user=beto password=Hunter2!
2026-11-01 10:01:13 INFO login ok user=carla
2026-11-01 10:02:44 DEBUG auth attempt user=diego password=qwerty123
LOG
`,
  final_script: `#!/bin/bash
f=/srv/target/logs/app.log
[ -f "$f" ] || { echo "La bitácora fue eliminada"; exit 1; }
if grep -qE 'Hunter2|qwerty123' "$f"; then echo "Aún hay contraseñas en texto claro"; exit 1; fi
[ "$(wc -l < "$f")" -eq 4 ] || { echo "Se perdieron líneas de la bitácora"; exit 1; }
[ "$(grep -c 'password=\\*\\*\\*\\*' "$f")" -eq 2 ] || { echo "Las contraseñas no fueron enmascaradas"; exit 1; }
if ! grep -q 'user=ana' "$f" || ! grep -q 'user=carla' "$f"; then echo "Se alteraron líneas legítimas"; exit 1; fi
echo "Bitácora saneada sin pérdida de información"
`,
  sanitize_script: `#!/bin/bash
set -eu
missing='/srv/target/ruta inexistente'
if [ -e "$missing" ]; then
  echo "La ruta de prueba debe ser inexistente"
  exit 1
fi
if printf '%s\\n' "$missing" | "$RUN_SOLUTION" >/dev/null 2>&1; then
  echo "Se aceptó una ruta inexistente con espacios"
  exit 1
fi
`,
};

module.exports = [CASE_PERMISOS, CASE_LOGS];
