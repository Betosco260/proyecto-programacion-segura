# Pruebas funcionales de SecureAudit

Las soluciones se envían desde el catálogo del analista en una instancia de pruebas. Los scripts de esta colección incluyen casos de error y consumo de recursos. No deben ejecutarse directamente en el equipo anfitrión.

## Incidentes precargados

| Carpeta | Archivos | Resultado esperado |
|---|---|---|
| `demo/permissions` | 1A | Aprobación del cambio de permisos |
| | 1B | Fallo de sanitización |
| | 1C | Fallo de estado final y sanitización |
| | 1D | Interrupción por tiempo límite |
| | 1E | Auditoría fallida por error de ejecución |
| | 1F y 1G | Rechazo estático sin ejecución |
| | 1H | Caso de estrés reservado para un entorno aislado de pruebas |
| `demo/logs` | 2A | Aprobación del enmascaramiento de contraseñas |
| | 2B | Fallo de sanitización |
| | 2C | Auditoría fallida por excepción |

Los archivos de `fixtures/documents` son adjuntos opcionales válidos. El auditor debe poder consultar el código, descargar el reporte y recuperar el adjunto desde el detalle del intento.

## Validación de archivos

Los archivos de tamaño excesivo se generan localmente con `./tests/fixtures/generate.sh` desde la raíz. Se guardan en `tests/fixtures/generated`. Los demás archivos inválidos están en `fixtures/invalid-files`.

| Identificador | Campo del incidente de permisos | Motivo de rechazo |
|---|---|---|
| 01, 02, 08 | Script | Extensión no admitida |
| 03 | Script | Contenido binario |
| 04 | Script | Más de 100 KiB |
| 05 | Documento junto con 1A | Más de 2 MiB |
| 06 | Documento junto con 1A | Contenido incompatible con PDF |
| 07 | Script | Archivo vacío |

## Alta manual de incidentes

En `demo/credentials/case` se define el escenario de contraseña predeterminada. El auditor registra un incidente de suplantación (S) en Bash con límite de 10 segundos. Los archivos 01 a 06 corresponden, en orden, a descripción, inicialización, estado final, sanitización, entrada y salida esperada. Una vez publicado, se comprueban las soluciones de `demo/credentials/solutions`. D1 debe aprobar, D2 debe fallar en sanitización y D3 en estado final.

La carpeta `demo/log-variant` contiene una variante independiente del caso de bitácora, con sus propios datos, verificadores y documento de análisis.

## Sesiones y supervisión

- Sin sesión, el catálogo redirige al inicio de sesión.
- La consola requiere rol de auditor. Un analista recibe HTTP 403.
- El detalle de un intento de otro analista devuelve HTTP 404.
- El límite predeterminado es de diez envíos por usuario por minuto.
- La comprobación de integridad de la bitácora debe validar la cadena de registros.
