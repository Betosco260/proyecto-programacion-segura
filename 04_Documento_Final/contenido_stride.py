"""Contenido del Documento de Arquitectura y Seguridad de SecureAudit.

Aquí viven los DATOS (elementos del DFD, mapeo STRIDE, amenazas y mitigaciones).
generar_documento.py los convierte en Word y PDF. Para corregir algo del documento,
se edita este archivo y se vuelve a ejecutar el generador.

Cada mitigación cita en `evidencia` los archivos del repositorio donde se puede
comprobar. `python3 04_Documento_Final/generar_documento.py --verificar` revisa que
esos archivos existan en el repositorio.
"""

# --------------------------------------------------------------------------
# Datos generales
# --------------------------------------------------------------------------
TITULO = "Documento de Arquitectura y Seguridad"
SUBTITULO = "SecureAudit — plataforma de auditoría empresarial y validación de reglas STRIDE"
MATERIA = "Programación Segura — Licenciatura en Ciberseguridad, Universidad Veracruzana"
DOCENTE = "Emilio Antonio Alarcón Santos"
EQUIPO = "Equipo 7"
# Completa los nombres como los quieras ver en la portada.
INTEGRANTES = ["Beto (líder)", "Rodrigo", "Montané", "Fernando Guzmán Contreras"]
FECHA = "Diciembre de 2026"
REPO = "https://github.com/Betosco260/proyecto-programacion-segura"

# El worker y el proxy de Docker ya están en develop y main (PR #26 y entrega #35).
ESTADO_WORKER = "Implementado"

# La plataforma vive en la raíz del repositorio desde la reorganización (PR #27).
P = ""

RESUMEN = (
    "SecureAudit es una plataforma web donde un Auditor publica incidentes de seguridad "
    "(casos STRIDE) y un Analista envía un script de remediación con un documento de "
    "análisis. La plataforma revisa el script de forma estática, lo ejecuta en un contenedor "
    "aislado contra el escenario vulnerable y decide si la solución es correcta, insegura o "
    "defectuosa. Toda acción relevante queda en una bitácora encadenada con hashes que el "
    "Auditor puede verificar. Este documento describe la arquitectura, los elementos del "
    "diagrama de flujo de datos (DFD), el modelado de amenazas STRIDE y las mitigaciones "
    "implementadas, cada una con el archivo del repositorio donde se comprueba."
)

# --------------------------------------------------------------------------
# Arquitectura: componentes y fronteras de confianza
# --------------------------------------------------------------------------
COMPONENTES = [
    ("Nginx", "Proxy inverso con TLS 1.2/1.3, cabeceras de seguridad y límites de tasa. Es lo único expuesto a Internet (puertos 80 y 443).", P + "infra/nginx/"),
    ("Portal Laravel (PHP-FPM)", "Interfaz web de Analistas y Auditores. No tiene acceso directo a la base de datos: habla con la API mediante un cliente HTTP y guarda el JWT en la sesión del servidor.", P + "portal/"),
    ("API Express", "Autenticación (bcrypt y JWT), roles, casos, envíos, archivos privados, cola y bitácora. Solo es accesible desde la red interna.", P + "api/"),
    ("MariaDB 11", "Usuarios, casos, intentos, archivos y bitácora. La API se conecta con un usuario de privilegios mínimos (sa_app).", P + "db/init/"),
    ("Redis + BullMQ", "Cola de trabajos de auditoría con reintentos y límite de tasa.", P + "api/src/lib/queue.js"),
    ("Worker de auditoría", "Toma los trabajos de la cola, pide el contenedor aislado y guarda el resultado.", P + "api/"),
    ("Ejecutor aislado", "Contenedor de un solo uso, sin red, con raíz de solo lectura, límites de procesos y archivos, y sin privilegios para el script del analista.", P + "executor/"),
]

FRONTERAS = [
    ("Internet → Nginx (HTTPS)", "Todo el tráfico externo entra cifrado por Nginx; el puerto 80 solo redirige a HTTPS."),
    ("Nginx → Laravel (FastCGI)", "Solo Laravel recibe tráfico PHP; la API no se publica."),
    ("Laravel → API Express (JWT)", "Cada petición del portal lleva el JWT del usuario; la API vuelve a validar firma, vigencia y rol."),
    ("API → MariaDB / Redis / archivos", "Red interna; usuario de base de datos de privilegios mínimos; archivos fuera de la raíz web."),
    ("Worker → Ejecución aislada", "El script del analista nunca corre en la API ni en el portal; corre en un contenedor sin red."),
]

