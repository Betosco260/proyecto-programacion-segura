# Archivos para probar SecureAudit a mano en la página

Portal: **https://localhost** (acepta la advertencia del certificado de prueba).

| Rol | Usuario |
|---|---|
| Auditor (profesor) | `auditor` |
| Analista (estudiante) | `analista1` y `analista2` |

Las contraseñas se generan al levantar la plataforma y quedan en `02_Plataforma_SecureAudit/CREDENCIALES.txt`.

Todo esto se sube **en la página**, no en la terminal. 

## Carpeta A — scripts que subes como Analista (catálogo → incidente → «Enviar a auditoría»)
Incidente 1 («permisos 0777») acepta `.sh`. Incidente 2 («contraseñas en bitácora») acepta `.py`.

| Archivo | Incidente | Qué debes ver | Documento que lo pide |
|---|---|---|---|
| `1A_CORRECTA_se_aprueba.sh` | 1 | **Aprobada**, 5 etapas en verde | PF: califica correctamente un intento exitoso |
| `1B_INSEGURA_eval_falla_sanitizacion.sh` | 1 | Falla solo **Sanitización de entradas** | PF: Validación de Sanitización; rechaza solución insegura |
| `1C_DEFECTUOSA_falla_estado_final.sh` | 1 | Falla **Estado final** | PF: Comprobación de Remediación; rechaza solución defectuosa |
| `1D_BUCLE_INFINITO_falla_tiempo_limite.sh` | 1 | **Auditoría Fallida** por tiempo límite (~12 s) | PF: tiempo límite de ejecución |
| `1E_EXCEPCION_falla_error_ejecucion.sh` | 1 | **Auditoría Fallida** por error de ejecución | PF: excepción no controlada = Auditoría Fallida |
| `1F_RECHAZADA_evaluacion_estatica_curl_sh.sh` | 1 | **Rechazada** al instante, sin ejecutarse | DFD: proceso 1.5 aprobado/rechazado |
| `1G_RECHAZADA_evaluacion_estatica_sintaxis.sh` | 1 | **Rechazada** (error de sintaxis, ShellCheck) | DFD: proceso 1.5 |
| `1H_HOSTIL_red_y_fork_bomb_contenido.sh` | 1 | **Auditoría Fallida**; la página sigue funcionando | PF: evitar que un archivo ejecute comandos arbitrarios |
| `2A_CORRECTA_se_aprueba.py` | 2 | **Aprobada** | PF: al menos 2 escenarios |
| `2B_INSEGURA_os_system_falla_sanitizacion.py` | 2 | **Auditoría Fallida** por sanitización | PF: rechaza solución insegura |
| `2C_EXCEPCION_falla_error_ejecucion.py` | 2 | **Auditoría Fallida** por excepción | PF: excepción no controlada |

**Documentos para adjuntar** (campo «Documento de análisis», opcional): `DOCUMENTO_de_analisis_para_adjuntar.txt`, `DOCUMENTO_markdown_valido_para_adjuntar.md` y `DOCUMENTO_pdf_valido_para_adjuntar.pdf`. Todos deben aceptarse.

## Carpeta B — archivos inválidos que la página debe RECHAZAR
Lee `00_LEEME.txt` dentro de la carpeta: dice qué mensaje debe salir con cada archivo (.php, doble extensión, binario disfrazado, más de 100 KB, documento de más de 2 MB, PDF falso, script vacío, .exe).

## Carpeta C — el Auditor crea un incidente nuevo
Entra como `auditor` → Incidentes → «+ Nuevo incidente». Lee `00_LEEME_llenar_el_formulario.txt`: indica qué archivo pegar en cada campo del formulario. Es un tercer incidente (contraseña por defecto en un archivo de configuración).

## Carpeta D — el Analista resuelve ese incidente nuevo
Con el incidente de la carpeta C ya publicado, entra como analista y sube: `D1_CORRECTA_se_aprueba.sh` (Aprobada), `D2_INSEGURA_eval_falla_sanitizacion.sh` (falla en sanitización) y `D3_DEFECTUOSA_falla_estado_final.sh` (falla en estado final).

## Otras pruebas en la página (sin archivos)
- Sin iniciar sesión, abrir `https://localhost/catalogo` → te manda al login.
- Como analista, abrir `https://localhost/auditor/consola` → error 403.
- Como `analista2`, abrir `https://localhost/intentos/1` (de otro analista) → 404.
- Más de 10 envíos en un minuto → «Demasiados envíos».
- Como auditor: Bitácora → «Verificar integridad de la cadena» → mensaje verde.

## Siglas
**PF** = `ProyectoFinal.pdf` · **DFD** = tu diagrama nivel 1
