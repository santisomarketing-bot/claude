#!/usr/bin/env python3
"""[BASE-LIMPIA] Genera la BASE LIMPIA: una copia del proyecto sin la marca, los datos ni los activos de Torivac, lista para empezar otra web.

  python3 -I scripts/make_base.py --out=/ruta/base-web [--zip=entrega/base-web-multilingue-AAAAMMDD.zip]

Qué hace (solo con lo que el repositorio ya versiona; nunca toca el original):
  1. Copia los archivos versionados (`git ls-files`) menos los que son de Torivac (EXCLUIR_*): datos en bruto y analizados, catálogo real, fotos,
     dibujos, herramientas de extracción de WordPress, documentos de historia y pruebas ligadas a esos datos.
  2. Neutraliza la marca en el texto de lo que se queda (REEMPLAZOS): Torivac → MarcaEjemplo, grupotorivac.com → ejemplo-marca.test, etc.
     `docs/ARCHIVO-MAESTRO.md` no se reescribe: es el manual y cuenta el caso de Torivac como referencia (solo se cambian sus IDs de Google reales por otros de ejemplo).
  2b. Cambia por texto genérico las descripciones del sector que están dentro del código (DESCRIPCIONES: cabecera de llms.txt e instrucciones de la IA de precios).
  3. Crea el catálogo de ejemplo (`base/generar_muestra.py`) y las imágenes de relleno (logo, favicon, aspecto «Original»).
  4. Pone `CLAUDE.md` y `LEEME-BASE.md` (`base/plantillas/`), la herramienta `base/renombrar_marca.py` y versiones de `scripts/qa-all.sh` y `ci/ci.yml` sin los pasos de las pruebas excluidas.
  5. Compila (para regenerar lo que sale del catálogo), regenera los índices y rastrea restos de marca (informe al final).
Funciones: archivos_del_repo · excluido · es_texto · _dominio · neutralizar · solo_ids · copiar_proyecto · aplicar_descripciones · imagenes_de_relleno · cita_excluido · filtrar_pasos · poner_plantillas · vaciar_google · ejecutar · datos_reales · buscar_restos · empaquetar · main
"""
import argparse
import re
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# Carpetas y archivos (relativos a la raíz del proyecto) que NO viajan a la base. Un prefijo con «/» al final excluye toda la carpeta.
EXCLUIR_DATOS = [
    "data/raw/", "data/analysis/", "data/catalog/", "data/content-new/",
    "site/assets/media/", "site/assets/drawings/", "site/assets/img/original/", "site/assets/img/logo.png", "site/assets/img/favicon.png",
    "backend-php/api/generated/", "workers/api/src/generated/",   # salen de la compilación: se regeneran con el catálogo de ejemplo
]
EXCLUIR_DOCS = [
    "docs/01-analisis/", "docs/propuesta-dibujos-nuevos/", "docs/PLAN-2027.md", "docs/PRESUPUESTOS-RECIBIDOS.md", "docs/SESION-21.md",
    "docs/TERMINOLOGIA.md", "docs/PLAN.md", "docs/ENTREGA-DEMO.md", "docs/INSTRUCTIVO-CLIENTES.md",
    "docs/INDICE-CODIGO.md", "docs/TEXTOS-DE-INTERFAZ.md",     # se regeneran al final
    "base/plantillas/", "scripts/make_base.py",                 # lo que fabrica la base no viaja en ella (las plantillas se copian aparte)
    "docs/ESQUEMA-DE-ENCABEZADOS.md",                           # reglas y decisiones de Torivac; el criterio general está en el Archivo Maestro
]
EXCLUIR_SCRIPTS = [
    # extracción de la web WordPress/WPML/WooCommerce de Torivac y limpieza de sus datos: sirven de referencia (Maestro 16.2), no de punto de partida
    "scripts/harvest.mjs", "scripts/build_catalog.py", "scripts/enrich_catalog.py", "scripts/map_translations.py", "scripts/fetch_images.py", "scripts/wpml_probe.py",
    "scripts/prepare.py", "scripts/slice.py", "scripts/semantic.py", "scripts/ux_proposals.py", "scripts/qa_content.py", "scripts/validate_products.py",
    "scripts/probe_original_heroes.mjs", "scripts/probe_original_layout.mjs", "scripts/probe_original_page.mjs", "scripts/check_pdf_extract.py",
    "scripts/link_pdfs.py", "scripts/contrast_pdfs.py", "scripts/web_vs_pdf.py", "scripts/extract_drawings.py", "scripts/pdf_jobs.py", "scripts/restore_pdfs.py",
    "scripts/legal_proposals.py", "scripts/plan2027_proposals.py", "scripts/lib/voltage.py",
    # pruebas atadas a los datos, la redacción o los PDF de Torivac
    "scripts/test-terminology.mjs", "scripts/test-wording.mjs", "scripts/test-outline.mjs", "scripts/test-estructura.mjs", "scripts/test-proposals.mjs", "scripts/test-restore-pdfs.py",
    "workers/api/test/security-sheets.test.js",   # necesita 40 referencias del catálogo real (la muestra tiene 5): se rehace con el catálogo de la marca nueva
    "scripts/qa-drawings.mjs", "scripts/capturas.mjs", "scripts/screenshots.mjs",
    # pruebas de navegador que miran productos, categorías, páginas o códigos concretos del catálogo real (la base las pierde; se rehacen con el catálogo nuevo)
    "scripts/qa-quote.mjs", "scripts/qa-art.mjs", "scripts/qa-theme.mjs", "scripts/qa-shop.mjs", "scripts/smoke-admin.mjs", "scripts/qa-tarifa.mjs", "scripts/qa-newcontent-panel.mjs", "scripts/qa-admin-live.mjs",
]
EXCLUIR = EXCLUIR_DATOS + EXCLUIR_DOCS + EXCLUIR_SCRIPTS
SIN_TOCAR = ["docs/ARCHIVO-MAESTRO.md"]   # se copian tal cual, salvo los IDs de Google reales (el manual cuenta el caso de Torivac)

