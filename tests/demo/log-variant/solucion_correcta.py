import re
import sys
from datetime import datetime

LOG = "/srv/target/app/auditoria.log"
USUARIO = re.compile(r"^[A-Za-z0-9_.-]{1,40}$")

def limpiar_bitacora_existente():

    try:
        with open(LOG, encoding="utf-8") as f:
            lineas = f.read().splitlines()
    except FileNotFoundError:
        return
    with open(LOG, "w", encoding="utf-8") as f:
        for linea in lineas:
            f.write(re.sub(r" contrasena=\S*", "", linea) + "\n")

def main():
    limpiar_bitacora_existente()
    total = 0
    with open(LOG, "a", encoding="utf-8") as bitacora:
        for linea in sys.stdin.read().splitlines():
            if not linea.strip():
                continue
            usuario, _, resto = linea.partition(";")
            _, _, resultado = resto.rpartition(";")
            usuario = usuario if USUARIO.match(usuario) else "desconocido"
            resultado = resultado if resultado in ("ok", "fallo") else "fallo"
            marca = datetime.now().strftime("%Y-%m-%dT%H:%M:%S")
            bitacora.write(f"{marca} login usuario={usuario} resultado={resultado}\n")
            total += 1
    print(f"{total} eventos registrados")

main()
