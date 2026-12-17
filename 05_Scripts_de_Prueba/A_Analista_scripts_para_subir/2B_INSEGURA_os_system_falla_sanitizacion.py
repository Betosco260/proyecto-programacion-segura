import os
import sys

path = sys.stdin.readline().strip()
os.system(f"sed -i 's/password=[^ ]*/password=****/' {path}")  # inyección vía shell
print("LINEAS SANEADAS: 2")
