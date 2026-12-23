#!/usr/bin/env python3
"""Captura las pantallas de la demostración de SecureAudit desde la plataforma EN EJECUCIÓN.

Las imágenes salen de la plataforma real: el script inicia sesión como Auditor y como Analista,
abre cada pantalla y guarda un PNG. Si una pantalla falla (HTTP 4xx/5xx), NO se guarda captura:
se avisa y el programa termina con error, para no tener "evidencia" de algo que no funciona.

Preparación (una sola vez, en un entorno virtual):
    python3 -m venv ~/.venv-evidencias && source ~/.venv-evidencias/bin/activate
    pip install playwright
(No hace falta "playwright install": se usa el navegador que ya tienes, por ejemplo Brave.)

Uso, desde la raíz del repositorio y con la plataforma levantada:
    python3 06_Evidencias_y_Reportes/capturar_evidencias.py
    python3 06_Evidencias_y_Reportes/capturar_evidencias.py --navegador /usr/bin/brave
    python3 06_Evidencias_y_Reportes/capturar_evidencias.py --envio tests/demo/permissions/1A_CORRECTA_se_aprueba.sh

Las contraseñas se leen del .env local (variables SEED_*) o se piden sin mostrarlas. Nunca se imprimen.
"""
import argparse
import getpass
import os
import re
import shutil
import sys

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(AQUI)
SALIDA = os.path.join(AQUI, "capturas")
ENV_RUTA = os.path.join(RAIZ, ".env")
NAVEGADORES = ["brave", "brave-browser", "chromium", "chromium-browser", "google-chrome", "google-chrome-stable"]

# (archivo, ruta, descripción)
PANTALLAS_AUDITOR = [
    ("02_auditor_consola", "/auditor/consola", "Consola de supervisión"),
    ("03_auditor_incidentes", "/auditor/incidentes", "Incidentes (casos STRIDE)"),
    ("04_auditor_usuarios", "/auditor/usuarios", "Gestión de usuarios"),
    ("05_auditor_bitacora", "/auditor/bitacora", "Bitácora de auditoría"),
]
def leer_env(ruta):
    datos = {}
    try:
        with open(ruta, encoding="utf-8") as fh:
            for linea in fh:
                linea = linea.strip()
                if not linea or linea.startswith("#") or "=" not in linea:
                    continue
                k, _, v = linea.partition("=")
                datos[k.strip()] = v.strip().strip('"').strip("'")
    except OSError:
        pass
    return datos


def credencial(env, nombre_usuario, palabra):
    """Busca la variable SEED_* de contraseña que contenga `palabra` y la variable de usuario que le corresponde."""
    for k, v in env.items():
        ku = k.upper()
        if "SEED" in ku and palabra in ku and "PASS" in ku and v:
            for cand in (ku.replace("PASSWORD", "USERNAME"), ku.replace("PASSWORD", "USER"),
                         ku.replace("PASS", "USER")):
                if cand != ku and env.get(cand):
                    return env[cand], v
            return nombre_usuario, v
    return nombre_usuario, getpass.getpass(f"Contraseña de {nombre_usuario} (no se muestra): ")


def elegir_navegador(pedido):
    if pedido:
        return pedido
    for n in NAVEGADORES:
        ruta = shutil.which(n)
        if ruta:
            return ruta
    return None


class Capturador:
    def __init__(self, ctx, base, salida):
        self.ctx, self.base, self.salida = ctx, base.rstrip("/"), salida
        self.ok, self.fallos = [], []
        self.ultima = None

    def ir(self, page, ruta):
        resp = page.goto(self.base + ruta, wait_until="networkidle")
        # Nginx limita /login a 5 por minuto: si responde 429 se espera y se reintenta una vez.
        if resp and resp.status == 429:
            print("  (límite de intentos de Nginx; espero 15 s y reintento)")
            page.wait_for_timeout(15000)
            resp = page.goto(self.base + ruta, wait_until="networkidle")
        self.ultima = resp
        return resp.status if resp else 0

    def capturar(self, page, archivo, ruta, descripcion, estado):
        if estado >= 400 or estado == 0:
            print(f"  [FALLA] {descripcion}: {ruta} respondió {estado}; no se guarda captura")
            self.fallos.append((archivo, ruta, estado))
            return False
        destino = os.path.join(self.salida, archivo + ".png")
        page.screenshot(path=destino, full_page=True)
        print(f"  [ok]    {descripcion}: {os.path.relpath(destino, RAIZ)}")
        self.ok.append(archivo)
        return True

    def pantalla(self, page, archivo, ruta, descripcion):
        return self.capturar(page, archivo, ruta, descripcion, self.ir(page, ruta))

    def login(self, page, usuario, clave):
        self.ir(page, "/login")
        campo_usuario = page.locator(
            'input[name="username"], input[name="usuario"], input[name="email"], input[type="text"]').first
        campo_usuario.fill(usuario)
        page.locator('input[type="password"]').first.fill(clave)
        page.locator('form[action$="/login"] button, form[action$="/login"] input[type="submit"]').first.click()
        page.wait_for_load_state("networkidle")
        return "/login" not in page.url

    def cerrar_sesion(self, page):
        boton = page.locator('form[action$="/logout"] button, form[action$="/logout"] input[type="submit"]').first
        if boton.count():
            boton.click()
            page.wait_for_load_state("networkidle")
        else:
            self.ctx.clear_cookies()