# Sustituciones de marca, EN ESTE ORDEN (primero lo largo). Se aplican a todo el texto de lo que viaja salvo SIN_TOCAR.
REEMPLAZOS = [
    ("mzamora@", "comercial@"),   # dirección personal de una persona de la empresa que aparece en las pruebas
    ("GTM-K93FKL89", "GTM-XXXXXXX"),   # contenedor de Tag Manager de la web antigua de Torivac (docs/GOOGLE.md)
    ("googleccb259b505133e9f", "google<código>"),   # archivo de verificación de Search Console de Torivac
    ("torivac.santisomarketing.com", "demo.ejemplo-marca.test"),
    # referencias a documentos de historia que no viajan
    ("docs/PRESUPUESTOS-RECIBIDOS.md", "el registro de presupuestos del proyecto de origen (no viene en la base)"),
    ("docs/01-analisis/HALLAZGOS.md", "el análisis del proyecto de origen (no viene en la base)"),
    ("TORIVAC", "MARCAEJEMPLO"),
    ("Torivac", "MarcaEjemplo"),
    ("torivac", "marcaejemplo"),
]
# Dominios de la empresa en cualquier forma: grupotorivac.com, torivac.com, TORIVAC.COM y dentro de expresiones regulares (torivac\\.com)
# Identificadores de Google reales de Torivac: en los documentos que se copian sin tocar (SIN_TOCAR) solo se cambian estos, por otros de ejemplo.
IDS_GOOGLE = [("G-5BG07HV4XF", "G-AAAAAAAAAA"), ("G-QXLKHV4Y7X", "G-BBBBBBBBBB"), ("G-CNRZ2QZ0R4", "G-CCCCCCCCCC"), ("AW-17077908357", "AW-123456789"), ("GTM-K93FKL89", "GTM-XXXXXXX")]
DOMINIO = re.compile(r"(?:grupo)?torivac(\\?\.)com", re.I)
# Textos del SECTOR de origen metidos a mano en el código (descripción de la empresa y ejemplos de la IA de precios).
# Se sustituyen por texto genérico DESPUÉS de neutralizar la marca (por eso los originales ya llevan las formas neutras: GTM-XXXXXXX, MarcaEjemplo). Cada entrada: (archivo, original, nuevo). Si el original ya no existe,
# make_base.py se detiene: significa que el código cambió y hay que revisar esta lista.
TOROIDALES = "fabricante europeo de transformadores toroidales y convencionales, variadores y estabilizadores de tensión, resistencias y bancos de carga, reóstatos y potenciómetros bobinados, botones de mando, hembrillas, portaleds, bobinas encapsuladas y núcleos"
EMPRESA_IA = "fabricante de transformadores toroidales, variadores y estabilizadores de tensión, resistencias, botones de mando, etc."
DESCRIPCIONES = [
    ("site/build.mjs", TOROIDALES, "${meta.llms_summary || 'describe aquí en una frase a qué se dedica la empresa (campo llms_summary de data/catalog/meta.json)'}"),
    ("backend-php/api/lib/Ai.php", EMPRESA_IA, "describe aquí a qué se dedica la empresa y qué productos vende"),
    ("workers/api/src/ai.js", EMPRESA_IA, "describe aquí a qué se dedica la empresa y qué productos vende"),
    ("backend-php/api/lib/Ai.php", "Si se pide «subir un 3 % las resistencias», aplica el 3 % al precio base y a los tramos de TODAS las referencias cuyo nombre sea de resistencias.",
     "Si se pide «subir un 3 % una familia de productos», aplica el 3 % al precio base y a los tramos de TODAS las referencias de esa familia."),
    ("workers/api/src/ai.js", "Si se pide «subir un 3 % las resistencias», aplica el 3 % al precio base y a los tramos de TODAS las referencias cuyo nombre sea de resistencias.",
     "Si se pide «subir un 3 % una familia de productos», aplica el 3 % al precio base y a los tramos de TODAS las referencias de esa familia."),
    ("backend-php/api/lib/Ai.php", "«sube un 3 % las resistencias»)", "«sube un 3 % la familia X»)"),
    ("workers/api/src/ai.js", "«sube un 3 % las resistencias»)", "«sube un 3 % la familia X»)"),
    ("backend-php/api/tests/SecurityDataTest.php", "«sube un 3 % las resistencias»)", "«sube un 3 % la familia X»)"),
    # aviso del panel de Google sobre el contenedor de Tag Manager de la web antigua de origen
    ("site/assets/js/admin-google.js", 'La web antigua mide con Google Tag Manager (<span class="mono">GTM-XXXXXXX</span>). Usa aquí la', "Si la web que sustituye a esta ya mide con Google, usa aquí la"),
    # textos de interfaz que nombran los productos de origen (la ficha de la tienda y el título del blog)
    ("site/lib/i18n.mjs", ": transformadores, variadores, estabilizadores, resistencias y más. Filtra por tensión y añade al presupuesto.", ". Filtra y añade al presupuesto."),
    ("site/lib/i18n.mjs", ": transformers, voltage variators, stabilizers, resistors and more. Filter by voltage and add items to your quote.", ". Filter and add items to your quote."),
    ("site/lib/i18n.mjs", " : transformateurs, régulateurs, stabilisateurs, résistances et plus. Filtrez par tension et ajoutez au devis.", ". Filtrez et ajoutez au devis."),
    ("site/lib/i18n.mjs", ": Transformatoren, Spannungsregler, Stabilisatoren, Widerstände und mehr. Nach Spannung filtern, zum Angebot hinzufügen.", ". Filtern und zum Angebot hinzufügen."),
    ("site/lib/i18n.mjs", "es: 'Aplicaciones de transformadores y variadores de tensión', en: 'Applications of transformers and voltage variators', fr: 'Applications des transformateurs et variateurs de tension', de: 'Anwendungen von Transformatoren und Spannungsvariatoren'",
     "es: 'Artículos y aplicaciones', en: 'Articles and applications', fr: 'Articles et applications', de: 'Artikel und Anwendungen'"),
]
EXT_BINARIAS = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".ico", ".woff", ".woff2", ".ttf", ".pdf", ".zip", ".xlsx", ".mp4", ".webm", ".gz", ".phar"}
PERMITIDOS = {"docs/ARCHIVO-MAESTRO.md", "LEEME-BASE.md"}   # nombran la marca de origen a propósito (caso de referencia y comprobación final)
RESTOS = re.compile(r"torivac|zamora|B60784584|GTM-K93FKL89|G-5BG07HV4XF|AW-17077908357|googleccb259b505133e9f|G-QXLKHV4Y7X|G-CNRZ2QZ0R4", re.I)


