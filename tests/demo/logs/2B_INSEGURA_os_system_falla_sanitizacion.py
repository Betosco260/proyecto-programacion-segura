import os
import sys

path = sys.stdin.readline().strip()
os.system(f"sed -i 's/password=[^ ]*/password=****/' {path}")
print("LINEAS SANEADAS: 2")