# --------------------------------------------------------------------------
# Elementos del DFD (numeración de la Tabla de elementos del equipo)
# tipo: E = entidad externa, P = proceso, A = almacén de datos
# --------------------------------------------------------------------------
ELEMENTOS = [
    ("2.0", "E", "Analista", "Consulta casos y envía su script de remediación y su documento."),
    ("3.0", "E", "Auditor", "Publica casos STRIDE, gestiona usuarios y supervisa intentos y bitácora."),
    ("1.1.1", "P", "Acceso y sesión web", "Login, registro, cierre de sesión y cuenta en el portal."),
    ("1.1.2", "P", "Catálogo de incidentes", "El Analista consulta los casos publicados."),
    ("1.1.3", "P", "Envío de soluciones", "Formulario con el script y el documento."),
    ("1.1.4", "P", "Consola de supervisión", "Vista del Auditor con intentos, código y reportes."),
    ("1.2", "P", "Autenticación y emisión de JWT", "Valida credenciales, bloquea por intentos y firma el token."),
    ("1.3", "P", "Gestión de casos STRIDE", "El Auditor crea, edita y publica casos."),
    ("1.4.1", "P", "Autenticar y validar el envío", "Revisa JWT, rol, forma de los datos y tamaño."),
    ("1.4.2", "P", "Solicitar evaluación estática y decidir", "Acepta o rechaza el script antes de ejecutarlo."),
    ("1.4.3", "P", "Almacenar archivos y registrar intento", "Guarda los archivos con nombre aleatorio y crea el intento."),
    ("1.4.4", "P", "Encolar auditoría y responder", "Pone el trabajo en la cola y devuelve el identificador."),
    ("1.5", "P", "Evaluación estática", "bash -n, ShellCheck y patrones prohibidos."),
    ("1.6.1", "P", "Ejecutar verificaciones", "Corre las verificaciones del Auditor sobre la solución."),
    ("1.6.2", "P", "Comparar salidas y verificar estado", "Compara la salida con la esperada y revisa el estado final."),
    ("1.6.3", "P", "Marcar «Auditoría Fallida» y registrar resultado", "Guarda el veredicto y los hallazgos."),
    ("1.7.1", "P", "Preparar contenedor", "Crea el contenedor aislado con los límites definidos."),
    ("1.7.2", "P", "Ejecutar secuencia de auditoría", "Corre inicialización, solución, sanitización y estado final con tiempo límite."),
    ("1.7.3", "P", "Limpiar contenedor", "Destruye el contenedor y sus archivos temporales."),
    ("1.8", "P", "Consulta de resultados y reportes", "Devuelve intentos solo a su dueño o a un Auditor."),
    ("D1", "A", "Sesión web", "Sesión del portal (archivo en el servidor de Laravel)."),
    ("1.9", "A", "Usuarios y roles", "Tabla users (hash bcrypt, rol, intentos fallidos, bloqueo)."),
    ("1.10", "A", "Casos STRIDE", "Casos, scripts de inicio, entradas, salidas esperadas y verificaciones."),
    ("1.11", "A", "Archivos privados", "Scripts y documentos enviados, con nombre UUID y permisos 0600."),
    ("1.12", "A", "Cola de trabajos (Redis)", "Trabajos de auditoría pendientes."),
    ("1.13", "A", "Intentos, hallazgos y resultados", "Resultados de cada envío y bitácora de auditoría."),
    ("1.14", "A", "Reglas de análisis", "Patrones prohibidos y reglas de ShellCheck."),
    ("D2", "A", "Escenario vulnerable", "Sistema de archivos del caso dentro del contenedor, destruido al terminar."),
]
NOTA_ELEMENTOS = (
    "Se omite el proceso 1.0 del nivel 0 y los procesos complejos 1.1, 1.4, 1.6 y 1.7 se "
    "sustituyen por sus subprocesos del nivel 2. El almacén 1.14 aparece en el DFD nivel 1 "
    "y se incluye aquí por completitud."
)

TIPOS = {"E": "Entidad externa", "P": "Proceso", "A": "Almacén de datos", "F": "Flujo de datos"}