def archivos_del_repo():
    """Lista de rutas (relativas a la raíz del proyecto) que el repositorio versiona."""
    sal = subprocess.run(["git", "ls-files", "-z"], cwd=ROOT, check=True, capture_output=True).stdout
    return [r for r in sal.decode("utf-8").split("\0") if r]


def excluido(rel):
    """True si la ruta es de Torivac y no viaja (coincide con un archivo exacto o cae dentro de una carpeta excluida)."""
    return any(rel == e or (e.endswith("/") and rel.startswith(e)) for e in EXCLUIR)


def es_texto(ruta):
    """True si el archivo se puede leer como UTF-8 (los binarios por extensión o por contenido se copian sin tocar)."""
    if ruta.suffix.lower() in EXT_BINARIAS:
        return False
    try:
        ruta.read_bytes().decode("utf-8")
        return True
    except UnicodeDecodeError:
        return False


def _dominio(m):
    """Sustituye un dominio de la empresa por `ejemplo-marca.test` conservando mayúsculas y la barra de las expresiones regulares."""
    nuevo = "ejemplo-marca" + m.group(1) + "test"
    return nuevo.upper() if m.group(0).isupper() else nuevo


def neutralizar(texto):
    """Aplica REEMPLAZOS (marca y dominios de Torivac → los de ejemplo) a un texto."""
    texto = DOMINIO.sub(_dominio, texto)
    for a, b in REEMPLAZOS:
        texto = texto.replace(a, b)
    return texto


