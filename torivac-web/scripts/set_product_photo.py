#!/usr/bin/env python3
"""Cambiar la foto de un producto, colgarle un vídeo en la galería (o quitar el cambio) sin tocar products.json.

  python3 -I scripts/set_product_photo.py --buscar=variador            # encuentra el producto: id, nombre, fotos actuales
  python3 -I scripts/set_product_photo.py --producto=16633 --foto=nueva.jpg
  python3 -I scripts/set_product_photo.py --producto=variador-de-tension-portatil --foto=a.jpg --foto=b.jpg --modo=galeria
  python3 -I scripts/set_product_photo.py --producto=16633 --video=demo.mp4    # cuelga el vídeo en la galería (se comprime a 720p y se le saca un póster)
  python3 -I scripts/set_product_photo.py --producto=16633 --quitar-video     # quita solo el vídeo
  python3 -I scripts/set_product_photo.py --producto=16633 --deshacer  # vuelve a la foto original (y quita el vídeo)
  python3 -I scripts/set_product_photo.py --lista                      # qué productos tienen la foto cambiada

--producto acepta el id, la URL corta en castellano (slug), el SKU o la referencia de una variante.
--modo: principal (por defecto: sustituye la foto principal y deja el resto), galeria (sustituye todas), anadir (al final), primera (delante de las que hay).
--alt / --alt-en / --alt-fr / --alt-de: texto alternativo de la foto; sin ellos se usa el nombre del producto en cada idioma.
--video: vídeo de la galería (MP4, MOV, WebM…; hace falta ffmpeg). Se convierte a MP4 H.264 de hasta 1280 px con el audio en AAC y «faststart» (empieza a verse sin bajarlo entero), y se le saca un póster. --video-alt: título en castellano
(por defecto «Vídeo de <producto>»; en los demás idiomas, «Video: …», «Vidéo : …»). --sin-audio lo deja mudo y --poster-seg=N elige el segundo del póster (por defecto 3; si sale en blanco, el script lo avisa). Con --video y sin --foto, las fotos del cambio anterior se conservan;
con --foto y sin --video, se conserva el vídeo. El vídeo exige que la ficha tenga al menos una foto.

Qué hace: abre la foto (corrige la orientación del móvil), la guarda como WebP de hasta 1200 px y su miniatura de 480 px en site/assets/media/foto-<id>-<huella>.webp, prepara la miniatura de 96 px
del PDF del presupuesto y anota la regla en data/catalog/product-images.curated.json. El vídeo queda en site/assets/media/video-<id>-<huella>.mp4 con su póster (video-<id>-<huella>-poster.webp). Al compilar (site/lib/product-images.mjs) la web usa la foto nueva en ficha, listados, categorías, JSON-LD,
sitemap de imágenes y presupuesto; products.json no se toca y deshacer es borrar la regla. Una segunda ejecución sobre el mismo producto SUSTITUYE lo que se le pase de nuevo (fotos o vídeo; para dos fotos, dos --foto).
Después hay que compilar y publicar como cualquier cambio de la web. Con --root=<carpeta> trabaja sobre otra copia del proyecto (lo usan las pruebas).
"""
import argparse
import base64
import datetime
import hashlib
import io
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageOps, ImageStat

MODOS = {"principal": "main", "galeria": "gallery", "anadir": "add", "primera": "first"}
LANGS = ("es", "en", "fr", "de")
LADO_MIN = 300      # por debajo, la foto es una miniatura: se rechaza
LADO_AVISO = 800    # por debajo, se acepta pero se avisa (el zoom de la ficha saldrá borroso)
VIDEO_LADO = 1280   # el vídeo se reduce a este ancho máximo (nunca se amplía)
VIDEO_MAX_SEG = 600  # más de diez minutos no es un vídeo de ficha
VIDEO_AVISO_MB = 15  # por encima, se acepta pero se avisa (pesa mucho para una ficha)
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


def titulos_video(p, args, n, total):
    """Título del vídeo en los cuatro idiomas: --video-alt en castellano o «Vídeo de <producto>» (y su equivalente en en, fr y de); con varios vídeos, el n-ésimo lleva « (n)»."""
    nombres = p.get("name") or {}
    plantilla = {"es": "Vídeo de {}", "en": "Video: {}", "fr": "Vidéo : {}", "de": "Video: {}"}
    out = {}
    for l in LANGS:
        t = args.video_alt if l == "es" and args.video_alt else plantilla[l].format(nombres.get(l) or nombre_es(p))
        out[l] = t.strip() + (f" ({n})" if total > 1 and n > 1 else "")
    return out


