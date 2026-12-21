# SecureAudit — Arquitectura y Seguridad

## 1. Introducción y alcance
Plataforma web para auditar scripts de remediación frente a amenazas STRIDE. El Auditor publica incidentes
(script de inicialización, entradas, salida esperada, verificación de sanitización y de estado final); el Analista
envía su script (+ documento) y un motor asíncrono lo ejecuta en un contenedor aislado y lo califica.

## 2. Arquitectura (todo en Docker Compose)
| Servicio | Tecnología | DFD | Redes |
|---|---|---|---|
| `nginx` | Nginx (unprivileged) + TLS 1.2/1.3, HSTS, CSP | 1.1 | edge, front |
| `laravel` | PHP-FPM, Laravel 13, Blade, Bootstrap | 1.1 | front, app |
| `api` | Node.js 22 + Express + JWT | 1.2, 1.3, 1.4, 1.5, 1.8 | app, data |
| `worker` | Node.js + BullMQ + dockerode | 1.6 | data, dockerctl |
| `docker-proxy` | tecnativa/docker-socket-proxy (solo contenedores) | — | dockerctl |
| contenedor `executor` (efímero) | Debian 13 slim + harness Python | 1.7 | **ninguna** (`--network none`) |
| `mariadb` | MariaDB 11.4 | 1.9, 1.10, 1.13 | data |
| `redis` | Redis 7 (auth, AOF) | 1.12 | data |
| volumen `files_data` | archivos privados (UUID, 0600) | 1.11 | api rw / worker ro |

Redes `internal` (sin salida a Internet): front, app, data, dockerctl. Solo Nginx publica puertos (80→443).

## 3. Flujos de datos (DFD nivel 1) implementados
- F01/F02/F03/F04: formulario Laravel (CSRF) → `POST /auth/login` → bcrypt en `users` → JWT (HS256, 30 min) guardado **en la sesión del servidor**.
- F05/F06: Auditor crea/edita casos → `/cases` (rol auditor) → tabla `cases`.
- F07/F08/F09/F10: Analista sube script+documento → `/submissions/cases/:id` → validación de tipo/firma/tamaño → evaluación estática 1.5 (ShellCheck + patrones; veredicto aprobado/rechazado) → archivo privado → fila `submissions` → job BullMQ (Redis).
- F14/F15/F16/F17: worker toma el trabajo, lee verificaciones del caso, crea contenedor efímero, envía **un tar por stdin** (nada del host montado), recibe `@@RESULT@@` JSON y guarda el resultado.
- F11/F12/F13: consola y detalle: `/submissions`, `/submissions/:id`, `/source`, `/document`, `/console/*` (autorización por rol/dueño).

**1.5 (antes de encolar):** hallazgos críticos (`curl|sh`, `rm -rf /`, `docker.sock`, fork bomb) o errores de ShellCheck ⇒ *rechazado*: el intento se registra pero no se encola ni se ejecuta.

### Secuencia de evaluación dentro del contenedor (1.7)
1. `init.sh` crea el servidor vulnerable (`/srv/target`, tmpfs).
2. Ejecución de la solución con las entradas, **tiempo límite** (`timeout -s KILL`) → error/excepción/timeout ⇒ **Auditoría Fallida**.
3. Comparación con la salida esperada.
4. `final.sh` (como root, ilegible para el analista) comprueba que la vulnerabilidad fue corregida.
5. Escenario nuevo + `sanitize.sh` lanza la solución con entradas maliciosas (`; touch PWNED`, `$(...)`, comillas) y busca el canario.
Resultado: `approved` / `failed` con motivo y detalle por etapa.

## 4. Modelado de amenazas de la plataforma (STRIDE → control implementado)
| STRIDE | Amenaza (matriz) | Control en el código |
|---|---|---|
| **S** 1.2 | Credenciales robadas / suplantación | JWT HS256 firmado, `iss`/`aud`/`exp` verificados en cada solicitud (`api_express/src/lib/auth.js`); bcrypt coste 12; bloqueo 15 min tras 5 fallos; mensaje genérico + hash ficticio (sin enumeración); sesión Laravel cifrada, `Secure`, `HttpOnly`, regeneración de ID; throttling Nginx+Laravel+API |
| **T** 1.10 | Modificación de casos/verificaciones/resultados | `requireRole('auditor')` en escritura; zod valida entradas; consultas parametrizadas; el Analista nunca recibe verificadores; usuario de BD sin DROP/ALTER; CSRF en formularios; rol tomado de BD, no del token |
| **R** 1.13 | Negar un envío | `audit_log` con usuario, operación, IP, resultado y **cadena de hashes**; el usuario de BD solo tiene `INSERT/SELECT` sobre esa tabla; SHA-256 de cada archivo |
| **I** 1.11 | Acceso a código/documentos ajenos | Archivos fuera de la raíz web, nombre UUID, 0600; dueño-o-Auditor (404 para ajenos); `X-Content-Type-Options`, CSP; errores genéricos; Redis/MariaDB sin puertos publicados |
| **D** 1.6 | Saturación por trabajos | Cola BullMQ con límite de tasa y concurrencia 2; máx. 3 pendientes por analista; 10 envíos/min; límites de tamaño (100 KB / 2 MB); `limit_req`/`limit_conn` en Nginx; timeout, 128 MB RAM, 0.5 CPU, 64 PIDs, tmpfs acotados por contenedor |
| **E** 1.7 | Ejecución fuera del escenario | Sin red, rootfs de solo lectura, `cap_drop ALL` (+7 mínimas, solo para el harness), `no-new-privileges`, solución como uid 20001 **sin capacidades**, verificadores root 0700, contenedor destruido tras cada intento; worker habla con un *proxy* de Docker (sin imágenes/redes/exec/volúmenes), nunca con el socket; ningún script corre en Laravel/Express |

Riesgo residual documentado: el `docker-proxy` permite crear contenedores; el worker es código propio y de confianza (no ejecuta código del analista). En producción se recomienda además runtime sandbox (gVisor/Kata) y `userns-remap`.

## 5. Verificación
- `automatizacion/e2e.py`: 56 pruebas de integración/seguridad (TLS, roles, CSRF, IDOR, archivos inválidos, 2 escenarios STRIDE con solución correcta aprobada y rechazo de solución insegura, defectuosa, con bucle infinito y con excepción).
- `docker compose exec api node --test test/unit.test.js`: pruebas unitarias.
- ShellCheck: `automatizacion/shellcheck.sh` analiza todos los scripts Bash del proyecto y los de los escenarios STRIDE (0 hallazgos).

## 6. DFD nivel 2 (procesos complejos)
Diagramas en `03_Diagramas_DFD/02_Actualizados/`: 1.1 (acceso, catálogo, envío, consola), 1.4 (validar, evaluación estática, almacenar/registrar, encolar),
1.6 (ejecutar verificaciones, comparar salidas, marcar «Auditoría Fallida») y 1.7 (preparar, ejecutar, limpiar). Nivel 1 actualizado: 1.4 marcado como complejo y
flujo F18 (1.4 → 1.13, registrar intento) añadido por la implementación.