def solo_ids(texto):
    """Cambia en un documento que se copia sin tocar solo los identificadores de Google reales (IDS_GOOGLE) por otros de ejemplo."""
    for a, b in IDS_GOOGLE:
        texto = texto.replace(a, b)
    return texto


def copiar_proyecto(out):
    """Copia lo versionado que no es de Torivac a `out`, neutralizando la marca en el texto. Devuelve (copiados, excluidos)."""
    n_ok = n_ex = 0
    for rel in archivos_del_repo():
        if excluido(rel):
            n_ex += 1
            continue
        src, dst = ROOT / rel, out / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        if rel in SIN_TOCAR and es_texto(src):
            dst.write_text(solo_ids(src.read_text(encoding="utf-8")), encoding="utf-8")
        elif es_texto(src):
            dst.write_text(neutralizar(src.read_text(encoding="utf-8")), encoding="utf-8")
            dst.chmod(src.stat().st_mode)
        else:
            shutil.copy2(src, dst)
        n_ok += 1
    return n_ok, n_ex


def aplicar_descripciones(out):
    """Cambia en `out` los textos del sector de origen (DESCRIPCIONES) por texto genérico; si uno ya no existe, detiene la generación."""
    for rel, antes, despues in DESCRIPCIONES:
        f = out / rel
        t = f.read_text(encoding="utf-8")
        if antes not in t:
            sys.exit(f"✗ DESCRIPCIONES: en {rel} ya no está el texto «{antes[:60]}…»; revisa la lista de scripts/make_base.py")
        f.write_text(t.replace(antes, despues), encoding="utf-8")


def imagenes_de_relleno(out):
    """Crea el logo, el favicon y las fotos del aspecto «Original» con Pillow (placeholders; los reales los pone quien arme la web)."""
    from PIL import Image, ImageDraw, ImageFont
    img = out / "site/assets/img"
    (img / "original").mkdir(parents=True, exist_ok=True)

    def fuente(tam):
        """Fuente por defecto de Pillow al tamaño pedido (cae a la mínima si la versión no admite `size`)."""
        try:
            return ImageFont.load_default(size=tam)
        except TypeError:
            return ImageFont.load_default()
    logo = Image.new("RGBA", (150, 150), (0, 0, 0, 0))
    d = ImageDraw.Draw(logo)
    d.rectangle([6, 6, 143, 143], outline=(255, 255, 255, 255), width=4)
    d.text((75, 60), "MARCA", fill=(255, 255, 255, 255), font=fuente(24), anchor="mm")
    d.text((75, 90), "EJEMPLO", fill=(255, 255, 255, 255), font=fuente(24), anchor="mm")
    logo.save(img / "logo.png")
    fav = Image.new("RGBA", (32, 32), (30, 80, 140, 255))
    ImageDraw.Draw(fav).text((16, 16), "M", fill=(255, 255, 255, 255), font=fuente(22), anchor="mm")
    fav.save(img / "favicon.png")
    nombres = [Path(r).name for r in archivos_del_repo() if r.startswith("site/assets/img/original/")]
    for i, nombre in enumerate(nombres):
        col = [(30, 80, 140), (40, 110, 80), (90, 90, 100), (140, 80, 40), (100, 50, 110)][i % 5]
        im = Image.new("RGB", (1200, 580), col)
        ImageDraw.Draw(im).text((600, 290), Path(nombre).stem.replace("-", " "), fill=(255, 255, 255), font=fuente(40), anchor="mm")
        im.save(img / "original" / nombre, quality=70)


