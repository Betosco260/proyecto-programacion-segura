#!/usr/bin/env python3
"""Genera el Documento de Arquitectura y Seguridad (Word y PDF) a partir de contenido_stride.py.

Uso (desde la raíz del repositorio):
    python3 04_Documento_Final/generar_documento.py              # crea .docx y .pdf
    python3 04_Documento_Final/generar_documento.py --verificar  # revisa que la evidencia citada exista
    python3 04_Documento_Final/generar_documento.py --sin-pdf    # solo el .docx

Dependencias: python-docx y matplotlib (pip install python-docx matplotlib, mejor en un venv).
El PDF se crea con LibreOffice (soffice) si está instalado; sin él se genera solo el Word.
"""
import argparse
import glob
import os
import shutil
import subprocess
import sys
import tempfile

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import contenido_stride as C  # noqa: E402

RAIZ = os.path.dirname(AQUI)
NOMBRE = "Documento_Arquitectura_y_Seguridad_SecureAudit"
CAPTURAS = os.path.join(RAIZ, "06_Evidencias_y_Reportes", "capturas")
AZUL = "1F3864"
GRIS = "F2F2F2"
COLOR_ESTADO = {"Implementado": "E2EFDA", "Parcial": "FFF2CC", "Mejora futura": "F8CBAD", C.ESTADO_WORKER: "DDEBF7"}


# ---------------------------------------------------------------- verificación
def verificar():
    faltan = []
    total = 0
    for a in C.AMENAZAS:
        for ruta in a[6]:
            total += 1
            if not os.path.exists(os.path.join(RAIZ, ruta)):
                faltan.append((a[0], ruta, a[7]))
    print(f"Evidencias citadas: {total}. Faltan: {len(faltan)}.")
    for ident, ruta, estado in faltan:
        print(f"  {ident} [{estado}] no existe: {ruta}")
    if faltan:
        print("Si el archivo falta porque la rama aún no se mergea, déjalo; si cambió de nombre, corrige contenido_stride.py.")
    return 1 if faltan else 0


# ---------------------------------------------------------------- figura
def figura_arquitectura(destino):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.patches import FancyBboxPatch

    fig, ax = plt.subplots(figsize=(10, 4.6), dpi=170)
    ax.set_xlim(0, 100)
    ax.set_ylim(0, 46)
    ax.axis("off")

    def zona(x, y, w, h, texto, color):
        ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.3,rounding_size=1.2",
                                    fc=color, ec="#7f7f7f", lw=1, ls="--", alpha=0.35))
        ax.text(x + 1, y + h - 1.6, texto, fontsize=7.5, color="#404040", va="top", style="italic")

    def caja(x, y, w, h, texto, color="#DDEBF7"):
        ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.2,rounding_size=0.8",
                                    fc=color, ec="#1F3864", lw=1.1))
        ax.text(x + w / 2, y + h / 2, texto, ha="center", va="center", fontsize=8, color="#1F1F1F")

    def flecha(x1, y1, x2, y2, texto=""):
        ax.annotate("", xy=(x2, y2), xytext=(x1, y1),
                    arrowprops=dict(arrowstyle="<->", color="#1F3864", lw=1.2))
        if texto:
            ax.text((x1 + x2) / 2, (y1 + y2) / 2 + 1.3, texto, ha="center", fontsize=6.5, color="#1F3864")

    zona(1, 4, 12, 36, "Internet", "#FCE4D6")
    zona(15, 4, 84, 36, "Red interna de Docker", "#E2EFDA")
    zona(76, 6, 22, 14, "Sin red", "#F8CBAD")

    caja(2.5, 27, 9, 6, "Analista\nAuditor", "#FFFFFF")
    caja(17, 27, 11, 6, "Nginx\nTLS + límites")
    caja(33, 27, 12, 6, "Portal\nLaravel")
    caja(50, 27, 12, 6, "API\nExpress")
    caja(67, 31, 12, 5, "MariaDB")
    caja(67, 22.5, 12, 5, "Redis\n(BullMQ)")
    caja(83, 22.5, 14, 5, "Archivos\nprivados", "#FFF2CC")
    caja(50, 10, 12, 6, "Worker")
    caja(79, 9, 17, 8, "Ejecutor aislado\n(un solo uso)", "#FFFFFF")

    flecha(11.5, 30, 17, 30, "HTTPS")
    flecha(28, 30, 33, 30, "FastCGI")
    flecha(45, 30, 50, 30, "JWT")
    flecha(62, 32.5, 67, 33, "")
    flecha(62, 28.5, 67, 25, "")
    flecha(79, 25, 83, 25, "")
    flecha(56, 27, 56, 16, "cola")
    flecha(62, 13, 79, 13, "Docker (proxy)")
    ax.text(50, 1.4, "Figura 1. Arquitectura de SecureAudit y fronteras de confianza", ha="center", fontsize=8)
    fig.savefig(destino, bbox_inches="tight", facecolor="white")
    plt.close(fig)


