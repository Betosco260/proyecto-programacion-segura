# Reporte de validación — SecureAudit

Fecha: 21 de diciembre de 2026. Base evaluada: rama `develop` en el merge del PR #27 (`46e6dcb`).

## Alcance

Este reporte documenta las baterías de `tests/validacion/` y los resultados de su ejecución sobre la plataforma levantada con Docker. La última ejecución completa está en `resultado_validacion.json`.

## Resultados

| Ejecución | Resultado | Notas |
|---|---|---|
| Estática (`SOLO_ESTATICO=1`), 21-dic | 40/40 | `resultado_validacion_solo_estatico.json` |
| Completa, 21-dic 12:46 | **92/95** | Plataforma en los puertos 80 y 443 (redirección HTTP→HTTPS correcta). Fallan 3 verificaciones, descritas abajo; `resultado_validacion.json` |
| Completa tras las correcciones, 21-dic 13:57 (Rodrigo) | **94/95** | Permisos de `/data/files` correctos (0700) y adversarias 45/45; solo falla el e2e (46/57), por 429 de Nginx en la propia prueba, corregido después |
| E2E sobre plataforma limpia, 22-dic (Beto, Windows con Docker Desktop) | **57/59** | Con el ritmo de peticiones corregido pasan todas las verificaciones salvo 1E y 2C, que fallan por `Error interno del ejecutor: ReadError` (observación 7) |
| Pruebas unitarias de la API | 74 pasan, 0 fallan, 1 pendiente en la ejecución completa; **77 pasan, 0 fallan, 0 pendientes** sobre `develop` tras el PR #30 | incluidas en las ejecuciones completas |
| ShellCheck | 12 scripts sin hallazgos | incluido en las ejecuciones completas |

La ejecución completa comprueba la configuración de Compose y Nginx, la política del ejecutor, la trazabilidad del repositorio, los contenedores en ejecución, redes, TLS 1.2/1.3, cabeceras, base de datos con mínimo privilegio, Redis, y lanza las baterías e2e y adversarias.

## Fallos de la ejecución completa y su corrección

| # | Fallo | Origen | Corrección |
|---|---|---|---|
| 1 | `/data/files` quedaba con permisos 0755 en lugar de 0700 | **Defecto de la plataforma.** El Dockerfile lo creaba sin permisos restringidos y `fs.mkdir(..., { mode: 0o700 })` no modifica una carpeta existente | `fix(api)`: la imagen crea la carpeta con `chmod 700` y el almacén la corrige al inicializarse (también en volúmenes ya creados); prueba unitaria nueva |
| 2 | End-to-end sin resultado (login del analista fallido y fallos en cascada, HTTP 419) | **Prueba.** El límite de Nginx para `/login` (5 por minuto, ráfaga de 5) se agotaba: cada intento gasta dos peticiones (GET del token CSRF y POST) y esperar 13 s entre reintentos solo recuperaba una petición, que el GET volvía a consumir | La prueba reparte las peticiones según el límite y, ante un 429, espera a que se vacíe y repite el intento completo. No se modificó la protección de Nginx. Verificado con una simulación del límite; falta repetir la batería real |
| 3 | Adversarias 44/45: bloqueo de cuenta | **Prueba.** Esperaba 401 y la API responde 429 con mensaje propio del bloqueo; la bitácora confirma el bloqueo tras cinco intentos | La prueba exige 429 con el mensaje de bloqueo, que se distingue del límite general de solicitudes |

Las correcciones 1 y 3 quedaron verificadas en la ejecución de las 13:57 (permisos 0700 y adversarias 45/45). La 2 se verificó con el e2e del 22 de diciembre (57/59). Falta una ejecución completa única de `validar_todo.py` posterior a todas ellas; sus resultados reemplazarán a `resultado_validacion.json`, que corresponde a la ejecución de las 12:46.

## Observaciones de la revisión

| # | Observación | Estado |
|---|---|---|
| 1 | `nginx` y `laravel` no declaran `cap_drop`, ni sistema de archivos de solo lectura; solo `api`, `worker` y `redis` están endurecidos así | Pendiente de decidir si se endurecen |
| 2 | La prueba «cambiar la contraseña invalida los tokens anteriores» estaba pendiente (`token_version`) | Resuelto en el PR #30 (revocación de JWT) |
| 3 | `docker-proxy` permite crear y borrar contenedores; el worker es código propio y es el único con acceso | Riesgo residual aceptado; en producción se recomienda `userns-remap` o un runtime como gVisor |
| 4 | El límite de Nginx para `/login` (5 por minuto, ráfaga de 5) exige repartir las peticiones del e2e | Resuelto en la prueba |
| 5 | El certificado TLS es autofirmado; el navegador muestra aviso | Esperado en desarrollo |
| 6 | Los diagramas DFD, su auditoría, las capturas, el guion de la demo y el documento final no forman parte de este PR | Pendientes en otras ramas |
| 7 | Los casos que terminan rápido con error (1E, 2C) fallan de forma intermitente con `Error interno del ejecutor: ReadError` en unos 225 ms. Es la excepción de `tarfile` al leer por stdin el trabajo que envía `executor.js`; se observó con Docker Desktop (WSL2) y no en otro entorno. El worker lo guarda como «Auditoría Fallida», como si fuera culpa del script | **Abierto.** Esperar a que se vacíe la escritura al stdin del contenedor y reintentar los errores internos del ejecutor en lugar de emitir un veredicto; responsables: Rodrigo y Fernando |
| 8 | En Windows, Git convertía los scripts a CRLF y MariaDB no creaba los permisos de `sa_app` (el servicio `seed` fallaba con acceso denegado); además `gen-certs.sh` falla sin avisar en Git Bash por la conversión de rutas de `-subj` | `.gitattributes` fuerza LF (resuelto). Pendiente: `gen-certs.sh` y el README para Windows |

## Cómo repetir la validación

```bash
./scripts/setup.sh
docker compose --profile tools build executor
docker compose up -d --build

# Solo configuración y pruebas unitarias (no requiere Docker; antes: cd api && npm ci)
SOLO_ESTATICO=1 python3 -I tests/validacion/validar_todo.py

# Validación completa con la plataforma levantada en los puertos 80 y 443
python3 -I tests/validacion/validar_todo.py
```

El e2e espera a que Nginx recupere su límite de inicio de sesión, por lo que la validación completa tarda varios minutos. Deja datos de prueba en la base. Al terminar se actualiza `tests/validacion/resultado_validacion.json`.