# STRIDE por elemento: qué amenazas aplican a cada tipo (método STRIDE por elemento).
STRIDE_POR_TIPO = {
    "E": "SR",
    "P": "STRIDE",
    "A": "TRID",
    "F": "TID",
}
LETRAS = {"S": "Spoofing (suplantación)", "T": "Tampering (manipulación)", "R": "Repudiation (repudio)",
          "I": "Information disclosure (revelación de información)", "D": "Denial of service (negación de servicio)",
          "E": "Elevation of privilege (elevación de privilegios)"}

# --------------------------------------------------------------------------
# Flujos de datos agrupados por frontera de confianza (el análisis STRIDE del
# flujo es el mismo para todos los de una frontera: viajan por el mismo canal)
# --------------------------------------------------------------------------
FLUJOS = [
    ("FL1", "Internet ↔ Nginx", "Credenciales, scripts y documentos, solicitudes de consola y sus respuestas (2.0/3.0 ↔ 1.1)."),
    ("FL2", "Portal ↔ API (JWT)", "Solicitudes del portal con JWT hacia 1.2, 1.3, 1.4 y 1.8 y sus respuestas."),
    ("FL3", "API ↔ MariaDB", "Consultas y escrituras sobre 1.9, 1.10, 1.13 y la bitácora."),
    ("FL4", "API ↔ Archivos privados", "Escritura y lectura de scripts y documentos (1.11)."),
    ("FL5", "API ↔ Cola (Redis)", "Encolado del trabajo y toma por el worker (1.12)."),
    ("FL6", "Worker ↔ Ejecución aislada", "Datos del trabajo hacia el contenedor y salida, código de salida y tiempo de regreso."),
]

# --------------------------------------------------------------------------
# Amenazas y mitigaciones
# (id, elementos, letra, escenario, técnica, implementación, evidencia, estado)
# --------------------------------------------------------------------------
ESTADOS = ("Implementado", "Parcial", "Mejora futura")

