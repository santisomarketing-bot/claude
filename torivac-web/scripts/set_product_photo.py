#!/usr/bin/env python3
"""Cambiar la foto de un producto (o quitar el cambio) sin tocar products.json.

  python3 -I scripts/set_product_photo.py --buscar=variador            # encuentra el producto: id, nombre, fotos actuales
  python3 -I scripts/set_product_photo.py --producto=16633 --foto=nueva.jpg
  python3 -I scripts/set_product_photo.py --producto=variador-de-tension-portatil --foto=a.jpg --foto=b.jpg --modo=galeria
  python3 -I scripts/set_product_photo.py --producto=16633 --deshacer  # vuelve a la foto original
  python3 -I scripts/set_product_photo.py --lista                      # qué productos tienen la foto cambiada

--producto acepta el id, la URL corta en castellano (slug), el SKU o la referencia de una variante.
--modo: principal (por defecto: sustituye la foto principal y deja el resto), galeria (sustituye todas), anadir (al final), primera (delante de las que hay).
--alt / --alt-en / --alt-fr / --alt-de: texto alternativo de la foto; sin ellos se usa el nombre del producto en cada idioma.

Qué hace: abre la foto (corrige la orientación del móvil), la guarda como WebP de hasta 1200 px y su miniatura de 480 px en site/assets/media/foto-<id>-<huella>.webp, prepara la miniatura de 96 px
del PDF del presupuesto y anota la regla en data/catalog/product-images.curated.json. Al compilar (site/lib/product-images.mjs) la web usa la foto nueva en ficha, listados, categorías, JSON-LD,
sitemap de imágenes y presupuesto; products.json no se toca y deshacer es borrar la regla. Una segunda ejecución sobre el mismo producto SUSTITUYE su regla (para dos fotos, dos --foto).
Después hay que compilar y publicar como cualquier cambio de la web. Con --root=<carpeta> trabaja sobre otra copia del proyecto (lo usan las pruebas).
"""
import argparse
import base64
import datetime
import hashlib
import io
import json
import sys
from pathlib import Path

from PIL import Image, ImageOps

MODOS = {"principal": "main", "galeria": "gallery", "anadir": "add", "primera": "first"}
LANGS = ("es", "en", "fr", "de")
LADO_MIN = 300      # por debajo, la foto es una miniatura: se rechaza
LADO_AVISO = 800    # por debajo, se acepta pero se avisa (el zoom de la ficha saldrá borroso)
DOC = ("Fotos de producto cambiadas a mano. NO se edita a mano: lo escribe scripts/set_product_photo.py "
       "(python3 -I scripts/set_product_photo.py --producto=<id|slug|sku> --foto=<archivo>). Se aplica en memoria al compilar "
       "(site/lib/product-images.mjs); los JSON de products.json no se tocan. Para volver a la foto original: --deshacer.")


class Fallo(Exception):
    """Error explicable al equipo (producto que no existe, foto ilegible…): se imprime sin traza y sale con código 2."""


def rutas(root):
    """Rutas del proyecto bajo `root`: catálogo, archivo de reglas y carpeta de medios."""
    cat = root / "data" / "catalog"
    return {"productos": cat / "products.json", "reglas": cat / "product-images.curated.json", "media": root / "site" / "assets" / "media"}


def cargar_productos(rt):
    """Lee products.json (lista de productos)."""
    if not rt["productos"].exists():
        raise Fallo(f"no encuentro {rt['productos']}")
    return json.loads(rt["productos"].read_text(encoding="utf-8"))


def cargar_reglas(rt):
    """Lee el archivo de reglas (o uno vacío si aún no existe) → dict con `_doc` y `products`."""
    if rt["reglas"].exists():
        d = json.loads(rt["reglas"].read_text(encoding="utf-8"))
        d.setdefault("products", [])
        return d
    return {"_doc": DOC, "products": []}


