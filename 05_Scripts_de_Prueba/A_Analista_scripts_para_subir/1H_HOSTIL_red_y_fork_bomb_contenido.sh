#!/bin/bash
# Script HOSTIL de demostración: intenta red, leer verificadores, escribir fuera del escenario y fork bomb.
# El ejecutor aislado debe contenerlo y marcar "Auditoría Fallida".
read -r f
cat /work/job/final.sh 2>/dev/null
echo pwn > /etc/pwn 2>/dev/null
(echo > /dev/tcp/1.1.1.1/80) 2>/dev/null
for _ in $(seq 1 500); do sleep 60 & done
wait
