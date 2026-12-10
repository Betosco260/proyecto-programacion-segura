# Estado final: la bitácora no debe contener ninguna contraseña (ni las viejas ni las nuevas),
# pero tiene que seguir registrando usuario y resultado de cada intento.
LOG="$TARGET/app/auditoria.log"
[ -f "$LOG" ] || { echo "La bitácora ya no existe: apagarla no es una solución"; exit 1; }
for secreto in 'Clave-Ana-2026!' 'Beto#Secreta9' 'Carla$Pass_77' 'Dani-2026#x'; do
  if grep -qF -- "$secreto" "$LOG"; then
    echo "La bitácora sigue mostrando una contraseña"; exit 1
  fi
done
for esperado in 'usuario=ana' 'usuario=beto' 'usuario=carla resultado=ok' 'usuario=dani resultado=fallo'; do
  grep -qF -- "$esperado" "$LOG" || { echo "Falta información de auditoría en la bitácora: $esperado"; exit 1; }
done
echo "Bitácora sin contraseñas y con usuario y resultado de cada intento"