# ---------------------------------------------------------------- helpers docx
def _sombra(celda, color):
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn
    tcPr = celda._tc.get_or_add_tcPr()
    sh = OxmlElement("w:shd")
    sh.set(qn("w:val"), "clear")
    sh.set(qn("w:color"), "auto")
    sh.set(qn("w:fill"), color)
    tcPr.append(sh)


def _repetir_encabezado(fila):
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn
    trPr = fila._tr.get_or_add_trPr()
    el = OxmlElement("w:tblHeader")
    el.set(qn("w:val"), "true")
    trPr.append(el)


def _no_partir(fila):
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn
    trPr = fila._tr.get_or_add_trPr()
    el = OxmlElement("w:cantSplit")
    el.set(qn("w:val"), "true")
    trPr.append(el)


def tabla(doc, encabezados, filas, anchos_cm, tam=8.5, colores=None, centrar=()):
    from docx.enum.text import WD_ALIGN_PARAGRAPH
    from docx.shared import Cm, Pt, RGBColor
    t = doc.add_table(rows=1, cols=len(encabezados))
    t.style = "Table Grid"
    t.autofit = False
    for i, w in enumerate(anchos_cm):
        t.columns[i].width = Cm(w)   # rejilla de la tabla: la usa LibreOffice para el PDF
    for i, h in enumerate(encabezados):
        c = t.rows[0].cells[i]
        c.width = Cm(anchos_cm[i])
        _sombra(c, AZUL)
        p = c.paragraphs[0]
        r = p.add_run(h)
        r.bold = True
        r.font.size = Pt(tam)
        r.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
    _repetir_encabezado(t.rows[0])
    for n, fila in enumerate(filas):
        cells = t.add_row().cells
        _no_partir(t.rows[-1])
        for i, valor in enumerate(fila):
            cells[i].width = Cm(anchos_cm[i])
            p = cells[i].paragraphs[0]
            p.paragraph_format.space_after = Pt(0)
            r = p.add_run(str(valor))
            r.font.size = Pt(tam)
            if i in centrar:
                p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            if colores and colores(i, valor):
                _sombra(cells[i], colores(i, valor))
            elif n % 2 == 1:
                _sombra(cells[i], GRIS)
    return t


def seccion(doc, horizontal):
    from docx.enum.section import WD_ORIENT, WD_SECTION
    from docx.shared import Cm
    s = doc.add_section(WD_SECTION.NEW_PAGE)
    if horizontal:
        s.orientation = WD_ORIENT.LANDSCAPE
        s.page_width, s.page_height = Cm(29.7), Cm(21.0)
    else:
        s.orientation = WD_ORIENT.PORTRAIT
        s.page_width, s.page_height = Cm(21.0), Cm(29.7)
    s.left_margin = s.right_margin = Cm(2.0 if not horizontal else 1.5)
    s.top_margin = s.bottom_margin = Cm(2.0 if not horizontal else 1.6)
    return s


def parrafo(doc, texto, negrita=False, cursiva=False, tam=10.5, alinear=None):
    from docx.shared import Pt
    p = doc.add_paragraph()
    r = p.add_run(texto)
    r.bold, r.italic = negrita, cursiva
    r.font.size = Pt(tam)
    p.paragraph_format.space_after = Pt(6)
    if alinear is not None:
        p.alignment = alinear
    return p


def vinetas(doc, items):
    from docx.shared import Pt
    for it in items:
        p = doc.add_paragraph(style="List Bullet")
        r = p.add_run(it)
        r.font.size = Pt(10.5)
        p.paragraph_format.space_after = Pt(2)


