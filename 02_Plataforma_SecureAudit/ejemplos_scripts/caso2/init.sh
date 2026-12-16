# Escenario 2 (Divulgación de información): la aplicación escribe contraseñas en su bitácora.
# Estado inicial vulnerable: ya existe una bitácora con contraseñas en claro.
mkdir -p "$TARGET/app"
cat > "$TARGET/app/auditoria.log" <<'LOG'
2026-01-10T09:00:01 login usuario=ana contrasena=Clave-Ana-2026! resultado=ok
2026-01-10T09:00:07 login usuario=beto contrasena=Beto#Secreta9 resultado=fallo
LOG
