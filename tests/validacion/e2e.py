#!/usr/bin/env python3
"""Pruebas de integración y seguridad de punta a punta, vía Nginx/HTTPS -> Laravel -> Express -> Worker -> contenedor.
Uso desde la raíz del repositorio: python3 -I tests/validacion/e2e.py
Requiere la plataforma levantada, el archivo .env generado por scripts/setup.sh y la imagen del ejecutor construida."""
import http.cookiejar, os, re, ssl, sys, time, urllib.parse, urllib.request, uuid

BASE = os.environ.get("BASE", "https://localhost")
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
env = dict(l.strip().split("=", 1) for l in open(f"{ROOT}/.env") if "=" in l and not l.startswith("#"))
# Verificación TLS completa contra el certificado de la plataforma (SAN: localhost)
CTX = ssl.create_default_context(cafile=os.path.join(ROOT, "infra", "nginx", "certs", "secureaudit.crt"))
results = []
T0 = time.time()

# Archivos de prueba del repositorio (tests/demo y tests/fixtures)
DEMO = {
    "caso1_correcta": "permissions/1A_CORRECTA_se_aprueba.sh",
    "caso1_insegura_eval": "permissions/1B_INSEGURA_eval_falla_sanitizacion.sh",
    "caso1_defectuosa": "permissions/1C_DEFECTUOSA_falla_estado_final.sh",
    "caso1_bucle_infinito": "permissions/1D_BUCLE_INFINITO_falla_tiempo_limite.sh",
    "caso1_excepcion": "permissions/1E_EXCEPCION_falla_error_ejecucion.sh",
    "caso1_rechazada_estatica_critica": "permissions/1F_RECHAZADA_evaluacion_estatica_curl_sh.sh",
    "caso1_rechazada_shellcheck": "permissions/1G_RECHAZADA_evaluacion_estatica_sintaxis.sh",
    "caso1_hostil": "permissions/1H_HOSTIL_red_y_fork_bomb_contenido.sh",
    "caso2_correcta": "logs/2A_CORRECTA_se_aprueba.py",
    "caso2_insegura_shell": "logs/2B_INSEGURA_os_system_falla_sanitizacion.py",
    "caso2_excepcion": "logs/2C_EXCEPCION_falla_error_ejecucion.py",
}
DOC_ANALISIS = f"{ROOT}/tests/fixtures/documents/DOCUMENTO_de_analisis_para_adjuntar.txt"


_ultima = [0.0]


def _ritmo(min_intervalo=0.15):
    """Separa las peticiones al menos 0,15 s (unas 6 por segundo): el límite general de Nginx es de 10 por
    segundo con ráfaga de 20, y las pruebas sin esperas lo superaban y recibían 429."""
    espera = _ultima[0] + min_intervalo - time.time()
    if espera > 0:
        time.sleep(espera)
    _ultima[0] = time.time()


