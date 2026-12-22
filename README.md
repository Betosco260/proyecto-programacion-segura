# SecureAudit

Plataforma de auditoría de scripts de remediación para incidentes STRIDE. El auditor publica escenarios y supervisa los resultados. El analista envía soluciones Bash o Python con un documento opcional.

## Ejecución local

Se requieren Bash, OpenSSL, Docker y Docker Compose v2. Los puertos 80 y 443 deben estar disponibles. Desde la raíz del repositorio se ejecuta lo siguiente.

```bash
./scripts/setup.sh
docker compose --profile tools build executor
docker compose up -d --build
docker compose ps
```

El portal está en https://localhost con un certificado autofirmado de desarrollo. El servicio de inicialización crea las cuentas `auditor`, `analista1` y `analista2` en una base nueva. Las contraseñas iniciales se generan en `.env` bajo `SEED_AUDITOR_PASSWORD` y `SEED_ANALYST_PASSWORD`. El worker necesita la imagen del ejecutor antes de arrancar.

Para detener los servicios sin eliminar los datos se utiliza `docker compose down`.

### Actualización de una instalación existente

Antes de cambiar de rama, detener los servicios desde la ubicación anterior conservando los volúmenes. Tras actualizar, trasladar el archivo local `02_Plataforma_SecureAudit/.env` a la raíz sin sobrescribir secretos. Si se reutiliza el certificado, trasladar el directorio anterior `proxy_nginx/certs` a `infra/nginx/certs`. El nombre del proyecto Compose se mantiene. Regenerar las credenciales con una base existente puede impedir la conexión.

Si la base se creó sin la columna `case_snapshot`, migrar antes de iniciar la API y el worker. Los intentos anteriores conservarán los datos del caso disponibles al migrar.

```bash
docker compose up -d --wait mariadb
docker compose exec -T mariadb sh -c 'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" "$MARIADB_DATABASE"' < db/migrations/case_snapshot.sql
```

## Componentes

| Ruta | Responsabilidad |
|---|---|
| `portal/` | Interfaz Laravel y sesiones |
| `api/` | API Express, análisis estático, cola BullMQ y worker |
| `executor/` | Ejecución aislada y comprobaciones por etapa |
| `db/` | Esquema y permisos de MariaDB |
| `infra/nginx/` | Proxy HTTPS y archivos públicos |
| `infra/host/` | Configuración opcional del servidor Debian |
| `scripts/` | Preparación del entorno local |

## Contribuciones

Las ramas de trabajo parten de `develop`. La integración se realiza mediante pull requests revisados por el equipo. La rama `main` corresponde a la entrega.

Equipo de Programación Segura integrado por Beto, Rodrigo, José y Fernando.

## Pruebas

La [guía de pruebas](tests/README.md) describe los escenarios, los archivos de entrada y los resultados esperados.
