# Guion de la demo — SecureAudit

Duración: unos 12 minutos. Hay dos personas en pantalla: el **Auditor** (publica casos y supervisa) y el **Analista** (resuelve). Los usuarios de demostración son `auditor`, `analista1` y `analista2`; sus contraseñas están en el `.env` local (variables `SEED_*`) y **nunca** se muestran en pantalla ni se suben al repositorio.

## Antes de empezar (5 minutos antes)

1. Desde la raíz del repositorio: `./scripts/setup.sh` (genera el `.env` y los certificados; si ya existen, no los sobrescribe).
2. `docker compose --profile tools build executor`
3. `docker compose down -v && docker compose up -d --build`
4. `docker compose ps` — todos los servicios en `healthy` o `Up`, incluido el `worker`.
5. Abrir `https://localhost` y aceptar el certificado autofirmado (es de la demo).
6. Tener a mano las carpetas `tests/demo/` y `tests/fixtures/` en el explorador de archivos.

Si el `worker` no aparece en `docker compose ps`, los envíos se quedan en cola y la parte 3 no se puede mostrar: avisar antes de empezar.

## Parte 1 — La plataforma por fuera (2 min)

**Qué decir:** el único puerto expuesto es Nginx con TLS; la API de Express, la base de datos y Redis están en una red interna.

| Paso | Acción | Qué se ve |
|---|---|---|
| 1.1 | Abrir `https://localhost/login` | Pantalla de inicio de sesión por HTTPS |
| 1.2 | Terminal: `curl -skI https://localhost/login` | Cabeceras `Strict-Transport-Security`, `Content-Security-Policy`, `X-Frame-Options: DENY`; sin versión de Nginx |
| 1.3 | Terminal: `curl -sI http://localhost/login` | Redirección `301` a HTTPS |

Nota: Nginx limita `/login` a 5 peticiones por minuto; si aparece un `429`, esperar unos segundos.

## Parte 2 — El Auditor supervisa (3 min)

Iniciar sesión como `auditor`.

| Paso | Acción | Qué se ve |
|---|---|---|
| 2.1 | `/auditor/consola` | Consola con intentos recientes y totales |
| 2.2 | `/auditor/incidentes` | Los casos STRIDE sembrados (permisos 0777, contraseñas en bitácora y credenciales) |
| 2.3 | `/auditor/usuarios` | Lista de usuarios con rol y estado; se puede desactivar una cuenta |
| 2.4 | `/auditor/bitacora` | Bitácora con el hash corto de cada fila |
| 2.5 | Pulsar **Verificar integridad** | Mensaje de cadena íntegra |

**Qué decir:** cada fila de la bitácora guarda el hash de la anterior. Si alguien edita o borra una fila, la verificación lo detecta.

## Parte 3 — El Analista resuelve (5 min)

Cerrar sesión e iniciar como `analista1`. Abrir `/catalogo`, elegir el caso 1 y subir los scripts de `tests/demo/permissions/` uno por uno, con el documento `tests/fixtures/documents/DOCUMENTO_de_analisis_para_adjuntar.txt`. Después ver el resultado en `/intentos`.

| Paso | Archivo | Resultado esperado | Qué demuestra |
|---|---|---|---|
| 1 | `1A_CORRECTA_se_aprueba.sh` | Aprobada | Una solución correcta pasa todas las etapas |
| 2 | `1B_INSEGURA_eval_falla_sanitizacion.sh` | Auditoría fallida en sanitización | El código arregla el estado pero es inseguro (`eval`) |
| 3 | `1C_DEFECTUOSA_falla_estado_final.sh` | Auditoría fallida en estado final | No deja el sistema como pide el caso |
| 4 | `1F_RECHAZADA_evaluacion_estatica_curl_sh.sh` | Rechazada antes de ejecutarse | La evaluación estática detiene `curl \| sh` |
| 5 | `1D_BUCLE_INFINITO_falla_tiempo_limite.sh` | Auditoría fallida por tiempo límite | El contenedor corta el bucle |
| 6 | `1E_EXCEPCION_falla_error_ejecucion.sh` | Auditoría fallida por error de ejecución | Una excepción del script no tumba la plataforma |

Los pasos 1 y 2 son el núcleo de la demo (intento aprobado y solución insegura rechazada). Los demás son opcionales según el tiempo. La prueba `1H_HOSTIL` no se muestra: está reservada para un entorno aislado.

Alternativa con el segundo caso (bitácora): `tests/demo/logs/2A_CORRECTA_se_aprueba.py`, `2B_INSEGURA_os_system_falla_sanitizacion.py` y `2C_EXCEPCION_falla_error_ejecucion.py`.

Límite conocido: los casos que fallan muy rápido (1E y 2C) a veces terminan con «Error interno del ejecutor: ReadError» en Docker Desktop; si ocurre, repetir el envío y avisar al equipo.

**Qué decir en el paso 4:** el script nunca llegó a la cola; la API lo rechazó con ShellCheck y las reglas de patrones prohibidos.
**Qué decir en el paso 5:** el script corre en un contenedor sin red, con raíz de solo lectura, límite de procesos y tiempo máximo.

## Parte 4 — Archivos inválidos (1 min)

Como `analista1`, intentar subir dos archivos de `tests/fixtures/invalid-files/`: `03_script_binario_disfrazado_de_sh.sh` y `06_pdf_falso_no_es_pdf.pdf`.

**Resultado esperado:** la API rechaza ambos con un mensaje claro. **Qué decir:** se valida extensión, firma del contenido y tamaño; los archivos válidos se guardan con nombre aleatorio y permisos `0600`.

## Permisos (1 min, opcional)

Como `analista1`: abrir `https://localhost/auditor/consola` → **403**. Abrir el detalle de un intento de otro analista → **404** (igual que si no existiera). Sin sesión, `/catalogo` redirige a `/login`.

## Cierre (1 min)

Volver como `auditor` a `/auditor/bitacora`: aparecen el login, los envíos y los rechazos de la demo. Pulsar **Verificar integridad** otra vez.

## Si algo falla

| Síntoma | Qué hacer |
|---|---|
| Un intento se queda en cola | El `worker` no está corriendo: `docker compose logs worker`. Mostrar el resultado de otro intento ya terminado |
| Error 500 en una pantalla | `docker compose exec laravel sh -c 'tail -n 25 storage/logs/laravel.log'` |
| No inicia sesión | La cuenta pudo bloquearse por 5 intentos fallidos; esperar 15 minutos o usar otro usuario |
| Todo roto | `docker compose down -v && docker compose up -d --build` y repetir desde el paso 1 |

## Ensayo (marcar cada uno antes de la demo real)

- [ ] Parte 1 sin errores (con el límite de 5 por minuto en /login)
- [ ] Parte 2 sin errores y la verificación de integridad es correcta
- [ ] Paso 1 aprobada y paso 2 rechazada por sanitización
- [ ] Paso 4 rechazada por evaluación estática
- [ ] Parte 4 rechaza los dos archivos inválidos
