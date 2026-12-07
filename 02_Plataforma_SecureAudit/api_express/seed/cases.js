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

module.exports = [CASE_PERMISOS];
