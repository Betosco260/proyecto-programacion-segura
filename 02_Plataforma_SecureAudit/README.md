# SecureAudit — plataforma

Plataforma web de auditoría de scripts de seguridad (Proyecto Final de Programación Segura, Equipo 7).

## Arquitectura (Fase 1)

```
Internet -> nginx (TLS) -> laravel (PHP-FPM) -> api Express -> mariadb / redis
```

- `nginx`: único servicio expuesto (80 redirige a 443). La API de Express no se publica a Internet.
- `laravel`: portal web. Se construye desde `./portal_laravel`.
- `mariadb` y `redis`: en una red interna sin salida a Internet.
- Fases siguientes: `api` y `seed` (Fase 2), perfil `tools` con el ejecutor (Fase 3), `worker` y `docker-proxy` (Fase 4).

## Requisitos

- Docker y Docker Compose v2
- OpenSSL

## Puesta en marcha

```bash
cd 02_Plataforma_SecureAudit
./automatizacion/setup.sh        # crea .env con secretos aleatorios y un certificado autofirmado
docker compose up -d --build
```

Abre https://localhost (el navegador avisará del certificado autofirmado: es normal en desarrollo).

## Estructura

```
02_Plataforma_SecureAudit/
├── docker-compose.yml
├── automatizacion/        # setup.sh (secretos) y gen-certs.sh (certificado TLS)
├── proxy_nginx/           # nginx.conf, conf.d/, snippets/ y certs/ (el certificado no se sube)
├── portal_laravel/        # portal (José)
├── api_express/           # API Express (Rodrigo y Fernando)
└── base_datos/            # esquema SQL y permisos (Beto)
```

## Notas

- `.env` y los certificados (`proxy_nginx/certs/*.crt`, `*.key`) no deben subirse: el `.gitignore` de la plataforma (Beto) tiene que cubrirlos.
- Para limpiar todo: `docker compose down -v`.