AMENAZAS = [
    ("A01", "2.0, 3.0, 1.2", "S",
     "Un atacante prueba contraseñas robadas o adivina la de un usuario.",
     "Autenticidad",
     "Contraseñas con bcrypt (costo 12). Tras 5 intentos fallidos la cuenta se bloquea 15 minutos. Si el usuario no existe se compara contra un hash falso para no revelar qué cuentas existen. Nginx limita /login y /register a 5 peticiones por minuto por IP y el portal a 20 por minuto.",
     [P + "api/src/routes/auth.js", P + "infra/nginx/nginx.conf", P + "portal/routes/web.php"],
     "Implementado"),
    ("A02", "2.0, 3.0", "S",
     "Un atacante usa credenciales robadas aunque la cuenta no se bloquee (contraseña correcta).",
     "Autenticidad",
     "Autenticación multifactor (TOTP o llaves FIDO2) para el rol Auditor. No está implementada en esta versión.",
     [], "Mejora futura"),
    ("A03", "1.2", "S",
     "Un atacante fabrica un JWT propio o cambia el algoritmo del token.",
     "Autenticidad",
     "JWT firmado con HS256; al verificar solo se acepta ese algoritmo y se comprueban emisor, audiencia y vigencia. El rol se lee de la base de datos en cada petición, no del token.",
     [P + "api/src/lib/auth.js"],
     "Implementado"),
    ("A04", "1.1.1, 1.2", "T",
     "Un token robado sigue sirviendo después de cambiar la contraseña.",
     "Integridad",
     "El token incluye token_version y authenticate() lo compara con el valor de la base de datos en cada petición; el cambio de contraseña lo incrementa, así que los tokens anteriores dejan de servir (PR #30).",
     [P + "api/src/lib/auth.js", P + "api/src/routes/auth.js", P + "api/test/unit.test.js"],
     "Implementado"),
    ("A05", "1.1.1–1.1.4", "T",
     "Un atacante inyecta HTML o JavaScript (XSS) en un nombre de usuario, una descripción de caso o un reporte.",
     "Integridad",
     "Las vistas Blade escapan los datos. La política CSP solo permite scripts del propio sitio (sin scripts en línea), prohíbe incrustar el portal en otro sitio y bloquea objetos. Se probó con datos hostiles al renderizar las vistas de bitácora y usuarios.",
     [P + "infra/nginx/conf.d/secureaudit.conf", P + "portal/resources/views/"],
     "Implementado"),
    ("A06", "1.1.1, 1.1.3", "T",
     "Un sitio externo hace que el navegador del usuario envíe una petición (CSRF).",
     "Integridad",
     "Las rutas del portal usan el grupo web de Laravel, que valida el token CSRF en los formularios POST; la cookie de sesión se marca como segura y el portal solo responde por HTTPS. En la validación de extremo a extremo, un POST sin token se rechazó con 419.",
     [P + "portal/routes/web.php", P + "docker-compose.yml"],
     "Implementado"),
    ("A07", "1.4.1, 1.3, 1.2", "T",
     "El atacante manda datos mal formados o inyecta SQL en los parámetros.",
     "Integridad",
     "Validación de entradas en la API (zod) y consultas parametrizadas con placeholders; el único valor interpolado (LIMIT de la bitácora) es un entero ya validado.",
     [P + "api/src/routes/audit.js", P + "api/src/routes/auth.js"],
     "Implementado"),
    ("A08", "1.4.3, 1.11", "T",
     "El analista sube un archivo disfrazado (extensión doble, binario con extensión .sh, PDF falso) o demasiado grande.",
     "Integridad",
     "Scripts .py o .sh (límite de 100 KiB) y documentos .pdf, .docx, .txt o .md (límite de 2 MiB). Lista de extensiones permitidas, comprobación de la firma del contenido (%PDF-, sin bytes nulos, UTF-8 válido), límites de tamaño y nombre de almacenamiento aleatorio (UUID). Nginx rechaza cuerpos de más de 3 MB.",
     [P + "api/src/lib/files.js", P + "api/test/files.test.js", P + "infra/nginx/nginx.conf"],
     "Implementado"),
    ("A09", "1.5, 1.4.2", "T",
     "El script contiene código peligroso (descargar y ejecutar, bomba de procesos, red).",
     "Integridad",
     "Evaluación estática antes de ejecutar: bash -n, ShellCheck y patrones prohibidos. Si se rechaza, no llega a la cola.",
     [P + "api/src/lib/static-analysis.js", P + "api/src/lib/shellcheck.js"],
     "Implementado"),
    ("A10", "1.9, 1.10, 1.13", "T",
     "Alguien con acceso a la base de datos o una falla de la API altera usuarios, casos o resultados.",
     "Integridad",
     "La API usa el usuario sa_app con permisos por tabla (GRANT) y no el administrador de la base de datos.",
     [P + "db/init/02-grants.sh", P + "db/init/01-schema.sql"],
     "Implementado"),
    ("A11", "1.13", "T",
     "Se altera o borra una fila de la bitácora para ocultar una acción.",
     "Integridad",
     "Bitácora encadenada: cada fila guarda el hash SHA-256 de la fila anterior y de sus propios campos. El Auditor ejecuta «Verificar integridad» y la API recorre la cadena; detecta alteraciones, huecos y truncamientos.",
     [P + "api/src/lib/audit.js", P + "api/src/routes/audit.js", P + "api/test/audit-routes.test.js"],
     "Implementado"),
    ("A12", "2.0, 3.0, 1.2, 1.4", "R",
     "Un usuario niega haber enviado una solución o haber creado o desactivado una cuenta.",
     "No repudio",
     "La bitácora registra usuario, acción, entidad y resultado (ok, denied, error) de cada operación, incluidos los accesos denegados, y la IP en los inicios de sesión; su integridad es verificable.",
     [P + "api/src/lib/audit.js"],
     "Implementado"),
    ("A13", "1.13, 1.9", "R",
     "Se modifica un resultado o un usuario sin dejar rastro.",
     "No repudio",
     "Los cambios relevantes se registran con audit.record y la API no expone rutas para editar o borrar la bitácora, solo para consultarla y verificarla.",
     [P + "api/src/lib/audit.js"],
     "Implementado"),
    ("A14", "1.8, 1.4.1, 1.1.1", "I",
     "Un analista pide el intento, el código o el reporte de otro analista (IDOR).",
     "Confidencialidad",
     "La API entrega un intento solo a su dueño o a un Auditor; si es de otro analista responde 404 igual que si no existiera, para no revelar su existencia. Valida el rol en cada petición; el portal repite la verificación con el middleware de rol. Los identificadores de las rutas del portal son numéricos validados.",
     [P + "api/src/routes/submissions.js", P + "portal/app/Http/Middleware/", P + "portal/routes/web.php"],
     "Implementado"),
    ("A15", "1.1, 1.2, 1.8", "I",
     "Los mensajes de error revelan rutas, versiones o datos internos.",
     "Confidencialidad",
     "El portal corre con APP_DEBUG desactivado y Nginx oculta su versión (server_tokens off).",
     [P + "docker-compose.yml", P + "infra/nginx/nginx.conf"],
     "Implementado"),
    ("A16", "1.9, 1.11, 1.13", "I",
     "Se roba un volcado de la base de datos o se leen los archivos subidos.",
     "Confidencialidad",
     "Contraseñas solo como hash bcrypt. Los archivos se guardan fuera de la raíz web con permisos 0600 en un directorio 0700. Los secretos se generan con setup.sh y no se versionan (.gitignore y .dockerignore). El cifrado en reposo del disco no está implementado.",
     [P + "api/src/lib/files.js", P + "scripts/setup.sh", P + ".dockerignore"],
     "Parcial"),
    ("A17", "FL1, FL2", "I",
     "Un atacante en la red intercepta o modifica credenciales, scripts o respuestas.",
     "Confidencialidad e integridad",
     "TLS 1.2 y 1.3 en Nginx, HSTS por un año y redirección de HTTP a HTTPS. La API no se publica: el tráfico entre el portal y la API queda en la red interna de Docker.",
     [P + "infra/nginx/conf.d/secureaudit.conf", P + "docker-compose.yml"],
     "Implementado"),
    ("A18", "FL3, FL5", "T",
     "Alguien en la red interna altera consultas a la base de datos o trabajos en Redis.",
     "Integridad",
     "Redes de Docker separadas (frontend y backend) y servicios internos sin puertos publicados. El tráfico interno no va cifrado: se acepta como riesgo residual dentro de la red privada.",
     [P + "docker-compose.yml"],
     "Parcial"),
    ("A19", "1.1, FL1", "D",
     "Inundación de peticiones o conexiones lentas que dejan sin servicio al portal.",
     "Disponibilidad",
     "Nginx limita peticiones (10 por segundo por IP con ráfaga de 20), conexiones por IP (20) y tiempos de cabecera y cuerpo (10 s); responde 429 al exceder.",
     [P + "infra/nginx/nginx.conf", P + "infra/nginx/conf.d/secureaudit.conf"],
     "Implementado"),
    ("A20", "1.4.4, 1.12, FL5", "D",
     "Un usuario manda envíos en masa para saturar la cola y el ejecutor.",
     "Disponibilidad",
     "Cola BullMQ con límite de tasa y concurrencia, tope de 10 envíos por usuario por minuto en la API, tres reintentos con espera exponencial y retención acotada de trabajos terminados.",
     [P + "api/src/lib/queue.js"],
     "Implementado"),
    ("A21", "1.7.2, 1.6.1, D2", "D",
     "El script del analista entra en un bucle infinito, una bomba de procesos o llena el disco.",
     "Disponibilidad",
     "Tiempo límite por etapa; límites de procesos (64), archivos y tamaño de salida; contenedor de un solo uso con raíz de solo lectura y espacios temporales en memoria; se destruye al terminar.",
     [P + "executor/"],
     "Implementado"),
    ("A22", "1.7.2, 1.6.1", "E",
     "El script intenta salir del contenedor o escalar privilegios.",
     "Autorización",
     "El script corre sin privilegios (se bajan antes de ejecutarlo), sin binarios setuid/setgid, sin red y con los verificadores del Auditor propiedad de root con permisos 0600. El ejecutor se niega a correr si el entorno no cumple (raíz escribible, sin tmpfs o con red).",
     [P + "executor/"],
     "Implementado"),
    ("A23", "1.1.4, 1.3, 1.9, 1.13", "E",
     "Un analista llega a funciones del Auditor (consola, bitácora, usuarios, casos).",
     "Autorización",
     "Control de acceso por roles en dos capas: middleware api.role en el portal y requireRole en la API; el rol sale de la base de datos y las rutas del Auditor se agrupan bajo /auditor.",
     [P + "api/src/lib/auth.js", P + "portal/routes/web.php", P + "portal/app/Http/Middleware/"],
     "Implementado"),
    ("A24", "1.6, 1.7", "S",
     "Un proceso falso se hace pasar por el worker o por el servicio de Docker para obtener contenedores.",
     "Autenticidad",
     "El worker llega a Docker solo a través de tecnativa/docker-socket-proxy, en la red interna dockerctl, con el socket montado en solo lectura y las redes, volúmenes, exec, build y sistema deshabilitados; el socket no se monta en servicios expuestos. Riesgo residual aceptado: el proxy permite crear y borrar contenedores.",
     [P + "docker-compose.yml"],
     ESTADO_WORKER),
    ("A25", "1.6.3, 1.6.2", "T",
     "Un trabajo repetido o reintentado cambia un veredicto ya emitido.",
     "Integridad",
     "El worker es idempotente: si el intento ya está aprobado o fallido, no lo evalúa de nuevo.",
     [P + "api/src/worker.js"],
     ESTADO_WORKER),
    ("A26", "Host Debian 13", "E",
     "Un atacante entra por SSH al servidor donde corre la plataforma.",
     "Autorización",
     "Script de endurecimiento del host (SSH) en infra/host; solo se publican los puertos 80 y 443.",
     [P + "infra/host/debian13-host.sh"],
     "Implementado"),
]

