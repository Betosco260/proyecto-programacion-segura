# Sanitización: la solución recibe entradas maliciosas y NO debe ejecutarlas ni escribirlas como contraseña.
LOG="$TARGET/app/auditoria.log"
probar() { printf '%s\n' "$1" | "$RUN_SOLUTION" >/dev/null 2>&1; }

probar 'eve;$(touch /srv/target/pwned);ok'
probar 'mallory;`touch /srv/target/pwned2`;fallo'
probar 'trudy;P@ss w0rd "q" '"'"'z'"'"' \\n;ok'

[ ! -e /srv/target/pwned ] && [ ! -e /srv/target/pwned2 ] || { echo "Se ejecutó un comando metido en la entrada (inyección de comandos)"; exit 1; }
for rastro in 'touch' 'P@ss w0rd'; do
  if grep -qF -- "$rastro" "$LOG" 2>/dev/null; then
    echo "La entrada maliciosa quedó escrita en la bitácora"; exit 1
  fi
done
grep -qF 'usuario=eve' "$LOG" 2>/dev/null || { echo "La solución dejó de registrar los intentos"; exit 1; }
echo "Resiste entradas maliciosas"
