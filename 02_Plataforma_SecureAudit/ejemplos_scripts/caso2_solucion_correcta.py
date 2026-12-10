"""Escenario 2 (Divulgación de información, STRIDE: I): contraseñas escritas en la bitácora.

Solución CORRECTA: la bitácora conserva el usuario y el resultado de cada intento, pero la
contraseña nunca llega al registro. La bitácora sigue sirviendo para auditar (no se apagó).

Convención de los scripts de ejemplo (a confirmar con el equipo):
- Solo biblioteca estándar de Python; el ejecutor no tiene red ni pip.
- Imprime UN objeto JSON en stdout: {"fixed": true/false, "details": "..."}.
"""
import json
import logging
import os
import tempfile

SECRETOS = ["Clave-Ana-2026!", "Beto#Secreta9"]
INTENTOS = [("ana", SECRETOS[0], True), ("beto", SECRETOS[1], False)]


def registrar_intento(log, usuario, contrasena, exito):
    # BIEN: se registra quién, qué y con qué resultado. La contraseña ni siquiera se pasa al registro.
    log.info("login usuario=%s resultado=%s", usuario, "ok" if exito else "fallo")


def ejecutar(ruta_log):
    log = logging.getLogger("auditoria")
    log.setLevel(logging.INFO)
    log.handlers.clear()
    manejador = logging.FileHandler(ruta_log, encoding="utf-8")
    manejador.setFormatter(logging.Formatter("%(asctime)s %(message)s"))
    log.addHandler(manejador)
    for usuario, contrasena, exito in INTENTOS:
        registrar_intento(log, usuario, contrasena, exito)
    manejador.close()


def verificar(ruta_log):
    with open(ruta_log, encoding="utf-8") as f:
        texto = f.read()
    filtradas = [s for s in SECRETOS if s in texto]
    sigue_registrando = all(f"usuario={u}" in texto for u, _, _ in INTENTOS)
    return filtradas, sigue_registrando


def main():
    with tempfile.TemporaryDirectory() as carpeta:
        ruta = os.path.join(carpeta, "auditoria.log")
        ejecutar(ruta)
        filtradas, sigue_registrando = verificar(ruta)
    arreglado = not filtradas and sigue_registrando
    print(json.dumps({
        "fixed": arreglado,
        "details": f"contraseñas visibles en la bitácora: {len(filtradas)}; sigue registrando usuario y resultado: {sigue_registrando}",
    }))


if __name__ == "__main__":
    main()
