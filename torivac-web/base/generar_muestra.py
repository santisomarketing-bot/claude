#!/usr/bin/env python3
"""[BASE-MUESTRA] Genera el catálogo de EJEMPLO de la base limpia (sin nada de la marca original): `data/catalog/*.json` y las imágenes de relleno.

  python3 -I base/generar_muestra.py --out=<carpeta del proyecto base>

Qué escribe (todo inventado, en los 4 idiomas): meta.json (marca `MarcaEjemplo`, dominio `ejemplo-marca.test`, sin teléfonos ni correos reales),
3 categorías (una con subcategoría), 5 productos, páginas (portada, contacto, legales, blog) y 2 entradas, más los JSON vacíos que la compilación admite
(sin propuestas, sin precios, sin reglas curadas) y las imágenes de relleno (logo, favicon, fotos de producto) hechas con Pillow.
Sirve para que `node site/build.mjs` compile y se vea algo desde el minuto cero; se sustituye por los datos reales con la fase F1/F2 del Archivo Maestro.
Funciones: lg · nav_de · cat · prod · pagina · bloques · portada_home · escribir · imagen · main
"""
import argparse
import json
from pathlib import Path

LANGS = {"es": "", "en": "/en", "fr": "/fr", "de": "/de"}
# Números de producto de la muestra. Son los que las pruebas del Worker (workers/api/test) usan como «referencias del catálogo» (P16633, P8339…):
# así esas pruebas siguen pasando con la muestra sin tocarlas. Al poner el catálogo real se cambian las pruebas por las referencias de la marca nueva.
IDS = [16633, 8339, 8340, 884, 15355, 932]
DOM = "https://ejemplo-marca.test"
MARCA = "MarcaEjemplo"


RELLENO = {"es": "Texto de ejemplo: sustituir por el contenido real. ", "en": "Example text: replace with the real content. ",
                 "fr": "Texte d'exemple : à remplacer par le contenu réel. ", "de": "Beispieltext: durch den echten Inhalt ersetzen. "}


def lg(es, en, fr, de):
    """Un texto en los cuatro idiomas."""
    return {"es": es, "en": en, "fr": fr, "de": de}


def bloques(texto_por_idioma, lang):
    """Lista de bloques de contenido (un párrafo) en el idioma dado."""
    return [{"t": "p", "h": texto_por_idioma[lang]}]