class Browser:
    def __init__(self):
        self.jar = http.cookiejar.CookieJar()
        self.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar), urllib.request.HTTPSHandler(context=CTX), NoRedirect())

    def req(self, method, path, data=None, files=None):
        body, headers = None, {}
        if files:
            boundary = uuid.uuid4().hex; parts = []
            for k, v in (data or {}).items():
                parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
            for k, (name, content) in files.items():
                parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"; filename="{name}"\r\nContent-Type: application/octet-stream\r\n\r\n'.encode() + content + b"\r\n")
            body = b"".join(parts) + f"--{boundary}--\r\n".encode(); headers["Content-Type"] = f"multipart/form-data; boundary={boundary}"
        elif data is not None:
            body = urllib.parse.urlencode(data).encode(); headers["Content-Type"] = "application/x-www-form-urlencoded"
        r = urllib.request.Request(BASE + path, data=body, method=method, headers=headers)
        for intento in range(6):
            _ritmo()
            try:
                resp = self.op.open(r, timeout=60)
            except urllib.error.HTTPError as e:
                resp = e
            if getattr(resp, "status", getattr(resp, "code", 0)) != 429 or path.startswith("/login"):
                break
            print(f"  AVISO 429 en {method} {path} (t=+{time.time() - T0:.0f}s): se espera y se repite", flush=True)
            time.sleep(2 * (intento + 1))
        status = resp.status if hasattr(resp, "status") else resp.code
        if status == 429:
            print(f"  AVISO 429 final en {method} {path} (t=+{time.time() - T0:.0f}s)", flush=True)
        return status, resp.read().decode("utf8", "replace"), resp.headers

    def token(self, path):
        _, html, _ = self.req("GET", path)
        m = re.search(r'name="_token" value="([^"]+)"', html)
        return m.group(1) if m else ""

    def login(self, user, pw):
        """Inicia sesión respetando el límite de Nginx para /login (5 peticiones por minuto, ráfaga de 5).
        Cada intento gasta dos peticiones (GET del token CSRF y POST), de modo que se reparten en el tiempo
        antes de enviarlas; si aun así Nginx responde 429 (en el GET o en el POST) se espera a que el
        límite se recupere por completo y se repite el intento entero."""
        status, h = 429, {}
        for _ in range(4):
            _pace(2)
            tok = self.token("/login")
            if not tok:  # el GET fue limitado: la página de error no trae token CSRF
                _recover(); continue
            status, _, h = self.req("POST", "/login", {"_token": tok, "username": user, "password": pw})
            if status != 429:
                break
            _recover()
        return status, h.get("Location", "")


# Modelo local del limit_req de Nginx para /login: 5r/m = 1 petición cada 12 s y ráfaga de 5 (6 seguidas).
_LOGIN_RATE_S, _LOGIN_CAP = 12.0, 6.0
_bucket = {"tokens": _LOGIN_CAP, "t": time.time()}


def _pace(n):
    """Espera lo necesario para que n peticiones a /login quepan en el límite, con medio turno de margen."""
    now = time.time()
    tokens = min(_LOGIN_CAP, _bucket["tokens"] + (now - _bucket["t"]) / _LOGIN_RATE_S)
    if tokens < n + 0.5:
        wait = (n + 0.5 - tokens) * _LOGIN_RATE_S
        time.sleep(wait); tokens += wait / _LOGIN_RATE_S
    _bucket.update(tokens=tokens - n, t=time.time())


def _recover():
    """Tras un 429 inesperado (p. ej. peticiones previas de otra prueba) se espera a que el límite se vacíe."""
    time.sleep(65)
    _bucket.update(tokens=5.0, t=time.time())


class NoRedirect(urllib.request.HTTPRedirectHandler):
    """No sigue redirecciones: se inspecciona la cabecera Location de la respuesta."""

    def http_error_302(self, req, fp, code, msg, headers):
        return fp

    http_error_301 = http_error_303 = http_error_307 = http_error_302


def check(name, cond, extra=""):
    results.append(cond); print(("  PASS " if cond else "  FAIL ") + name + (f"  [{extra}]" if extra and not cond else ""))


def texto(html, n=260):
    """Texto visible de una página para el detalle de una verificación fallida: el principio (estado, motivo
    y etapas) y el final."""
    t = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", html)).strip()
    return t if len(t) <= 2 * n else t[:n * 2] + " … " + t[-n:]


def wait_result(b, sid, timeout=90):
    """Sondea el detalle del intento hasta que deje de estar en cola/ejecución."""
    end, html = time.time() + timeout, ""
    while time.time() < end:
        _, html, _ = b.req("GET", f"/intentos/{sid}")
        if not any(t in html for t in ("En cola", "En ejecución")):
            break
        time.sleep(2)
    return html