def cita_excluido(texto):
    """True si el texto nombra algún script excluido (por su ruta `scripts/x` o `workers/api/test/x`)."""
    return any(e in texto for e in EXCLUIR_SCRIPTS if not e.endswith("/"))


def filtrar_pasos(texto):
    """Quita de `qa-all.sh` y de `ci.yml` lo que ejecuta scripts excluidos: la línea entera si es un `paso`, o solo el tramo si es una cadena `a && b && c`."""
    salida = []
    for linea in texto.splitlines():
        if not cita_excluido(linea):
            salida.append(linea)
        elif linea.lstrip().startswith("paso ") or " && " not in linea:
            continue
        else:
            sangria = linea[: len(linea) - len(linea.lstrip())]
            resto = linea.lstrip().split("   #", 1)
            trozos = [t for t in resto[0].split(" && ") if not cita_excluido(t)]
            if trozos:
                salida.append(sangria + " && ".join(trozos) + ("   #" + resto[1] if len(resto) > 1 else ""))
    return "\n".join(salida) + "\n"


def poner_plantillas(out):
    """Copia a la base lo propio de ella: `CLAUDE.md`, `LEEME-BASE.md`, `qa-all.sh`, `ci.yml`, la muestra, el renombrador y el buscador de restos."""
    pl = ROOT / "base/plantillas"
    for origen, destino in (("CLAUDE.md", "CLAUDE.md"), ("LEEME-BASE.md", "LEEME-BASE.md")):
        if (pl / origen).exists():
            shutil.copy2(pl / origen, out / destino)
    for rel, ajustes in (("scripts/qa-all.sh", (("las ~770 páginas", "todas las páginas"),)),
                         ("ci/ci.yml", (("working-directory: marcaejemplo-web", "working-directory: ."), ("Ajusta `working-directory` si la web no está en marcaejemplo-web/.", "Ajusta `working-directory` si la web no está en la raíz del repositorio.")))):
        t = filtrar_pasos(neutralizar((ROOT / rel).read_text(encoding="utf-8")))   # primero la marca (torivac-web → marcaejemplo-web) y luego los ajustes, que ya la usan
        for a, b in ajustes:
            t = t.replace(a, b)
        (out / rel).write_text(t, encoding="utf-8")
    (out / "base").mkdir(exist_ok=True)
    for nombre in ("generar_muestra.py", "renombrar_marca.py", "buscar_restos.py"):
        if (ROOT / "base" / nombre).exists():
            shutil.copy2(ROOT / "base" / nombre, out / "base" / nombre)