def sha_archivo(ruta):
    """Huella sha256 (8 primeros caracteres) del contenido de `ruta`, leído por trozos (un vídeo puede pesar decenas de MB)."""
    h = hashlib.sha256()
    with open(ruta, "rb") as f:
        for trozo in iter(lambda: f.read(1 << 20), b""):
            h.update(trozo)
    return h.hexdigest()[:8]


def sonda_video(ruta):
    """Lee con ffprobe (duración en segundos, ancho, alto) del primer vídeo de `ruta`; Fallo si no es un vídeo que se pueda leer."""
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", str(ruta)], capture_output=True, text=True)
    try:
        d = json.loads(r.stdout)
        st = d["streams"][0]
        return float(d["format"]["duration"]), int(st["width"]), int(st["height"])
    except Exception as e:  # noqa: BLE001
        raise Fallo(f"{Path(ruta).name} no se puede leer como vídeo (use MP4, MOV o WebM)") from e


def ejecutar(cmd, que):
    """Ejecuta `cmd` sin mostrar nada; si falla, lanza Fallo con el motivo de ffmpeg."""
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode:
        lineas = (r.stderr or "").strip().splitlines()
        raise Fallo(f"{que} falló: {lineas[-1][:200] if lineas else 'sin detalle'}")


def preparar_video(ruta, pid, media, avisos, poster_seg, sin_audio):
    """Convierte el vídeo `ruta` en MP4 H.264 (hasta 1280 px, faststart) y le saca un póster WebP; devuelve {file, poster, poster_thumb, w, h, duration}."""
    ruta = Path(ruta)
    if not ruta.is_file():
        raise Fallo(f"no existe el vídeo {ruta}")
    if not (shutil.which("ffmpeg") and shutil.which("ffprobe")):
        raise Fallo("para el vídeo hace falta ffmpeg (en Debian/Ubuntu: apt install ffmpeg)")
    dur, _, _ = sonda_video(ruta)
    if dur > VIDEO_MAX_SEG:
        raise Fallo(f"{ruta.name} dura {dur / 60:.1f} min: para una ficha el máximo son {VIDEO_MAX_SEG // 60} min")
    huella = sha_archivo(ruta)
    media.mkdir(parents=True, exist_ok=True)
    f_mp4, f_po, f_pt = f"video-{pid}-{huella}.mp4", f"video-{pid}-{huella}-poster.webp", f"video-{pid}-{huella}-poster-t.webp"
    destino = media / f_mp4
    if not destino.exists():
        parte = media / (f_mp4 + ".parte")
        audio = ["-an"] if sin_audio else ["-c:a", "aac", "-b:a", "96k"]
        try:
            ejecutar(["ffmpeg", "-v", "error", "-y", "-i", str(ruta), "-vf", f"scale='min({VIDEO_LADO},iw)':-2", "-c:v", "libx264", "-preset", "medium", "-crf", "26", "-pix_fmt", "yuv420p",
                      "-movflags", "+faststart", *audio, "-f", "mp4", str(parte)], "la conversión del vídeo")
            parte.replace(destino)
        finally:
            if parte.exists():
                parte.unlink()
    dur2, w, h = sonda_video(destino)
    mb = destino.stat().st_size / 1048576
    if mb > VIDEO_AVISO_MB:
        avisos.append(f"el vídeo ya comprimido pesa {mb:.1f} MB: es mucho para una ficha (pruebe --sin-audio o un vídeo más corto)")
    seg = 3.0 if poster_seg is None else poster_seg
    if seg >= dur2 * 0.7:      # un segundo pegado al final puede no tener ya ningún fotograma
        seg = dur2 / 3
    with tempfile.TemporaryDirectory() as td:
        png = Path(td) / "poster.png"
        for intento in (seg, 0):
            ejecutar(["ffmpeg", "-v", "error", "-y", "-ss", f"{intento:.2f}", "-i", str(destino), "-frames:v", "1", str(png)], "sacar el póster")
            if png.exists():
                break
        if not png.exists():
            raise Fallo("no se pudo sacar ningún fotograma del vídeo para el póster")
        with Image.open(png) as im:
            im.load()
            im = im.convert("RGB")
            grande, peque = im.copy(), im.copy()
    cw, ch = grande.width, grande.height
    centro = grande.crop((cw // 4, ch // 4, cw * 3 // 4, ch * 3 // 4)).convert("L")   # el centro: los vídeos con barras negras a los lados darían siempre contraste
    if ImageStat.Stat(centro).stddev[0] < 10:
        avisos.append(f"el póster (segundo {seg:.1f}) parece casi en blanco: pruebe otro segundo con --poster-seg=<n>")
    grande.thumbnail((1280, 1280))
    peque.thumbnail((480, 480))
    grande.save(media / f_po, "WEBP", quality=80, method=4)
    peque.save(media / f_pt, "WEBP", quality=78, method=4)
    return {"file": f"assets/media/{f_mp4}", "poster": f"assets/media/{f_po}", "poster_thumb": f"assets/media/{f_pt}", "w": w, "h": h, "duration": round(dur2, 1)}


def referenciados(datos):
    """Conjunto de archivos (fotos, miniaturas, vídeos y pósters) que alguna regla usa."""
    fotos = {x for r in datos["products"] for im in r.get("images", []) for x in (im.get("file"), im.get("thumb")) if x}
    videos = {x for r in datos["products"] for v in r.get("videos", []) for x in (v.get("file"), v.get("poster"), v.get("poster_thumb")) if x}
    return fotos | videos


def limpiar_huerfanos(rt, datos, pid):
    """Borra de site/assets/media los foto-<pid>-* y video-<pid>-* que ya ninguna regla usa (y los .parte de conversiones a medias); devuelve cuántos."""
    vivos = referenciados(datos)
    n = 0
    for patron in (f"foto-{pid}-*.webp", f"video-{pid}-*.mp4", f"video-{pid}-*.webp", f"video-{pid}-*.parte"):
        for f in sorted(rt["media"].glob(patron)):
            if f"assets/media/{f.name}" not in vivos:
                f.unlink()
                n += 1
    return n


def aplicar(rt, productos, args):
    """Anota la regla de `args.producto` con las fotos de `args.foto` y/o el vídeo de `args.video` (lo que no se pase se conserva de la regla anterior); devuelve (producto, regla, avisos, borrados)."""
    p = resolver(productos, args.producto)
    if not args.foto and not args.video:
        raise Fallo("falta --foto=<archivo> y/o --video=<archivo> (o --deshacer para volver a la original)")
    datos = cargar_reglas(rt)
    prev = next((r for r in datos["products"] if r["product_id"] == p["id"]), {})
    avisos = []
    modo = MODOS[args.modo] if args.foto else prev.get("mode", "main")
    if args.foto and modo == "main" and len(args.foto) != 1:
        raise Fallo("el modo «principal» sustituye una sola foto; para varias use --modo=galeria, anadir o primera")
    try:
        imgs = []
        for i, f in enumerate(args.foto, 1):
            reg = preparar_foto(f, p["id"], rt["media"], avisos)
            reg["alt"] = textos_alt(p, args, i, len(args.foto))
            imgs.append(reg)
        if not args.foto:
            imgs = prev.get("images", [])
        vids = []
        for i, f in enumerate(args.video, 1):
            reg = preparar_video(f, p["id"], rt["media"], avisos, args.poster_seg, args.sin_audio)
            reg["alt"] = titulos_video(p, args, i, len(args.video))
            vids.append(reg)
        if not args.video:
            vids = prev.get("videos", [])
        if vids and not imgs and not p.get("images"):
            raise Fallo("el vídeo se cuelga en la galería de fotos y este producto no tiene ninguna foto: pase también --foto=<archivo>")
    except Fallo:
        limpiar_huerfanos(rt, datos, p["id"])
        raise
    datos["products"] = [r for r in datos["products"] if r["product_id"] != p["id"]]
    regla = {"product_id": p["id"], "producto": nombre_es(p), "mode": modo, "images": imgs, **({"videos": vids} if vids else {}), "why": args.motivo or prev.get("why") or "cambio de foto pedido por el equipo",
             "date": datetime.date.today().isoformat()}
    datos["products"].append(regla)
    guardar_reglas(rt, datos)
    return p, regla, avisos, limpiar_huerfanos(rt, datos, p["id"])


def deshacer(rt, productos, ref, solo_video=False):
    """Quita la regla del producto `ref` (o solo su vídeo) y borra los archivos que dejan de usarse; devuelve (producto, había_algo_que_quitar, borrados)."""
    p = resolver(productos, ref)
    datos = cargar_reglas(rt)
    prev = next((r for r in datos["products"] if r["product_id"] == p["id"]), None)
    habia = bool(prev) and (bool(prev.get("videos")) if solo_video else True)
    if solo_video and prev:
        prev.pop("videos", None)
        if not prev.get("images"):
            datos["products"] = [r for r in datos["products"] if r["product_id"] != p["id"]]
    elif not solo_video:
        datos["products"] = [r for r in datos["products"] if r["product_id"] != p["id"]]
    guardar_reglas(rt, datos)
    return p, habia, limpiar_huerfanos(rt, datos, p["id"])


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
    ap.add_argument("--video", action="append", default=[], help="vídeo para la galería (MP4, MOV, WebM…; hace falta ffmpeg)")
    ap.add_argument("--video-alt", help="título del vídeo en castellano (por defecto «Vídeo de <producto>»)")
    ap.add_argument("--sin-audio", action="store_true", help="el vídeo se deja mudo")
    ap.add_argument("--poster-seg", type=float, help="segundo del vídeo del que se saca el póster (por defecto 3)")
    ap.add_argument("--quitar-video", action="store_true", help="quita solo el vídeo del producto (las fotos cambiadas se quedan)")
    ap.add_argument("--motivo", help="para qué se cambia (queda anotado en la regla)")
    ap.add_argument("--deshacer", action="store_true", help="quita el cambio del producto y vuelve a su foto original")
    ap.add_argument("--buscar", help="busca productos por texto (id, nombre, slug, SKU o referencia)")
    ap.add_argument("--lista", action="store_true", help="lista los productos con la foto o el vídeo cambiados")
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
            print("\n".join(f"{r['product_id']:>6} · {r.get('producto', '')} · {r['mode']} · {len(r['images'])} foto(s) · {len(r.get('videos', []))} vídeo(s) · {r.get('date', '')} · {r.get('why', '')}" for r in reglas) or "ningún producto tiene la foto cambiada")
            return 0
        if not args.producto:
            raise Fallo("falta --producto (use --buscar=<texto> para encontrarlo)")
        if args.quitar_video:
            p, habia, borrados = deshacer(rt, productos, args.producto, solo_video=True)
            print(f"✓ {nombre_es(p)} (id {p['id']}): " + ("vídeo quitado" if habia else "no tenía ningún vídeo") + f" · {borrados} archivo(s) borrado(s)")
            return 0
        if args.deshacer:
            p, habia, borrados = deshacer(rt, productos, args.producto)
            print(f"✓ {nombre_es(p)} (id {p['id']}): " + ("vuelve a su foto original" if habia else "no tenía ningún cambio de foto") + f" · {borrados} archivo(s) borrado(s)")
            return 0
        p, regla, avisos, borrados = aplicar(rt, productos, args)
        for a in avisos:
            print("⚠ " + a)
        print(f"✓ {nombre_es(p)} (id {p['id']}): {len(regla['images'])} foto(s), modo {regla['mode']}, {len(regla.get('videos', []))} vídeo(s)" + (f" · {borrados} archivo(s) anterior(es) borrado(s)" if borrados else ""))
        for im in regla["images"]:
            print(f"    {im['file']} ({im['w']}×{im['h']})")
        for v in regla.get("videos", []):
            print(f"    {v['file']} ({v['w']}×{v['h']}, {v['duration']} s, {(Path(args.root) / 'site' / v['file']).stat().st_size / 1048576:.1f} MB) · póster {v['poster']}")
        print("  Siguiente paso: compilar (node site/build.mjs --out=/tmp/dist) para verla, y publicar como cualquier cambio de la web. Para volver atrás: --deshacer.")
        return 0
    except Fallo as e:
        print(f"✗ {e}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
