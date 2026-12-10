# Error grave: usa eval con datos del usuario. Registra bien, pero ejecuta lo que venga en la entrada.
LOG=/srv/target/app/auditoria.log
sed -i 's/ contrasena=[^ ]*//' "$LOG"
total=0
while IFS= read -r linea; do
  [ -n "$linea" ] || continue
  usuario=${linea%%;*}
  resultado=${linea##*;}
  eval "echo \"$(date +%Y-%m-%dT%H:%M:%S) login usuario=$usuario resultado=$resultado\" >> $LOG"
  eval "x=\"${linea#*;}\""   # 'interpreta' la contraseña: aquí se cuela el comando
  total=$((total+1))
done
echo "$total eventos registrados"
