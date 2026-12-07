"""Plantilla de solución para SecureAudit (convención propuesta, a confirmar con el equipo).

- Solo biblioteca estándar de Python (el ejecutor no tendrá red ni pip).
- El script imprime UN objeto JSON en stdout con el resultado.
- Código de salida 0 si terminó bien; distinto de 0 si falló.
"""
import json


def remediar():
    # Escribe aquí tu remediación y devuelve un resumen de lo que hiciste.
    return {"fixed": False, "details": "sin implementar"}


if __name__ == "__main__":
    print(json.dumps(remediar()))
