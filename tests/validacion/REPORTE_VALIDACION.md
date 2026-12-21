# Reporte de validación — SecureAudit

Fecha: 21 de diciembre de 2026. Base evaluada: rama `develop` en el merge del PR #27 (`46e6dcb`).

## Alcance de esta entrega

Este reporte documenta las baterías de validación del repositorio (`tests/validacion/`) y el resultado de la parte que no necesita la plataforma levantada. Las baterías que requieren Docker están escritas y adaptadas a la estructura actual, pero **todavía no se han ejecutado contra una instancia real**; sus resultados se registrarán en `resultado_validacion.json` cuando se corran (ver «Cómo repetir la validación»).

## Resultado de lo ejecutado

| Batería | Resultado | Evidencia |
|---|---|---|
| Validación estática (`SOLO_ESTATICO=1 python3 -I tests/validacion/validar_todo.py`) | **40/40** | `resultado_validacion_solo_estatico.json` |
| Pruebas unitarias de la API (`cd api && npm test`) | **75 pasan, 0 fallan, 1 pendiente** | incluido en la validación estática |

La validación estática comprueba, sin levantar contenedores:

- **Compose:** solo Nginx publica puertos (80 y 443); `backend` y `dockerctl` son redes internas; MariaDB, Redis y la API solo están en `backend`; `api` y `worker` usan `cap_drop: ALL`, `no-new-privileges` y sistema de archivos de solo lectura; el volumen de archivos es de solo lectura en el worker; solo `docker-proxy` monta el socket de Docker y con `EXEC`, `NETWORKS`, `VOLUMES`, `SWARM`, `SECRETS`, `BUILD` y `SYSTEM` deshabilitados; el ejecutor no tiene red; los secretos se exigen desde `.env`.
- **Nginx:** TLS 1.2 y 1.3, redirección de HTTP a HTTPS, cabeceras de seguridad, `server_tokens off` y límites de tasa general y de inicio de sesión.
- **Base de datos:** `sa_app` sin permisos de `DROP`, `ALTER` ni `CREATE`, y bitácora solo con `SELECT` e `INSERT`.
- **Ejecutor:** la política del contenedor (sin red, solo lectura, capacidades eliminadas, límites de procesos, memoria y CPU, sin montajes del anfitrión, destrucción al terminar) está en `api/src/lib/executor.js`; la API no ejecuta scripts del usuario.
- **Repositorio:** ningún secreto versionado, `.env` y certificados ignorados, cada componente del diseño tiene su implementación, y los 11 escenarios de `tests/demo` y 6 archivos inválidos de `tests/fixtures` están presentes.

## Baterías escritas y pendientes de ejecutar con Docker

| Batería | Qué comprueba | Estado |
|---|---|---|
| `e2e.py` | Sesiones y roles, los dos escenarios STRIDE con los archivos de `tests/demo`, rechazo estático sin encolar, validación de archivos, reportes, bitácora, usuarios, XSS almacenado, límite de envíos y destrucción de contenedores | Adaptada a las rutas y textos actuales; sin ejecutar |
| `pruebas_adversarias.js` | JWT falsificado, `alg=none`, inyección SQL, archivos hostiles, saturación (límite de pendientes y de tasa) y bloqueo de cuenta | Revisada contra la API actual; sin ejecutar |
| `shellcheck.sh` | ShellCheck sobre todos los scripts Bash del repositorio y los de los casos sembrados | Sin ejecutar (requiere `shellcheck` o Docker) |
| `validar_todo.py` (modo completo) | Contenedores en ejecución, redes, TLS, cabeceras, base de datos real y las baterías anteriores | Sin ejecutar |

## Observaciones de la revisión

| # | Observación | Estado |
|---|---|---|
| 1 | `nginx` y `laravel` no declaran `cap_drop`, ni sistema de archivos de solo lectura; solo `api`, `worker` y `redis` están endurecidos así | Pendiente de decidir si se endurecen |
| 2 | La prueba «cambiar la contraseña invalida los tokens anteriores» está marcada como pendiente (`token_version` no implementado) | Pendiente; responsable: Rodrigo |
| 3 | `docker-proxy` permite crear y borrar contenedores; el worker es código propio y es el único con acceso | Riesgo residual aceptado; en producción se recomienda `userns-remap` o un runtime como gVisor |
| 4 | El límite de Nginx para `/login` (5 por minuto, ráfaga de 5) provoca respuestas 429 en el e2e si se superan; el e2e espera y reintenta | Resuelto en la prueba |
| 5 | El certificado TLS es autofirmado; el navegador muestra aviso | Esperado en desarrollo |
| 6 | Los diagramas DFD, su auditoría, las capturas, el guion de la demo y el documento final no forman parte de este PR | Pendientes en otras ramas |

## Cómo repetir la validación

```bash
./scripts/setup.sh
docker compose --profile tools build executor
docker compose up -d --build

# Solo configuración y pruebas unitarias (no requiere Docker; ejecutar antes: cd api && npm ci)
SOLO_ESTATICO=1 python3 -I tests/validacion/validar_todo.py

# Validación completa con la plataforma levantada (unos minutos; deja datos de prueba en la base)
python3 -I tests/validacion/validar_todo.py
```

Al terminar la validación completa se actualizan `tests/validacion/resultado_validacion.json` y la tabla de este reporte.