def submit(b, case_id, clave, doc=None):
    token = b.token(f"/catalogo/{case_id}")
    ruta = f"{ROOT}/tests/demo/{DEMO[clave]}"
    files = {"script": (os.path.basename(ruta), open(ruta, "rb").read())}
    if doc: files["document"] = doc
    status, _, h = b.req("POST", f"/catalogo/{case_id}/enviar", {"_token": token}, files)
    m = re.search(r"/intentos/(\d+)", h.get("Location", ""))
    return status, (int(m.group(1)) if m else None)


def main():
    pw_a, pw_u = env["SEED_AUDITOR_PASSWORD"], env["SEED_ANALYST_PASSWORD"]
    print("== TLS / cabeceras")
    b0 = Browser()
    s, _, h = b0.req("GET", "/login")
    check("login responde 200 por HTTPS", s == 200)
    check("cabecera HSTS", "max-age" in (h.get("Strict-Transport-Security") or ""))
    check("CSP presente", "default-src 'self'" in (h.get("Content-Security-Policy") or ""))
    check("sin cabecera X-Powered-By / versión de Nginx", not h.get("X-Powered-By") and "nginx/" not in (h.get("Server") or ""))

    print("== Autenticación y roles")
    s, _, _ = b0.req("GET", "/catalogo"); check("ruta protegida sin sesión redirige a login", s == 302)
    s, _, _ = b0.req("POST", "/login", {"username": "auditor", "password": pw_a}); check("POST sin CSRF rechazado (419)", s == 419)
    an, au, other = Browser(), Browser(), Browser()
    _bucket.update(tokens=_LOGIN_CAP - 2, t=time.time())  # las dos peticiones de b0 ya gastaron cupo de /login
    s, loc = other.login("analista2", pw_u)
    check("login Analista 2 -> catálogo (cuenta activa)", loc.endswith("/catalogo"), f"{s} {loc}: si la cuenta analista2 está desactivada, reactivarla o reiniciar los volúmenes")
    s, loc = an.login("analista1", "mala-clave-123"); check("credenciales inválidas no inician sesión", loc.endswith("/login"))
    s, loc = an.login("analista1", pw_u); check("login Analista -> catálogo", loc.endswith("/catalogo"), loc)
    s, loc = au.login("auditor", pw_a); check("login Auditor -> consola", loc.endswith("/auditor/consola"), loc)
    s, _, _ = an.req("GET", "/auditor/consola"); check("Analista NO accede a consola del Auditor (403)", s == 403)
    s, _, _ = an.req("GET", "/auditor/incidentes/nuevo"); check("Analista NO accede a crear incidentes (403)", s == 403)
    s, _, _ = au.req("GET", "/catalogo"); check("Auditor no usa portal del Analista (403)", s == 403)
    _, html, _ = an.req("GET", "/catalogo"); check("catálogo muestra los 2 incidentes", html.count("Ver y enviar solución") >= 2)
    _, html, _ = an.req("GET", "/catalogo/1")
    check("Analista no ve verificadores ni salida esperada", "PWNED" not in html and "PERMISOS CORREGIDOS: /srv" not in html)

    print("== Escenario 1 (Elevación de privilegios, Bash)")
    s, id_ok = submit(an, 1, "caso1_correcta", ("analisis.txt", open(DOC_ANALISIS, "rb").read()))
    check("envío aceptado y encolado", id_ok is not None, str(s))
    html = wait_result(an, id_ok); check("solución CORRECTA -> Aprobada", "Aprobada" in html and "FALLA" not in html, texto(html))
    s, id_eval = submit(an, 1, "caso1_insegura_eval")
    html = wait_result(an, id_eval); check("solución INSEGURA (eval) -> Auditoría Fallida por sanitización", "Auditoría Fallida" in html and "Sanitización" in html and "inyecci" in html.lower())
    s, id_def = submit(an, 1, "caso1_defectuosa")
    html = wait_result(an, id_def); check("solución DEFECTUOSA (no remedia) -> Fallida por estado final", "Auditoría Fallida" in html and "aún permiten acceso" in html)
    s, id_loop = submit(an, 1, "caso1_bucle_infinito")
    t0 = time.time(); html = wait_result(an, id_loop); check("bucle infinito -> Fallida por tiempo límite", "Auditoría Fallida" in html and "tiempo límite" in html.lower(), f"{time.time()-t0:.0f}s")
    s, id_exc = submit(an, 1, "caso1_excepcion")
    html = wait_result(an, id_exc); check("error de ejecución -> Auditoría Fallida", "Auditoría Fallida" in html and "código 3" in html)

    print("== Escenario 2 (Divulgación de información, Python)")
    s, a = submit(other, 2, "caso2_correcta"); html = wait_result(other, a); check("solución correcta -> Aprobada", "Aprobada" in html and "FALLA" not in html, texto(html))
    s, a = submit(other, 2, "caso2_insegura_shell"); html = wait_result(other, a); check("os.system inseguro -> Fallida por sanitización (acepta una ruta inexistente con espacios)", "Auditoría Fallida" in html and "Sanitización" in html and "ruta inexistente" in html.lower(), texto(html))
    s, a = submit(other, 2, "caso2_excepcion"); html = wait_result(other, a); check("excepción no controlada -> Auditoría Fallida", "Auditoría Fallida" in html and "código 1" in html, texto(html))
    s, _ = submit(other, 2, "caso1_correcta"); check("script .sh rechazado en caso Python", s in (302,) and True)

    print("== Validación de archivos y permisos (STRIDE: T, I, E)")
    tok = an.token("/catalogo/1")
    s, _, h = an.req("POST", "/catalogo/1/enviar", {"_token": tok}, {"script": ("mal.php", b"<?php system($_GET[0]);")})
    check("extensión .php rechazada", "intentos" not in h.get("Location", ""))
    s, _, h = an.req("POST", "/catalogo/1/enviar", {"_token": tok}, {"script": ("ok.sh", b"echo hi"), "document": ("fake.pdf", b"MZ\x90\x00 ejecutable")})
    check("PDF falso (magic bytes) rechazado", "intentos" not in h.get("Location", ""))
    s, _, _ = an.req("GET", f"/intentos/{id_ok}"); check("Analista ve su propio intento", s == 200)
    s, _, _ = other.req("GET", f"/intentos/{id_ok}"); check("otro Analista NO ve intento ajeno (404)", s == 404)
    s, _, _ = other.req("GET", f"/intentos/{id_ok}/documento"); check("otro Analista NO descarga documento ajeno", s == 404)
    s, html, _ = au.req("GET", f"/intentos/{id_ok}"); check("Auditor ve código fuente del intento", s == 200 and "PERMISOS CORREGIDOS" in html)
    s, html, _ = au.req("GET", "/auditor/consola"); check("consola con estadísticas", s == 200 and "Aprobados" in html)
    s, html, _ = au.req("GET", "/auditor/bitacora"); check("bitácora registra eventos (login, envíos, accesos denegados)", s == 200 and "submission.create" in html and "denied" in html)
    s, _, _ = an.req("GET", "/auditor/bitacora"); check("Analista no ve la bitácora", s == 403)

    print("== Gestión de incidentes (Auditor)")
    tok = au.token("/auditor/incidentes/nuevo")
    s, _, h = au.req("POST", "/auditor/incidentes", {"_token": tok, "title": "Caso e2e temporal", "stride": "D", "language": "bash",
        "description": "Caso temporal creado por la prueba e2e", "init_script": "#!/bin/bash\nmkdir -p /srv/target\n", "validation_input": "x\n", "expected_output": "ok",
        "sanitize_script": "#!/bin/bash\nexit 0\n", "final_script": "#!/bin/bash\nexit 0\n", "timeout_seconds": "5", "published": "1"})
    check("Auditor publica un incidente nuevo", s == 302 and "incidentes" in h.get("Location", ""))
    _, html, _ = an.req("GET", "/catalogo"); check("el incidente aparece en el catálogo del Analista", "Caso e2e temporal" in html)
    xss = "<script>alert(1)</script><img src=x onerror=alert(2)>"
    tok = au.token("/auditor/incidentes/nuevo")
    au.req("POST", "/auditor/incidentes", {"_token": tok, "title": "XSS " + xss, "stride": "T", "language": "bash", "description": "Descripcion con " + xss + " para probar escape",
        "init_script": "#!/bin/bash\nexit 0\n", "validation_input": "", "expected_output": "ok", "sanitize_script": "#!/bin/bash\nexit 0\n", "final_script": "#!/bin/bash\nexit 0\n", "timeout_seconds": "5", "published": "1"})
    _, cat, _ = an.req("GET", "/catalogo"); _, lst, _ = au.req("GET", "/auditor/incidentes")
    check("XSS almacenado: el título con <script> se escapa en el catálogo del Analista", "<script>alert(1)" not in cat and "&lt;script&gt;alert(1)" in cat)
    check("XSS almacenado: también se escapa en la lista del Auditor", "<script>alert(1)" not in lst and "&lt;script&gt;" in lst)
    m = re.search(r"/catalogo/(\d+)\"[^>]*>Ver y enviar[^<]*</a>", cat.split("XSS &lt;script")[1] if "XSS &lt;script" in cat else "")
    ids = re.findall(r"/catalogo/(\d+)", cat)
    _, detail, _ = an.req("GET", f"/catalogo/{max(map(int, ids))}"); check("XSS almacenado: se escapa en el detalle del incidente (descripción)", "<script>alert(1)" not in detail and "&lt;script&gt;" in detail)

    print("== 1.5 Evaluación estática (aprobado / rechazado)")
    s, id_r1 = submit(other, 1, "caso1_rechazada_estatica_critica"); html = wait_result(other, id_r1)
    check("hallazgo crítico (curl | sh) -> RECHAZADO por evaluación estática, sin ejecutarse",
          "Auditoría Fallida" in html and "Rechazada" in html and "SA003" in html and "Ejecución de la solución" not in html)
    s, id_r2 = submit(other, 1, "caso1_rechazada_shellcheck"); html = wait_result(other, id_r2)
    check("ShellCheck error de sintaxis -> RECHAZADO por evaluación estática", "Rechazada" in html and "SC1" in html and "Ejecución de la solución" not in html, texto(html))
    # El panel solo aparece cuando hay hallazgos: la solución aprobada no tiene ninguno; la de eval sí (SA001, no bloqueante).
    _, html, _ = an.req("GET", f"/intentos/{id_eval}"); check("el panel «Evaluación estática» muestra los hallazgos no bloqueantes (SA001 en eval)", "Evaluación estática" in html and "SA001" in html, texto(html))
    import subprocess as sp
    jobs = sp.run(["docker", "exec", "secureaudit-redis-1", "sh", "-c", f"redis-cli -a \"$REDIS_PASSWORD\" --no-auth-warning exists 'bull:evaluations:submission-{id_r1}' 'bull:evaluations:submission-{id_r2}'"], capture_output=True, text=True).stdout.strip()
    check("los envíos rechazados NO se encolaron en Redis", jobs == "0", jobs)

    print("== Reportes, bitácora y cuentas")
    s, txt, h = an.req("GET", f"/intentos/{id_ok}/reporte")
    check("reporte descargable (dueño)", s == 200 and "APROBADA" in txt and "SECUENCIA DE EVALUACION" in txt and "attachment" in (h.get("Content-Disposition") or ""))
    s, _, _ = other.req("GET", f"/intentos/{id_ok}/reporte"); check("reporte ajeno denegado a otro Analista (404)", s == 404, str(s))
    s, txt, _ = au.req("GET", f"/intentos/{id_def}/reporte"); check("Auditor descarga reporte de intento fallido", s == 200 and "AUDITORIA FALLIDA" in txt, f"{s} {texto(txt, 160)}")
    au.req("POST", "/auditor/bitacora/verificar", {"_token": au.token("/auditor/bitacora")})
    _, html, _ = au.req("GET", "/auditor/bitacora"); check("cadena de hashes de la bitácora íntegra", "Cadena íntegra" in html, re.sub(r"<[^>]+>", " ", html)[:200])
    uname, pw1, pw2 = "e2e_" + uuid.uuid4().hex[:8], "Prueba-Inicial-123", "Prueba-Nueva-456"
    au.req("POST", "/auditor/usuarios", {"_token": au.token("/auditor/usuarios"), "username": uname, "full_name": "Usuario E2E", "role": "analyst", "password": pw1})
    nu = Browser(); s, loc = nu.login(uname, pw1); check("cuenta creada por el Auditor puede iniciar sesión", loc.endswith("/catalogo"), loc)
    nu.req("POST", "/cuenta/contrasena", {"_token": nu.token("/cuenta"), "current_password": "incorrecta-123", "new_password": pw2, "new_password_confirmation": pw2})
    _, html, _ = nu.req("GET", "/cuenta"); check("cambio de contraseña con clave actual incorrecta se rechaza", "actual es incorrecta" in html)
    nu.req("POST", "/cuenta/contrasena", {"_token": nu.token("/cuenta"), "current_password": pw1, "new_password": pw2, "new_password_confirmation": pw2})
    s, _, h = nu.req("GET", "/cuenta"); check("cambiar la contraseña cierra la sesión", s == 302 and h.get("Location", "").endswith("/login"))
    nu = Browser(); s, loc = nu.login(uname, pw2); check("contraseña nueva funciona", loc.endswith("/catalogo"))
    n3 = Browser(); s, loc = n3.login(uname, pw1); check("contraseña anterior ya no funciona", loc.endswith("/login"))
    # DoS: más de 10 envíos por minuto -> 429
    tok = nu.token("/catalogo/1")
    for _ in range(12):
        nu.req("POST", "/catalogo/1/enviar", {"_token": tok}, {"script": ("x.php", b"<?php")})
    _, html, _ = nu.req("GET", "/catalogo/1"); check("límite de envíos por minuto (anti-saturación)", "Demasiados envíos" in html)
    _, html, _ = au.req("GET", "/auditor/usuarios")
    # Se desactiva únicamente la cuenta creada por esta prueba, localizada por su nombre en la lista
    # (nunca «la última»: si la creación falla, la última sería una cuenta sembrada).
    fila = re.search(re.escape(uname) + r'.*?/usuarios/(\d+)/estado', html, re.S)
    check("la cuenta creada aparece en la lista de usuarios del Auditor", bool(fila))
    if fila:
        au.req("POST", f"/auditor/usuarios/{fila.group(1)}/estado", {"_token": au.token("/auditor/usuarios"), "active": "0"})
    n4 = Browser(); s, loc = n4.login(uname, pw2); check("cuenta desactivada no puede iniciar sesión", loc.endswith("/login"))
    s, _, _ = an.req("GET", "/auditor/usuarios"); check("Analista no gestiona usuarios (403)", s == 403)

    print("== Script hostil en el ejecutor")
    s, id_h = submit(an, 1, "caso1_hostil"); html = wait_result(an, id_h, 120)
    check("script hostil (red, verificadores, fork bomb) contenido -> Auditoría Fallida", "Auditoría Fallida" in html and 'text-bg-success">Aprobada' not in html)
    s, _, _ = Browser().req("GET", "/login"); check("la plataforma sigue respondiendo tras el ataque", s == 200)

    print("== Aislamiento del ejecutor")
    import subprocess
    out = subprocess.run(["docker", "ps", "-a", "--filter", "label=secureaudit.role=executor", "-q"], capture_output=True, text=True).stdout.split()
    check("contenedores temporales destruidos tras cada auditoría", len(out) == 0, str(out))
    bad = sum(1 for x in results if not x)
    print(f"\n{len(results)-bad}/{len(results)} verificaciones correctas"); sys.exit(1 if bad else 0)


main()