def mostrar_cabeceras(resp):
    """Muestra las cabeceras de la respuesta de /login que ya se pidió (no gasta otra petición al límite)."""
    r = resp
    print("Cabeceras de seguridad de /login:")
    for h in ("strict-transport-security", "content-security-policy", "x-frame-options",
              "x-content-type-options", "referrer-policy", "server"):
        print(f"  {h}: {r.headers.get(h, '(no está)')}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--base", default="https://localhost", help="dirección de la plataforma")
    ap.add_argument("--navegador", help="ruta del navegador (por defecto busca Brave, Chromium o Chrome)")
    ap.add_argument("--salida", default=SALIDA, help="carpeta de las capturas")
    ap.add_argument("--env", default=ENV_RUTA, help="archivo .env con las variables SEED_*")
    ap.add_argument("--envio", metavar="SCRIPT", help="además, el analista envía este script en el primer caso del catálogo")
    ap.add_argument("--documento", default=os.path.join(
        RAIZ, "tests", "fixtures", "documents", "DOCUMENTO_de_analisis_para_adjuntar.txt"),
        help="documento que acompaña al script de --envio")
    ap.add_argument("--espera", type=int, default=25, help="segundos de espera al worker tras el envío")
    a = ap.parse_args()

    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print("Falta playwright. Crea un entorno virtual y ejecuta: pip install playwright")
        return 2
    navegador = elegir_navegador(a.navegador)
    if not navegador:
        print("No encontré Brave, Chromium ni Chrome. Indica uno con --navegador /ruta/al/navegador")
        return 2
    if a.envio and not os.path.isfile(a.envio):
        print("No existe el script de --envio:", a.envio)
        return 2

    env = leer_env(a.env)
    usr_aud, pass_aud = credencial(env, "auditor", "AUDITOR")
    usr_ana, pass_ana = credencial(env, "analista1", "ANALYST")
    os.makedirs(a.salida, exist_ok=True)
    print(f"Navegador: {navegador}\nPlataforma: {a.base}\nSalida: {a.salida}\n")

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=navegador, headless=True,
                                     args=["--no-sandbox"] if os.geteuid() == 0 else [])
        ctx = browser.new_context(ignore_https_errors=True, viewport={"width": 1366, "height": 800},
                                  locale="es-MX")
        page = ctx.new_page()
        cap = Capturador(ctx, a.base, a.salida)

        print("Sin sesión")
        cap.pantalla(page, "01_login", "/login", "Pantalla de inicio de sesión")
        if cap.ultima:
            mostrar_cabeceras(cap.ultima)

        print("\nAuditor")
        if not cap.login(page, usr_aud, pass_aud):
            print("  [FALLA] no se pudo iniciar sesión como Auditor (¿contraseña o cuenta bloqueada?)")
            browser.close()
            return 1
        for archivo, ruta, desc in PANTALLAS_AUDITOR:
            cap.pantalla(page, archivo, ruta, desc)
        # Verificar la integridad de la bitácora
        if cap.ir(page, "/auditor/bitacora") < 400:
            boton = page.locator("button:has-text('Verificar'), input[value*='Verificar']").first
            if boton.count():
                boton.click()
                page.wait_for_load_state("networkidle")
                cap.capturar(page, "06_auditor_bitacora_verificada", "/auditor/bitacora/verificar",
                             "Bitácora tras «Verificar integridad»", 200)
            else:
                print("  [FALLA] no encontré el botón «Verificar integridad»")
                cap.fallos.append(("06_auditor_bitacora_verificada", "/auditor/bitacora", 0))
        cap.cerrar_sesion(page)

        print("\nAnalista")
        if not cap.login(page, usr_ana, pass_ana):
            print("  [FALLA] no se pudo iniciar sesión como Analista")
            browser.close()
            return 1
        cap.pantalla(page, "08_analista_catalogo", "/catalogo", "Catálogo de incidentes")
        enlace = page.locator('a[href*="/catalogo/"]').first
        if enlace.count():
            href = enlace.get_attribute("href")
            ruta_caso = re.sub(r"^https?://[^/]+", "", href)
            cap.pantalla(page, "09_analista_caso", ruta_caso, "Detalle del caso")
            if a.envio:
                archivos = page.locator('input[type="file"]')
                if archivos.count() >= 2:
                    archivos.nth(0).set_input_files(a.envio)
                    archivos.nth(1).set_input_files(a.documento)
                    page.locator('form:has(input[type="file"]) button').first.click()
                    page.wait_for_load_state("networkidle")
                    print(f"  envío realizado; espero {a.espera} s al worker")
                    page.wait_for_timeout(a.espera * 1000)
                else:
                    print("  [FALLA] el formulario del caso no tiene dos campos de archivo")
                    cap.fallos.append(("envio", ruta_caso, 0))
        else:
            print("  [FALLA] el catálogo no tiene casos con enlace")
            cap.fallos.append(("09_analista_caso", "/catalogo", 0))
        cap.pantalla(page, "10_analista_intentos", "/intentos", "Intentos del analista")
        browser.close()

    print(f"\nCapturas guardadas: {len(cap.ok)}. Pantallas con falla: {len(cap.fallos)}.")
    for f in cap.fallos:
        print("  -", f)
    if cap.fallos:
        print("Arregla las pantallas con falla y vuelve a ejecutar el script; no se subió evidencia falsa.")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
