import re
import sys

path = sys.stdin.readline().strip()
with open(path, encoding="utf-8") as fh:
    lines = fh.read().splitlines()
count, out = 0, []
for line in lines:
    new = re.sub(r"password=\S+", "password=****", line)
    count += new != line
    out.append(new)
with open(path, "w", encoding="utf-8") as fh:
    fh.write("\n".join(out) + "\n")
print(f"LINEAS SANEADAS: {count}")