def guardar_reglas(rt, datos):
    """Escribe el archivo de reglas ordenado por producto, con sangría y salto de línea final."""
    datos["_doc"] = DOC
    datos["products"] = sorted(datos["products"], key=lambda r: r["product_id"])
    rt["reglas"].parent.mkdir(parents=True, exist_ok=True)
    rt["reglas"].write_text(json.dumps(datos, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def nombre_es(p):
    """Nombre del producto en castellano."""
    return (p.get("name") or {}).get("es") or f"producto {p['id']}"


def buscar(productos, texto):
    """Productos cuyo id, nombre, slug, SKU o referencia de variante contienen `texto` (sin distinguir mayúsculas)."""
    q = str(texto).strip().lower()
    out = []
    for p in productos:
        pistas = [str(p["id"]), nombre_es(p), (p.get("slug") or {}).get("es") or "", str(p.get("sku") or "")]
        pistas += [str(v.get("ref") or "") for v in p.get("variants", [])]
        if any(q and q in x.lower() for x in pistas):
            out.append(p)
    return out


def resolver(productos, ref):
    """El producto que nombra `ref`: id exacto, slug exacto, SKU exacto o referencia exacta de una variante; si no hay uno solo, explica qué pasa."""
    r = str(ref).strip()
    exactos = [p for p in productos if str(p["id"]) == r or (p.get("slug") or {}).get("es") == r or (p.get("sku") and str(p["sku"]) == r)
               or any(str(v.get("ref")) == r for v in p.get("variants", []))]
    if len(exactos) == 1:
        return exactos[0]
    if len(exactos) > 1:
        raise Fallo(f"«{r}» coincide con varios productos ({', '.join(str(p['id']) for p in exactos)}); use el id")
    parecidos = buscar(productos, r)[:8]
    pista = "; parecidos: " + ", ".join(f"{p['id']} ({nombre_es(p)})" for p in parecidos) if parecidos else ""
    raise Fallo(f"no encuentro ningún producto «{r}»{pista}. Pruebe --buscar=<texto>")


def miniatura_pdf(im, lado=96):
    """Miniatura cuadrada `lado`×`lado` en JPEG (fondo blanco, imagen centrada) como URI data:, igual que scripts/make_thumbs.py, para el PDF del presupuesto."""
    if im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA")
        fondo = Image.new("RGB", im.size, "white")
        fondo.paste(im, mask=im.split()[-1])
        im = fondo
    im = im.convert("RGB")
    im.thumbnail((lado, lado))
    lienzo = Image.new("RGB", (lado, lado), "white")
    lienzo.paste(im, ((lado - im.width) // 2, (lado - im.height) // 2))
    b = io.BytesIO()
    lienzo.save(b, "JPEG", quality=72, optimize=True)
    return "data:image/jpeg;base64," + base64.b64encode(b.getvalue()).decode()


def preparar_foto(ruta, pid, media, avisos):
    """Convierte la foto `ruta` en los archivos del sitio y devuelve su registro {file, thumb, w, h, pdf_thumb}; añade a `avisos` lo que el equipo debe saber."""
    ruta = Path(ruta)
    if not ruta.is_file():
        raise Fallo(f"no existe la foto {ruta}")
    crudo = ruta.read_bytes()
    try:
        im = Image.open(io.BytesIO(crudo))
        im.load()
    except Exception as e:  # noqa: BLE001
        raise Fallo(f"{ruta.name} no se puede abrir como imagen ({type(e).__name__}); use JPG, PNG o WebP") from e
    im = ImageOps.exif_transpose(im)
    alfa = im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info)
    im = im.convert("RGBA" if alfa else "RGB")
    if max(im.size) < LADO_MIN:
        raise Fallo(f"{ruta.name} mide {im.width}×{im.height} px: es demasiado pequeña (mínimo {LADO_MIN} px de lado; mejor 1000 px o más)")
    if max(im.size) < LADO_AVISO:
        avisos.append(f"{ruta.name} mide {im.width}×{im.height} px: se verá borrosa al ampliar la ficha (lo ideal es 1000 px o más)")
    huella = hashlib.sha256(crudo).hexdigest()[:8]
    grande = im.copy()
    grande.thumbnail((1200, 1200))
    peque = im.copy()
    peque.thumbnail((480, 480))
    media.mkdir(parents=True, exist_ok=True)
    f_big, f_th = f"foto-{pid}-{huella}.webp", f"foto-{pid}-{huella}-t.webp"
    grande.save(media / f_big, "WEBP", quality=82, method=4)
    peque.save(media / f_th, "WEBP", quality=78, method=4)
    return {"file": f"assets/media/{f_big}", "thumb": f"assets/media/{f_th}", "w": grande.width, "h": grande.height, "pdf_thumb": miniatura_pdf(im)}


def textos_alt(p, args, n, total):
    """Texto alternativo en los cuatro idiomas: el indicado con --alt* o el nombre del producto; con varias fotos, la n-ésima lleva « (n)»."""
    nombres = p.get("name") or {}
    elegido = {"es": args.alt, "en": args.alt_en, "fr": args.alt_fr, "de": args.alt_de}
    out = {}
    for l in LANGS:
        t = elegido[l] or nombres.get(l) or nombre_es(p)
        out[l] = t.strip() + (f" ({n})" if total > 1 and n > 1 else "")
    return out


def referenciados(datos):
    """Conjunto de archivos (grande y miniatura) que alguna regla usa."""
    return {x for r in datos["products"] for im in r.get("images", []) for x in (im.get("file"), im.get("thumb")) if x}


def limpiar_huerfanos(rt, datos, pid):
    """Borra de site/assets/media los foto-<pid>-* que ya ninguna regla usa; devuelve cuántos."""
    vivos = referenciados(datos)
    n = 0
    for f in sorted(rt["media"].glob(f"foto-{pid}-*.webp")):
        if f"assets/media/{f.name}" not in vivos:
            f.unlink()
            n += 1
    return n


def aplicar(rt, productos, args):
    """Anota la regla de `args.producto` con las fotos de `args.foto` (sustituye la que hubiera); devuelve (producto, regla, avisos, borrados)."""
    p = resolver(productos, args.producto)
    if not args.foto:
        raise Fallo("falta --foto=<archivo> (o --deshacer para volver a la original)")
    avisos = []
    modo = MODOS[args.modo]
    if modo == "main" and len(args.foto) != 1:
        raise Fallo("el modo «principal» sustituye una sola foto; para varias use --modo=galeria, anadir o primera")
    imgs = []
    for i, f in enumerate(args.foto, 1):
        reg = preparar_foto(f, p["id"], rt["media"], avisos)
        reg["alt"] = textos_alt(p, args, i, len(args.foto))
        imgs.append(reg)
    datos = cargar_reglas(rt)
    datos["products"] = [r for r in datos["products"] if r["product_id"] != p["id"]]
    regla = {"product_id": p["id"], "producto": nombre_es(p), "mode": modo, "images": imgs, "why": args.motivo or "cambio de foto pedido por el equipo", "date": datetime.date.today().isoformat()}
    datos["products"].append(regla)
    guardar_reglas(rt, datos)
    return p, regla, avisos, limpiar_huerfanos(rt, datos, p["id"])


def deshacer(rt, productos, ref):
    """Quita la regla del producto `ref` y borra sus archivos; devuelve (producto, había_regla, borrados)."""
    p = resolver(productos, ref)
    datos = cargar_reglas(rt)
    antes = len(datos["products"])
    datos["products"] = [r for r in datos["products"] if r["product_id"] != p["id"]]
    guardar_reglas(rt, datos)
    return p, len(datos["products"]) < antes, limpiar_huerfanos(rt, datos, p["id"])


def main(argv=None):
    """Punto de entrada: interpreta las opciones y ejecuta buscar, lista, deshacer o cambio de foto; devuelve 0 si fue bien y 2 si hubo un fallo explicable."""
    ap = argparse.ArgumentParser(description="Cambia la foto de un producto sin tocar products.json (ver la cabecera del archivo).")
    ap.add_argument("--producto", help="id, slug en castellano, SKU o referencia de variante")
    ap.add_argument("--foto", action="append", default=[], help="archivo de la foto nueva (repetir para varias)")
    ap.add_argument("--modo", choices=sorted(MODOS), default="principal")
    ap.add_argument("--alt", help="texto alternativo en castellano (por defecto el nombre del producto)")
    ap.add_argument("--alt-en")
    ap.add_argument("--alt-fr")
    ap.add_argument("--alt-de")
    ap.add_argument("--motivo", help="para qué se cambia (queda anotado en la regla)")
    ap.add_argument("--deshacer", action="store_true", help="quita el cambio del producto y vuelve a su foto original")
    ap.add_argument("--buscar", help="busca productos por texto (id, nombre, slug, SKU o referencia)")
    ap.add_argument("--lista", action="store_true", help="lista los productos con la foto cambiada")
    ap.add_argument("--root", default=str(Path(__file__).resolve().parent.parent), help="carpeta del proyecto (para pruebas)")
    args = ap.parse_args(argv)
    rt = rutas(Path(args.root))
    try:
        productos = cargar_productos(rt)
        if args.buscar:
            for p in buscar(productos, args.buscar)[:30]:
                print(f"{p['id']:>6} · {nombre_es(p)} · fotos: {len(p.get('images') or [])} · {(p.get('slug') or {}).get('es')}")
            return 0
        if args.lista:
            reglas = cargar_reglas(rt)["products"]
            print("\n".join(f"{r['product_id']:>6} · {r.get('producto', '')} · {r['mode']} · {len(r['images'])} foto(s) · {r.get('date', '')} · {r.get('why', '')}" for r in reglas) or "ningún producto tiene la foto cambiada")
            return 0
        if not args.producto:
            raise Fallo("falta --producto (use --buscar=<texto> para encontrarlo)")
        if args.deshacer:
            p, habia, borrados = deshacer(rt, productos, args.producto)
            print(f"✓ {nombre_es(p)} (id {p['id']}): " + ("vuelve a su foto original" if habia else "no tenía ningún cambio de foto") + f" · {borrados} archivo(s) borrado(s)")
            return 0
        p, regla, avisos, borrados = aplicar(rt, productos, args)
        for a in avisos:
            print("⚠ " + a)
        print(f"✓ {nombre_es(p)} (id {p['id']}): {len(regla['images'])} foto(s), modo {args.modo}" + (f" · {borrados} archivo(s) anterior(es) borrado(s)" if borrados else ""))
        for im in regla["images"]:
            print(f"    {im['file']} ({im['w']}×{im['h']})")
        print("  Siguiente paso: compilar (node site/build.mjs --out=/tmp/dist) para verla, y publicar como cualquier cambio de la web. Para volver atrás: --deshacer.")
        return 0
    except Fallo as e:
        print(f"✗ {e}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