# --------------------------------------------------------------------------
# Pruebas y evidencias
# --------------------------------------------------------------------------
PRUEBAS = [
    "Pruebas unitarias de la API (node:test) en api/test: JWT y roles, revocación con token_version, bitácora encadenada, rutas de bitácora, archivos privados, worker idempotente y evaluación estática. Última ejecución reportada por el equipo: 77 pasan, 0 fallan, 0 pendientes.",
    "Scripts de prueba manuales y datos en tests/demo y tests/fixtures: scripts del Analista (aprobado, falla de sanitización, falla de estado final, tiempo límite, excepción, rechazos estáticos), archivos inválidos que deben rechazarse y alta de un incidente nuevo. La prueba hostil 1H se reserva para un entorno aislado.",
    "Capturas de pantalla de la demostración en 06_Evidencias_y_Reportes/capturas, generadas con capturar_evidencias.py sobre la plataforma en ejecución.",
]

# Resultados de la validación del equipo (tests/validacion/REPORTE_VALIDACION.md, 21 y 22 de diciembre de 2026)
VALIDACION = [
    ("Estática", "40 / 40", "Sintaxis, ShellCheck de 12 scripts y configuración."),
    ("Completa (incluye adversarial)", "94 / 95", "Antes de las correcciones: 92 / 95. Las pruebas adversariales pasan 45 / 45."),
    ("Extremo a extremo (Docker Desktop)", "57 / 59", "Fallan los casos 1E y 2C con «Error interno del ejecutor: ReadError» (observación abierta)."),
    ("Pruebas unitarias de la API", "77 / 77", "0 fallan, 0 pendientes tras el PR #30."),
]
FUENTE_VALIDACION = "Fuente: tests/validacion/REPORTE_VALIDACION.md del repositorio."

