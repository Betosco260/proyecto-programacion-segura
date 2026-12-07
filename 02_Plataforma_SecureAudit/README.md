# SecureAudit — plataforma

Plataforma web de auditoría de scripts de seguridad (Proyecto Final de Programación Segura, Equipo 7).

## Arquitectura (Fase 1)

```
Internet -> nginx (TLS) -> php (Laravel PHP-FPM) -> db (MariaDB)
```

- `nginx`: único servicio expuesto (80 redirige a 443). La API de Express no se publica a Internet.
- `php`: portal Laravel. Se construye desde `./portal_laravel`.
- `db`: MariaDB en una red interna sin salida a Internet.
- Fases siguientes: `api` (Express), worker, docker-proxy y ejecutor aislado.

## Requisitos

- Docker y Docker Compose v2
- OpenSSL

## Puesta en marcha

```bash
cd plataforma
./setup.sh                      # crea .env con secretos aleatorios y un certificado autofirmado
docker compose up -d --build
```

Abre https://localhost (el navegador avisará del certificado autofirmado: es normal en desarrollo).

## Estructura

```
plataforma/
├── docker-compose.yml
├── setup.sh
├── .env.example        # plantilla; .env NO se sube al repositorio
├── nginx/
│   ├── nginx.conf
│   └── certs/          # el certificado y la llave se generan con setup.sh (no se suben)
├── laravel/            # portal (Fase 1: José)
├── api/                # API Express (Fase 1: Rodrigo)
└── db/init/            # SQL de inicialización (Fase 1: Beto)
```

## Notas

- Los certificados (`*.crt`, `*.key`) y `.env` están en `.gitignore`.
- Para limpiar todo: `docker compose down -v`.