def imagen(out, nombre, color, rotulo, w=800, h=800):
    """Crea una imagen de relleno `assets/media/<nombre>.webp` y su miniatura `-t.webp`; devuelve el dict `img` que usa el catálogo."""
    from PIL import Image, ImageDraw
    media = Path(out) / "site/assets/media"
    media.mkdir(parents=True, exist_ok=True)
    im = Image.new("RGB", (w, h), color)
    d = ImageDraw.Draw(im)
    d.rectangle([w * 0.08, h * 0.08, w * 0.92, h * 0.92], outline=(255, 255, 255), width=6)
    d.text((w * 0.14, h * 0.46), rotulo, fill=(255, 255, 255))
    im.save(media / f"{nombre}.webp", quality=70)
    im.resize((w // 4, h // 4)).save(media / f"{nombre}-t.webp", quality=60)
    return {"file": f"assets/media/{nombre}.webp", "thumb": f"assets/media/{nombre}-t.webp", "w": w, "h": h, "src": f"{DOM}/wp-content/uploads/{nombre}.jpg"}


def cat(cid, parent, slug_es, nombres, img):
    """Una categoría con rutas en los cuatro idiomas (`/categoria-producto/<slug>/`)."""
    slug = {l: f"{slug_es}-{l}" if l != "es" else slug_es for l in LANGS}
    ruta = {l: f"{LANGS[l]}/categoria-producto/{slug[l]}/" for l in LANGS}
    desc = lg("Texto de ejemplo de la categoría.", "Example category text.", "Texte d'exemple de la catégorie.", "Beispieltext der Kategorie.")
    return {"id": cid, "parent": parent, "count": 0, "slug": slug, "name": nombres, "path": ruta, "description": {l: bloques(desc, l) for l in LANGS},
            "legacy_ids": [], "image": img, "seo": {"es": {"title": f"{nombres['es']} - {MARCA}", "description": f"Descripción de ejemplo de la categoría {nombres['es']}, con más de cincuenta caracteres para la meta descripción."}}, "ids": {}, "matched_by": {}}


def prod(pid, nombres, cats, img, relacionados):
    """Un producto de ejemplo con nombre, textos y fotos en los cuatro idiomas."""
    slug = {l: f"producto-ejemplo-{pid}" for l in LANGS}
    corto = lg("Resumen de ejemplo del producto.", "Example product summary.", "Résumé d'exemple du produit.", "Beispielzusammenfassung des Produkts.")
    largo = lg("Descripción de ejemplo del producto: sustituir por el texto real de la marca.", "Example product description: replace with the brand's real text.",
               "Description d'exemple du produit : à remplacer par le texte réel de la marque.", "Beispielbeschreibung des Produkts: durch den echten Markentext ersetzen.")
    return {"id": pid, "sku": f"EJ-{pid}", "type": "simple", "slug": slug, "path": {l: f"{LANGS[l]}/product/{slug[l]}/" for l in LANGS}, "name": nombres,
            "short": {l: bloques(corto, l) for l in LANGS}, "description": {l: bloques(largo, l) for l in LANGS},
            "seo": {l: {"title": f"{nombres[l]} - {MARCA}", "description": f"{largo[l]} {nombres[l]}."} for l in LANGS},
            "source_url": {l: f"{DOM}{LANGS[l]}/product/{slug[l]}/" for l in LANGS}, "translation_status": {l: "ok" for l in LANGS},
            "images": [dict(img, alt=nombres, id=pid)], "category_ids": cats, "attributes": [], "pdfs": [], "voltage_tags": [], "variants": [], "power": None, "related": relacionados}


def pagina(kind, lang, ruta, titulo, parrafos, alternos, extra=None):
    """Una página (o entrada) con una sección de texto; `alternos` = {idioma: ruta} para hreflang."""
    sec = [{"id": "s1", "form": False, "bg": None, "blocks": [{"t": "h", "l": 2, "x": titulo}] + [{"t": "p", "h": p} for p in parrafos]}]
    d = {"kind": kind, "lang": lang, "path": ruta, "title": f"{MARCA} - {titulo}", "meta_description": f"{titulo}: texto de ejemplo de la página, de más de cincuenta caracteres para la meta descripción.",
         "alternates": alternos, "source_url": f"{DOM}{ruta}", "elementor_id": "0", "sections": sec}
    d.update(extra or {})
    return d


def portada_home(lang, foto, icono, nombres_cat, cuadrada=None):
    """Siete secciones (portada, fabricación, fábrica, servicios, catálogo, presentación y contacto) y la lista `services` que exige la plantilla de la portada. `foto` va de fondo de la primera; `cuadrada` (o `foto`) en las rejillas de fotos, que se ven en casillas cuadradas."""
    t = {"es": ("título de la portada", "Antetítulo", "Subtítulo", "Fabricación a medida", "Nuestra fábrica", "Servicios", "Catálogo", "Presentación", "Contacto", "Escríbenos", "Ver productos", "Foto de ejemplo"),
         "en": ("home page title", "Kicker", "Subtitle", "Made-to-order manufacturing", "Our factory", "Services", "Catalogue", "About us", "Contact", "Write to us", "See products", "Example photo"),
         "fr": ("titre de la page d'accueil", "Surtitre", "Sous-titre", "Fabrication sur mesure", "Notre usine", "Services", "Catalogue", "Présentation", "Contact", "Écrivez-nous", "Voir les produits", "Photo d'exemple"),
         "de": ("Titel der Startseite", "Dachzeile", "Untertitel", "Maßfertigung", "Unsere Fabrik", "Leistungen", "Katalog", "Vorstellung", "Kontakt", "Schreiben Sie uns", "Produkte ansehen", "Beispielfoto")}[lang]
    titulo, ante, sub, fab, fabrica, serv, cat_, pres, cont, escr, ver, foto_alt = t
    h = lambda nivel, x: {"t": "h", "l": nivel, "x": x}
    p = {"t": "p", "h": RELLENO[lang].strip()}
    b = {"t": "btn", "x": ver, "href": f"{DOM}{LANGS[lang]}/", "pdf": False}
    cu = cuadrada or foto
    im = {"t": "img", "src": cu["src"], "alt": foto_alt, "href": None, "w": cu["w"], "h": cu["h"], "img": cu}
    sec = lambda sid, bl, bg=None: {"id": sid, "form": False, "bg": bg, "blocks": bl}
    secciones = [sec("h0", [h(1, f"{MARCA}: {titulo}"), p, b], foto), sec("h1", [im, h(4, ante), h(2, fab), p, b]), sec("h2", [h(2, fabrica), h(4, sub), p, b, im, im]),
                 sec("h3", [h(4, ante), h(2, serv)]), sec("h4", [h(4, ante), h(2, cat_), p, b]), sec("h5", [im, h(4, ante), h(2, pres), p]), sec("h6", [h(4, cont), h(2, escr)])]
    secciones[6]["form"] = True
    return {"sections": secciones, "services": [{"title": n, "href": f"{DOM}{LANGS[lang]}/", "icon": icono} for n in nombres_cat]}


def nav_de(lang, nombres, pages):
    """Menú de siete ítems en el orden fijo de la plantilla: inicio, empresa, productos, proyectos, catálogo (PDF), blog y contacto."""
    pre = LANGS[lang]
    rutas = [("/", pre + "/" if pre else "/"), ("/empresa/", pre + "/empresa/"), (None, pre + "/productos/"), ("/proyectos/", pre + "/proyectos/"), (None, f"{DOM}/wp-content/uploads/catalogo-ejemplo-{lang}.pdf"), ("/blog/", pre + "/blog/"), ("/contacto/", pre + "/contacto/")]
    etiquetas = {"es": ("Inicio", "Empresa", "Productos", "Proyectos", "Catálogo", "Blog", "Contacto"), "en": ("Home", "Company", "Products", "Projects", "Catalogue", "Blog", "Contact"),
                 "fr": ("Accueil", "Entreprise", "Produits", "Projets", "Catalogue", "Blog", "Contact"), "de": ("Startseite", "Unternehmen", "Produkte", "Projekte", "Katalog", "Blog", "Kontakt")}[lang]
    return [{"label": e, "href": (h if h.startswith("http") else DOM + h)} for e, (_, h) in zip(etiquetas, rutas)]


def escribir(out, nombre, datos):
    """Escribe `data/catalog/<nombre>` como JSON legible."""
    p = Path(out) / "data/catalog" / nombre
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(datos, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def main():
    """Genera el catálogo de ejemplo y las imágenes de relleno en `--out`."""
    ap = argparse.ArgumentParser(description="Catálogo de ejemplo de la base limpia")
    ap.add_argument("--out", required=True, help="carpeta del proyecto base")
    out = Path(ap.parse_args().out)
    azul, verde, gris = (30, 80, 140), (40, 110, 80), (90, 90, 100)
    portada = imagen(out, "ej-portada", azul, "Portada de ejemplo", 1600, 900)
    cuadrada = imagen(out, "ej-portada-cuadrada", verde, "Foto de ejemplo", 900, 900)   # las rejillas de la portada son cuadradas: una foto apaisada saldría recortada
    icono = imagen(out, "ej-icono", azul, "Icono", 80, 80)
    i1, i2, i3 = imagen(out, "ej-categoria-a", azul, "Categoria A"), imagen(out, "ej-categoria-b", verde, "Categoria B"), imagen(out, "ej-categoria-a1", gris, "Subcategoria A1")
    fotos = [imagen(out, f"ej-producto-{n}", c, f"Producto {n}") for n, c in zip(range(1, 7), (azul, verde, gris, azul, verde, gris))]
    cats = [cat(1, 0, "familia-a", lg("Familia A", "Family A", "Famille A", "Familie A"), i1), cat(2, 1, "subfamilia-a1", lg("Subfamilia A1", "Subfamily A1", "Sous-famille A1", "Unterfamilie A1"), i3),
            cat(3, 0, "familia-b", lg("Familia B", "Family B", "Famille B", "Familie B"), i2)]
    reparto = [[1], [2], [2], [3], [3], [3]]
    prods = [prod(IDS[n - 1], lg(f"Producto de ejemplo {n}", f"Example product {n}", f"Produit d'exemple {n}", f"Beispielprodukt {n}"), reparto[n - 1], fotos[n - 1], [IDS[m - 1] for m in (1, 2, 3) if m != n]) for n in range(1, 7)]
    for c in cats:
        c["count"] = sum(1 for p in prods if c["id"] in p["category_ids"])
    nombre_pag = {"/": lg("Inicio", "Home", "Accueil", "Startseite"), "/contacto/": lg("Contacto", "Contact", "Contact", "Kontakt"), "/aviso-legal/": lg("Aviso legal", "Legal notice", "Mentions légales", "Impressum"),
                  "/politica-de-cookies/": lg("Política de cookies", "Cookie policy", "Politique de cookies", "Cookie-Richtlinie"),
                  "/politica-de-privacidad/": lg("Política de privacidad", "Privacy policy", "Politique de confidentialité", "Datenschutz"), "/declaracion-de-accesibilidad/": lg("Declaración de accesibilidad", "Accessibility statement", "Déclaration d'accessibilité", "Barrierefreiheit"),
                  "/empresa/": lg("Empresa", "Company", "Entreprise", "Unternehmen"), "/proyectos/": lg("Proyectos", "Projects", "Projets", "Projekte"), "/blog/": lg("Blog", "Blog", "Blog", "Blog"), "/entrada-ejemplo-1/": lg("Entrada de ejemplo 1", "Example post 1", "Article d'exemple 1", "Beispielbeitrag 1"), "/entrada-ejemplo-2/": lg("Entrada de ejemplo 2", "Example post 2", "Article d'exemple 2", "Beispielbeitrag 2")}
    pages = {l: {} for l in LANGS}
    for ruta, t in nombre_pag.items():
        for l in LANGS:
            r = (LANGS[l] + ruta) if ruta != "/" else (LANGS[l] + "/" if LANGS[l] else "/")
            alt = {m: ((LANGS[m] + ruta) if ruta != "/" else (LANGS[m] + "/" if LANGS[m] else "/")) for m in LANGS if m != l}
            kind = "home" if ruta == "/" else "post" if ruta.startswith("/entrada") else "page"
            extra = None
            if kind == "post":
                extra = {"date": "2026-01-10T10:00:00", "modified": "2026-01-10T10:00:00", "wp_id": 1, "featured": portada, "excerpt": "Resumen de ejemplo de la entrada."}
            pages[l][r] = pagina(kind, l, r, t[l], [RELLENO[l] * 3], alt, extra)
            if kind == "home":
                pages[l][r].update(portada_home(l, portada, icono, [c["name"][l] for c in cats], cuadrada))
    escribir(out, "meta.json", {"name": MARCA, "legal_name": f"{MARCA} S.L.", "price_mode": "demo", "currency": "EUR", "llms_summary": "empresa de ejemplo: sustituir por una frase real sobre a qué se dedica la marca y qué productos vende",
             "languages": [{"code": l, "prefix": p, "label": n} for (l, p), n in zip(LANGS.items(), ("Español", "English", "Français", "Deutsch"))],
             "contact": {"address": ["Calle Ejemplo 1", "00000 Ciudad"], "phone": "+00 000 000 000", "email": "info@ejemplo-marca.test"},
             "order_recipients": {"to": ["info@ejemplo-marca.test"], "status": "EJEMPLO: sustituir por los destinatarios reales"},
             "nav": {l: nav_de(l, nombre_pag, pages) for l in LANGS},
             "footer": {l: {"lines": ["Calle Ejemplo 1", "00000 Ciudad", f"© 2026 {MARCA}.", {"es": "Desarrollado por", "en": "Developed by", "fr": "Développé par", "de": "Entwickelt von"}[l]], "links": [{"label": nombre_pag[r][l], "href": f"{DOM}{LANGS[l]}{r}"} for r in ("/aviso-legal/", "/politica-de-privacidad/", "/declaracion-de-accesibilidad/")]} for l in LANGS},
             "catalogs": {}, "generated_by": "base/generar_muestra.py"})
    escribir(out, "categories.json", cats)
    escribir(out, "products.json", prods)
    escribir(out, "pages.json", pages)
    escribir(out, "product-images.curated.json", {"_doc": "Fotos de producto cambiadas a mano. NO se edita a mano: lo escribe scripts/set_product_photo.py (python3 -I scripts/set_product_photo.py --producto=<id|slug|sku> --foto=<archivo>). Se aplica en memoria al compilar (site/lib/product-images.mjs).", "products": []})
    escribir(out, "seo-overrides.json", {"_doc": "Decisiones de SEO que cambian lo que muestra la web respecto a la original. home_title: título (<title>) de la portada por idioma. Vacío en la base."})
    escribir(out, "content-overrides.json", {"_doc": "Decisiones documentadas que cambian lo que muestra la web respecto a la original (hide_table, etc.). Vacío en la base.", "overrides": []})
    propuestas = [{"status": "pending", "type": "legal", "lang": "es", "product_name": "Aviso legal (/aviso-legal/)", "field": "unverified_claim", "title": "Aviso legal: texto de ejemplo sin datos del titular",
                   "web_value": "Texto de ejemplo.", "pdf_value": None, "severity": "alta", "recommendation": "Ejemplo de propuesta: revisar con quien lleve lo legal y completar los datos del titular.", "confidence": "alta",
                   "evidence": {"source": "base/generar_muestra.py"}, "id": "PR-00001"},
                  {"status": "pending", "type": "missing_translation", "lang": "en", "product_name": "Producto de ejemplo 1", "field": "short", "title": "Producto de ejemplo 1: falta la descripción corta en inglés",
                   "web_value": None, "pdf_value": None, "severity": "media", "recommendation": "Ejemplo de propuesta: pedir la traducción al cliente.", "confidence": "alta", "evidence": {"source": "base/generar_muestra.py"}, "id": "PR-00002"}]
    for nombre, vacio in (("proposals.json", propuestas), ("voltage-tags.json", []), ("thumbs.json", {}), ("image-map.json", {}), ("prices.json", {"updated_at": None, "source": "none", "currency": "EUR", "mode": "demo", "items": {}})):
        escribir(out, nombre, vacio)
    print(f"muestra escrita en {out}: {len(cats)} categorías, {len(prods)} productos, {sum(len(v) for v in pages.values())} páginas")


if __name__ == "__main__":
    main()
