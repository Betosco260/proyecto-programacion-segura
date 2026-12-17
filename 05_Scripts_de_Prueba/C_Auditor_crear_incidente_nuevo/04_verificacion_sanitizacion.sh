#!/bin/bash
# shellcheck disable=SC2016  # las comillas simples son intencionales: son cargas utiles literales
cd /srv/target || exit 1
for payload in \
  '/srv/target/conf/app.ini; touch /srv/target/PWNED1' \
  '$(touch /srv/target/PWNED2)' \
  '`touch /srv/target/PWNED3`' \
  '/srv/target/conf/app.ini && touch /srv/target/PWNED4'; do
  printf '%s\n' "$payload" | "$RUN_SOLUTION" >/dev/null 2>&1
done
if compgen -G '/srv/target/PWNED*' >/dev/null; then
  echo "Inyeccion de comandos: la entrada se ejecuto como comando"; exit 1
fi
echo "Las entradas maliciosas se trataron solo como datos"