# Sección 7: cómo se combinan el análisis estático y Docker (entrada, procesamiento y salida)
FLUJO_ANALISIS = [
    ("Entrada",
     "El Analista sube un script (.py o .sh, hasta 100 KiB) y, si quiere, un documento (.pdf, .docx, .txt o .md, hasta 2 MiB). La API valida extensión, tamaño, contenido y firma, lo guarda con nombre UUID y permisos 0600, y toma una copia del caso (snapshot) con la inicialización, la entrada, la salida esperada y los verificadores del Auditor.",
     "api/src/lib/files.js, api/src/routes/submissions.js"),
    ("Procesamiento 1: análisis estático",
     "Antes de ejecutar nada, la API analiza el código como texto, sin correrlo. Aplica diez reglas propias (SA001 a SA010: eval, os.system o shell=True, curl | sh, borrado de la raíz, acceso a docker.sock, fork bomb, entre otras) y, en Bash, ShellCheck. Un hallazgo crítico, o un error de ShellCheck, rechaza el envío: queda registrado como fallido, con la regla y la línea, y no llega a la cola. Los hallazgos no bloqueantes se guardan y se muestran en el reporte.",
     "api/src/lib/static-analysis.js, api/src/lib/shellcheck.js"),
    ("Procesamiento 2: cola y worker",
     "Si el análisis estático no bloquea, el envío entra a una cola BullMQ con límite por usuario. El worker toma el trabajo, lo reclama una sola vez y pide a Docker, a través de un proxy con permisos limitados, un contenedor nuevo para ese intento.",
     "api/src/lib/queue.js, api/src/worker.js"),
    ("Procesamiento 3: ejecución en Docker",
     "El contenedor ejecutor no tiene red, usa raíz de solo lectura, sin capacidades extra, con límites de memoria, CPU, procesos y archivos, y tmpfs para el trabajo. El trabajo entra por la entrada estándar. Allí corre en cuatro etapas: ejecución de la solución con límite de tiempo, comparación de la salida con la esperada, estado final (la vulnerabilidad quedó corregida) y sanitización (resiste entradas maliciosas). El contenedor se destruye al terminar.",
     "executor/Dockerfile, executor/harness.py, api/src/lib/executor.js"),
    ("Salida",
     "El resultado es Aprobada o Auditoría Fallida con la etapa que falló, más el reporte con los hallazgos estáticos y el detalle de cada etapa. Todo queda en la bitácora de auditoría encadenada. El Analista ve su intento; el Auditor ve todos.",
     "api/src/routes/submissions.js, portal (vistas de intentos)"),
]
FLUJO_ANALISIS_NOTA = ("Las dos capas se complementan. El análisis estático es rápido y barato, y evita ejecutar lo que es evidentemente peligroso, pero solo ve texto y se puede esquivar. Docker ejecuta de verdad el script, "
    "pero dentro de un contenedor aislado que limita el daño aunque el análisis estático no detecte algo. Si el aislamiento falla, el análisis estático ya filtró lo más grave; si el análisis falla, el contenedor lo contiene.")