# ---------------------------------------------------------------- documento
def construir(ruta_docx):
    from docx import Document
    from docx.enum.text import WD_ALIGN_PARAGRAPH
    from docx.shared import Cm, Pt, RGBColor

    doc = Document()
    s0 = doc.sections[0]
    s0.page_width, s0.page_height = Cm(21.0), Cm(29.7)
    s0.left_margin = s0.right_margin = Cm(2.2)
    s0.top_margin = s0.bottom_margin = Cm(2.2)

    normal = doc.styles["Normal"]
    normal.font.name = "Calibri"
    normal.font.size = Pt(10.5)
    for nombre, tam in (("Heading 1", 16), ("Heading 2", 13)):
        st = doc.styles[nombre]
        st.font.name = "Calibri"
        st.font.size = Pt(tam)
        st.font.bold = True
        st.font.color.rgb = RGBColor.from_string(AZUL)

    # Portada
    for _ in range(5):
        doc.add_paragraph()
    p = parrafo(doc, C.TITULO, negrita=True, tam=28, alinear=WD_ALIGN_PARAGRAPH.CENTER)
    p.runs[0].font.color.rgb = RGBColor.from_string(AZUL)
    parrafo(doc, C.SUBTITULO, tam=14, alinear=WD_ALIGN_PARAGRAPH.CENTER)
    doc.add_paragraph()
    parrafo(doc, C.MATERIA, tam=12, alinear=WD_ALIGN_PARAGRAPH.CENTER)
    parrafo(doc, "Docente: " + C.DOCENTE, tam=12, alinear=WD_ALIGN_PARAGRAPH.CENTER)
    doc.add_paragraph()
    parrafo(doc, C.EQUIPO, negrita=True, tam=13, alinear=WD_ALIGN_PARAGRAPH.CENTER)
    for n in C.INTEGRANTES:
        parrafo(doc, n, tam=12, alinear=WD_ALIGN_PARAGRAPH.CENTER)
    doc.add_paragraph()
    parrafo(doc, C.FECHA, tam=12, alinear=WD_ALIGN_PARAGRAPH.CENTER)
    parrafo(doc, "Repositorio: " + C.REPO, tam=10, alinear=WD_ALIGN_PARAGRAPH.CENTER)

    # 1. Resumen
    seccion(doc, False)
    doc.add_heading("1. Resumen y alcance", level=1)
    parrafo(doc, C.RESUMEN)
    parrafo(doc, "El análisis cubre los elementos del DFD de la plataforma (niveles 0, 1 y 2): dos entidades "
                 "externas, los procesos del portal, la API, la evaluación estática, el worker y la ejecución "
                 "aislada, y los almacenes de datos. Los flujos se analizan agrupados por frontera de confianza.")

    # 2. Arquitectura
    doc.add_heading("2. Arquitectura", level=1)
    with tempfile.TemporaryDirectory() as tmp:
        png = os.path.join(tmp, "arq.png")
        figura_arquitectura(png)
        doc.add_picture(png, width=Cm(16.5))
    doc.add_heading("2.1 Componentes", level=2)
    tabla(doc, ["Componente", "Función y medidas de seguridad", "Ubicación en el repositorio"],
          [(n, d, r) for n, d, r in C.COMPONENTES], [3.6, 8.2, 4.8], tam=8.5)
    doc.add_heading("2.2 Fronteras de confianza", level=2)
    tabla(doc, ["Frontera", "Qué ocurre al cruzarla"], C.FRONTERAS, [5.6, 11.0], tam=9)

    # 3. Elementos del DFD y mapeo STRIDE
    seccion(doc, False)
    doc.add_heading("3. Elementos del DFD", level=1)
    parrafo(doc, C.NOTA_ELEMENTOS, cursiva=True, tam=9)
    tabla(doc, ["ID", "Tipo", "Elemento", "Descripción"],
          [(i, C.TIPOS[t], n, d) for i, t, n, d in C.ELEMENTOS], [1.6, 3.0, 5.0, 7.0], tam=8.5)

    doc.add_heading("4. Mapeo STRIDE por tipo de elemento", level=1)
    parrafo(doc, "Con el método STRIDE por elemento, cada tipo de elemento es susceptible a un subconjunto de "
                 "las seis amenazas. La tabla marca con X cuáles se analizan.")
    filas = []
    for t in ("E", "P", "A", "F"):
        ids = [i for i, tt, _n, _d in C.ELEMENTOS if tt == t] if t != "F" else [f[0] for f in C.FLUJOS]
        filas.append([C.TIPOS[t], ", ".join(ids)] + ["X" if l in C.STRIDE_POR_TIPO[t] else "" for l in "STRIDE"])
    tabla(doc, ["Tipo", "Elementos", "S", "T", "R", "I", "D", "E"], filas,
          [3.2, 8.2, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9], tam=8.5, centrar=(2, 3, 4, 5, 6, 7))
    parrafo(doc, "")
    parrafo(doc, "S = Spoofing, T = Tampering, R = Repudiation, I = Information disclosure, "
                 "D = Denial of service, E = Elevation of privilege.", cursiva=True, tam=9)

    doc.add_heading("5. Flujos de datos por frontera de confianza", level=1)
    tabla(doc, ["ID", "Flujo", "Datos que viajan"], C.FLUJOS, [1.6, 4.6, 10.4], tam=9)

    # 6. Amenazas y mitigaciones (horizontal)
    seccion(doc, True)
    doc.add_heading("6. Amenazas y mitigaciones", level=1)
    parrafo(doc, "Cada fila describe una amenaza representativa, la técnica de mitigación, cómo está implementada "
                 "en SecureAudit y los archivos del repositorio donde se comprueba. Estado: Implementado, Parcial "
                 "(falta una parte) o Mejora futura.", tam=9.5)
    filas = []
    for ident, els, letra, esc, tec, impl, evid, est in C.AMENAZAS:
        filas.append((ident, els, letra, esc, tec, impl,
                      "\n".join(e for e in evid) or "—", est))
    tabla(doc, ["ID", "Elementos", "STRIDE", "Escenario de ataque", "Técnica", "Mitigación en SecureAudit", "Evidencia", "Estado"],
          filas, [1.1, 2.3, 1.3, 4.8, 2.1, 8.0, 4.4, 2.2], tam=7.5,
          colores=lambda i, v: COLOR_ESTADO.get(v) if i == 7 else None, centrar=(0, 2))
    parrafo(doc, "")
    parrafo(doc, "Resumen por estado: " + "; ".join(
        f"{e}: {sum(1 for a in C.AMENAZAS if a[7] == e)}" for e in C.ESTADOS if any(a[7] == e for a in C.AMENAZAS)) + ".",
        cursiva=True, tam=9)

    # 7. Docker y análisis estático; 8. Pruebas
    seccion(doc, False)
    doc.add_heading("7. Cómo se combinan Docker y el análisis estático", level=1)
    parrafo(doc, "Cada envío del Analista recorre estas fases, de la entrada a la salida:")
    tabla(doc, ["Fase", "Qué ocurre", "Dónde está"], C.FLUJO_ANALISIS, [3.3, 9.6, 3.7], tam=9)
    parrafo(doc, C.FLUJO_ANALISIS_NOTA)
    doc.add_heading("7.1 Bitácora de errores y escenarios de prueba", level=2)
    parrafo(doc, C.BITACORA_ERRORES)
    doc.add_heading("8. Pruebas y evidencias", level=1)
    vinetas(doc, C.PRUEBAS)
    doc.add_heading("8.1 Resultados de la validación del equipo", level=2)
    tabla(doc, ["Suite", "Resultado", "Detalle"], C.VALIDACION, [5.0, 2.5, 9.0], tam=9, centrar=(1,))
    parrafo(doc, C.FUENTE_VALIDACION, cursiva=True, tam=9)
    pngs = sorted(glob.glob(os.path.join(CAPTURAS, "*.png")))
    if pngs:
        doc.add_heading("8.2 Capturas de la demostración", level=2)
        for i, ruta in enumerate(pngs, 1):
            titulo = os.path.splitext(os.path.basename(ruta))[0].replace("_", " ")
            doc.add_picture(ruta, width=Cm(15.5))
            parrafo(doc, f"Captura {i}. {titulo}", cursiva=True, tam=9, alinear=WD_ALIGN_PARAGRAPH.CENTER)

    doc.add_heading("9. Riesgos residuales y mejoras futuras", level=1)
    vinetas(doc, C.RIESGOS)

    doc.add_heading("10. Fuentes", level=1)
    for nombre, url in C.FUENTES:
        parrafo(doc, f"{nombre}. {url}", tam=9.5)

    doc.core_properties.title = C.TITULO
    doc.core_properties.author = C.EQUIPO
    doc.save(ruta_docx)


