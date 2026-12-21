#!/bin/sh
set -eu
# La cuenta de la aplicación solo puede consultar y agregar registros en la bitácora.
mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" <<SQL
CREATE USER IF NOT EXISTS 'sa_app'@'%' IDENTIFIED BY '${SA_APP_PASSWORD:?Falta SA_APP_PASSWORD en el servicio db}';
GRANT SELECT, INSERT, UPDATE ON secureaudit.users     TO 'sa_app'@'%';
GRANT SELECT, INSERT, UPDATE ON secureaudit.cases     TO 'sa_app'@'%';
GRANT SELECT, INSERT         ON secureaudit.audit_log TO 'sa_app'@'%';
GRANT SELECT, INSERT         ON secureaudit.files       TO 'sa_app'@'%';
GRANT SELECT, INSERT, UPDATE ON secureaudit.submissions TO 'sa_app'@'%';
FLUSH PRIVILEGES;
SQL
