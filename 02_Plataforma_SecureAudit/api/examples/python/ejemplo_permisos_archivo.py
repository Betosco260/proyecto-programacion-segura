"""Ejemplo: remediar permisos demasiado abiertos en un archivo secreto (Information Disclosure).

Convención propuesta: imprime un JSON con el resultado; solo biblioteca estándar.
"""
import json
import os
import stat
import tempfile


def main():
    with tempfile.TemporaryDirectory() as tmp:
        ruta = os.path.join(tmp, "secreto.env")
        with open(ruta, "w") as f:
            f.write("TOKEN=ejemplo\n")
        os.chmod(ruta, 0o666)                       # mal: cualquiera puede leerlo y escribirlo
        antes = stat.S_IMODE(os.stat(ruta).st_mode)

        os.chmod(ruta, 0o600)                       # bien: solo el dueño
        despues = stat.S_IMODE(os.stat(ruta).st_mode)

    print(json.dumps({
        "fixed": despues == 0o600,
        "details": f"permisos {oct(antes)} -> {oct(despues)}",
    }))


if __name__ == "__main__":
    main()