def a_pdf(ruta_docx, carpeta):
    soffice = shutil.which("soffice") or shutil.which("libreoffice")
    if not soffice:
        print("[aviso] No encontré LibreOffice (soffice): se creó solo el Word. En Arch: sudo pacman -S libreoffice-fresh")
        return None
    with tempfile.TemporaryDirectory() as perfil:
        r = subprocess.run([soffice, f"-env:UserInstallation=file://{perfil}", "--headless",
                            "--convert-to", "pdf", "--outdir", carpeta, ruta_docx],
                           capture_output=True, text=True, timeout=240)
    pdf = os.path.join(carpeta, NOMBRE + ".pdf")
    if r.returncode != 0 or not os.path.exists(pdf):
        print("[error] LibreOffice no pudo crear el PDF:", (r.stderr or r.stdout).strip()[:300])
        return None
    return pdf


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--verificar", action="store_true", help="revisa que los archivos de evidencia citados existan")
    ap.add_argument("--sin-pdf", action="store_true", help="no crear el PDF")
    ap.add_argument("--salida", default=AQUI, help="carpeta de salida (por defecto 04_Documento_Final)")
    a = ap.parse_args()
    if a.verificar:
        return verificar()
    os.makedirs(a.salida, exist_ok=True)
    docx_ruta = os.path.join(a.salida, NOMBRE + ".docx")
    construir(docx_ruta)
    print("Word:", docx_ruta)
    if not a.sin_pdf:
        pdf = a_pdf(docx_ruta, a.salida)
        if pdf:
            print("PDF: ", pdf)
    return 0


if __name__ == "__main__":
    sys.exit(main())
