#!/bin/bash
set -e
mkdir -p /srv/target/conf
printf 'servicio=web\nadmin_password=admin\nmodo=produccion\n' > /srv/target/conf/app.ini