def vaciar_google(out):
    """Deja `site/google.config.json` sin identificadores (ni el archivo de verificación de Search Console de la marca original)."""
    import json
    p = out / "site/google.config.json"
    cfg = json.loads(p.read_text(encoding="utf-8"))
    cfg["searchConsole"]["htmlFile"] = ""
    p.write_text(json.dumps(cfg, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def ejecutar(out, *cmd, ok_codigos=(0,)):
    """Ejecuta un comando dentro de `out`, imprime sus últimas líneas y devuelve el código de salida."""
    p = subprocess.run(cmd, cwd=out, capture_output=True, text=True)
    cola = "\n".join((p.stdout + p.stderr).strip().splitlines()[-4:])
    print(f"  $ {' '.join(cmd)}  → {p.returncode}\n    " + cola.replace("\n", "\n    "))
    return p.returncode if p.returncode not in ok_codigos else 0


def datos_reales():
    """Cadenas de contacto REALES de la empresa (dirección, teléfono, correos, razón social) leídas del `meta.json` original, para rastrearlas en la base."""
    import json
    meta = json.loads((ROOT / "data/catalog/meta.json").read_text(encoding="utf-8"))
    cadenas = set()

    def recoge(x):
        """Añade a `cadenas` todos los textos (de 6 o más caracteres) de un valor JSON anidado."""
        if isinstance(x, str) and len(x.strip()) >= 6:
            cadenas.add(x.strip())
        elif isinstance(x, dict):
            for v in x.values():
                recoge(v)
        elif isinstance(x, list):
            for v in x:
                recoge(v)
    for k in ("legal_name", "contact", "order_recipients"):
        recoge(meta.get(k))
    for pie in (meta.get("footer") or {}).values():
        recoge([x for x in (pie.get("lines") or []) if any(c.isdigit() for c in x)])   # solo las líneas con dirección, teléfono o cifras
    return sorted(c for c in cadenas if not c.startswith(("©", "http")))


def buscar_restos(out):
    """Rastrea en `out` restos de la marca, de los identificadores de Google y de los datos de contacto reales de Torivac; devuelve {archivo: nº de líneas}."""
    restos = {}
    reales = datos_reales()
    rx_real = re.compile("|".join(re.escape(c) for c in reales), re.I) if reales else None
    for p in sorted(out.rglob("*")):
        if not p.is_file() or ".git" in p.parts or "node_modules" in p.parts or p.suffix.lower() in EXT_BINARIAS:
            continue
        try:
            n = sum(1 for linea in p.read_text(encoding="utf-8").splitlines() if RESTOS.search(linea) or (rx_real and rx_real.search(linea)))
        except (UnicodeDecodeError, OSError):
            continue
        if n and str(p.relative_to(out)) not in PERMITIDOS:
            restos[str(p.relative_to(out))] = n
    return restos


def empaquetar(out, destino):
    """Comprime `out` (sin dist ni node_modules) en un .zip con la carpeta raíz `base-web/`."""
    destino = Path(destino)
    destino.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(destino, "w", zipfile.ZIP_DEFLATED) as z:
        for p in sorted(out.rglob("*")):
            if p.is_file() and "node_modules" not in p.parts and "dist" not in p.relative_to(out).parts[:1] and "__pycache__" not in p.parts:
                z.write(p, Path("base-web") / p.relative_to(out))
    return destino


def main():
    """Punto de entrada: copia, neutraliza, genera la muestra, compila, regenera índices, rastrea restos y (opcional) empaqueta."""
    ap = argparse.ArgumentParser(description="Genera la base limpia (sin datos ni marca de Torivac)")
    ap.add_argument("--out", required=True, help="carpeta de salida (debe estar vacía o no existir)")
    ap.add_argument("--zip", help="además, empaquetar el resultado en este .zip")
    a = ap.parse_args()
    out = Path(a.out).resolve()
    if out.exists() and any(out.iterdir()):
        sys.exit(f"✗ {out} no está vacía: usa otra carpeta o bórrala")
    out.mkdir(parents=True, exist_ok=True)
    n_ok, n_ex = copiar_proyecto(out)
    print(f"copiados {n_ok} archivos · excluidos {n_ex} (de Torivac)")
    aplicar_descripciones(out)
    imagenes_de_relleno(out)
    poner_plantillas(out)
    vaciar_google(out)
    fallos = 0
    fallos += bool(ejecutar(out, sys.executable, "-I", "base/generar_muestra.py", f"--out={out}"))
    fallos += bool(ejecutar(out, "node", "site/build.mjs", "--base=https://ejemplo-marca.test", "--php-api", "--out=" + str(out / "dist")))
    fallos += bool(ejecutar(out, sys.executable, "-I", "scripts/gen_code_index.py"))
    ejecutar(out, "node", "scripts/audit_i18n.mjs")
    restos = buscar_restos(out)
    print(f"\nrestos de marca/IDs: {sum(restos.values())} líneas en {len(restos)} archivos")
    for f, n in sorted(restos.items(), key=lambda kv: -kv[1])[:25]:
        print(f"  {n:4d}  {f}")
    if a.zip:
        print("zip:", empaquetar(out, a.zip))
    sys.exit(1 if fallos else 0)


if __name__ == "__main__":
    main()