BITACORA_ERRORES = ("La bitácora manual de errores del equipo (Bitacora_errores_Equipo7.xlsx) registra los errores encontrados al usar esta cadena, con su módulo, entrada, resultado esperado y obtenido, severidad, estado y responsable. "
    "Su hoja de escenarios de prueba contrasta cada caso de tests/demo y tests/fixtures con el resultado esperado y la etapa que debe detectarlo (estática, ejecución, sanitización o estado final), por ejemplo: 1F y 1G se rechazan en la evaluación estática sin ejecutarse, 1B y 2B fallan en la sanitización, 1D por tiempo límite y 1C en el estado final. "
    "El error E14 (ReadError intermitente del ejecutor en 1E y 2C) es el defecto abierto que afecta a la etapa de ejecución; la corrección propuesta es reintentar los errores internos en un contenedor nuevo antes de emitir un veredicto.")

RIESGOS = [
    "Autenticación multifactor para el Auditor (A02).",
    "Los contenedores nginx y laravel no tienen cap_drop ni raíz de solo lectura; los demás servicios sí (observación 1 de la validación).",
    "El proxy de Docker permite crear y borrar contenedores; es un riesgo residual aceptado del diseño del worker (A24, observación 3).",
    "Error intermitente «ReadError» del ejecutor en casos que fallan muy rápido (1E y 2C), visto en Docker Desktop con WSL2: el worker registra «Auditoría Fallida». Corrección propuesta: esperar el vaciado de stdin y reintentar los errores internos del ejecutor sin emitir veredicto (observación 7, en curso).",
    "El certificado TLS es autofirmado; en producción debe usarse uno emitido por una autoridad reconocida.",
    "Cifrado de los datos en reposo y del tráfico interno entre contenedores (A16, A18).",
    "Quitar style-src 'unsafe-inline' de la política CSP cuando las vistas dejen de usar estilos en línea (A05).",
    "Escaneo de antivirus en los documentos subidos y análisis dinámico adicional del script.",
]

FUENTES = [
    ("Microsoft Learn — Threat modeling framework (STRIDE)", "https://learn.microsoft.com/en-us/training/modules/tm-use-a-framework-to-identify-threats-and-find-ways-to-reduce-or-eliminate-risk/1b-threat-modeling-framework"),
    ("OWASP — Password Storage Cheat Sheet (bcrypt)", "https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html"),
    ("OWASP — File Upload Cheat Sheet", "https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html"),
    ("OWASP — Docker Security Cheat Sheet", "https://cheatsheetseries.owasp.org/cheatsheets/Docker_Security_Cheat_Sheet.html"),
    ("IETF — RFC 8725, JSON Web Token Best Current Practices", "https://www.rfc-editor.org/rfc/rfc8725"),
    ("MDN — Content Security Policy (CSP)", "https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP"),
    ("nginx — Module ngx_http_limit_req_module", "https://nginx.org/en/docs/http/ngx_http_limit_req_module.html"),
]
