#!/usr/bin/env python3
"""Pruebas de scripts/set_product_photo.py sobre una copia mínima del proyecto en una carpeta temporal (no toca el repositorio).

  python3 -I scripts/test-set-product-photo.py

Cubre: búsqueda del producto (id, slug, SKU, referencia de variante, ambiguo, inexistente), foto principal con su WebP de 1200 px, miniatura de 480 px y miniatura de 96 px para el PDF, alt por
defecto en los cuatro idiomas, orientación del móvil (EXIF), transparencia, fotos demasiado pequeñas o que no son imágenes, repetir la misma foto (mismos nombres), sustituir una regla y
borrar los archivos que dejan de usarse, galería con varias fotos, deshacer, products.json intacto, y que lo escrito lo acepta la biblioteca de Node (site/lib/product-images.mjs).
"""
import contextlib
import hashlib
import importlib.util
import io
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("set_product_photo", ROOT / "scripts" / "set_product_photo.py")
sp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sp)

PASS = FAIL = 0


def ok(cond, msg):
    """Anota una comprobación: correcta, o fallo con su mensaje."""
    global PASS, FAIL
    if cond:
        PASS += 1
    else:
        FAIL += 1
        print("  ✗ " + msg)


def correr(root, *args):
    """Ejecuta el script sobre `root`; devuelve (código, salida estándar, salida de error)."""
    out, err = io.StringIO(), io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
        code = sp.main(["--root", str(root), *args])
    return code, out.getvalue(), err.getvalue()


def foto(ruta, size=(1400, 1000), color=(200, 30, 30), modo="RGB", **kw):
    """Crea una imagen de prueba lisa (JPEG, PNG o lo que diga la extensión) y devuelve su ruta."""
    im = Image.new(modo, size, color if modo == "RGB" else color + (120,))
    im.save(ruta, **kw)
    return ruta


def reglas(root):
    """Lee el archivo de reglas del proyecto de prueba."""
    return json.loads((root / "data" / "catalog" / "product-images.curated.json").read_text(encoding="utf-8"))


def media(root):
    """Nombres de los archivos foto-* de la carpeta de medios."""
    return sorted(f.name for f in (root / "site" / "assets" / "media").glob("foto-*"))


def sha(ruta):
    """Huella sha256 de un archivo."""
    return hashlib.sha256(Path(ruta).read_bytes()).hexdigest()


with tempfile.TemporaryDirectory() as td:
    tmp = Path(td)
    root = tmp / "proyecto"
    (root / "data" / "catalog").mkdir(parents=True)
    (root / "site" / "assets" / "media").mkdir(parents=True)
    (root / "site" / "assets" / "media" / "foto-ajena.txt").write_text("no es mío")
    (root / "site" / "assets" / "media" / "abc-original.webp").write_bytes(b"original")
    productos = [
        {"id": 10, "sku": "SKU-10", "slug": {"es": "variador-uno"}, "name": {"es": "Variador uno", "en": "Voltage variator one", "fr": None, "de": "Spannungsregler eins"}, "images": [{"file": "assets/media/abc-original.webp"}], "variants": [{"ref": "REF-A1"}, {"ref": "REF-A2"}]},
        {"id": 11, "sku": None, "slug": {"es": "variador-dos"}, "name": {"es": "Variador dos"}, "images": [], "variants": [{"ref": "REF-A2"}]},
        {"id": 12, "sku": None, "slug": {"es": "transformador"}, "name": {"es": "Transformador", "en": "Transformer"}, "images": [], "variants": []},
    ]
    pj = root / "data" / "catalog" / "products.json"
    pj.write_text(json.dumps(productos, ensure_ascii=False), encoding="utf-8")
    h_prod = sha(pj)
    h_orig = sha(root / "site" / "assets" / "media" / "abc-original.webp")
    src = tmp / "fotos"
    src.mkdir()

    # ── encontrar el producto
    ok(sp.resolver(productos, "10")["id"] == 10, "resolver por id")
    ok(sp.resolver(productos, "variador-dos")["id"] == 11, "resolver por slug")
    ok(sp.resolver(productos, "SKU-10")["id"] == 10, "resolver por SKU")
    ok(sp.resolver(productos, "REF-A1")["id"] == 10, "resolver por referencia de variante")
    for malo, esperado in (("REF-A2", "varios productos"), ("nada", "no encuentro")):
        try:
            sp.resolver(productos, malo)
            ok(False, f"«{malo}» debería fallar")
        except sp.Fallo as e:
            ok(esperado in str(e), f"«{malo}» falla con «{esperado}» ({e})")
    c, o, _ = correr(root, "--buscar=variador")
    ok(c == 0 and "Variador uno" in o and "Variador dos" in o and "Transformador" not in o, "--buscar lista solo los que coinciden")
    c, o, _ = correr(root, "--lista")
    ok(c == 0 and "ningún producto" in o, "--lista sin cambios lo dice")

    # ── foto principal
    f1 = foto(src / "a.jpg", (1600, 1000), (200, 30, 30), quality=90)
    c, o, e = correr(root, "--producto=10", f"--foto={f1}")
    ok(c == 0, f"principal: código 0 ({e})")
    r = reglas(root)
    ok(len(r["products"]) == 1 and r["products"][0]["product_id"] == 10 and r["products"][0]["mode"] == "main", "principal: regla escrita con modo main")
    im = r["products"][0]["images"][0]
    big, th = root / "site" / im["file"], root / "site" / im["thumb"]
    ok(big.exists() and th.exists() and big.suffix == ".webp" and th.name.endswith("-t.webp"), "principal: existen la foto y su miniatura en WebP")
    with Image.open(big) as b, Image.open(th) as t:
        ok(max(b.size) == 1200 and b.size == (im["w"], im["h"]), f"principal: grande a 1200 px y medidas anotadas ({b.size})")
        ok(max(t.size) == 480, f"principal: miniatura a 480 px ({t.size})")
        ok(abs(b.width / b.height - 1.6) < 0.01, "principal: conserva la proporción")
    ok(im["alt"]["es"] == "Variador uno" and im["alt"]["en"] == "Voltage variator one" and im["alt"]["de"] == "Spannungsregler eins" and im["alt"]["fr"] == "Variador uno", "principal: alt por defecto = nombre del producto en cada idioma (fr sin traducción cae al castellano)")
    pdf = Image.open(io.BytesIO(__import__("base64").b64decode(im["pdf_thumb"].split(",", 1)[1])))
    ok(im["pdf_thumb"].startswith("data:image/jpeg;base64,") and pdf.size == (96, 96), "principal: miniatura del PDF de 96×96 en JPEG")
    ok(sha(pj) == h_prod, "principal: products.json intacto")
    ok(sha(root / "site" / "assets" / "media" / "abc-original.webp") == h_orig, "principal: la foto original no se toca")
    ok((root / "site" / "assets" / "media" / "foto-ajena.txt").exists(), "principal: no borra archivos ajenos con prefijo foto-")
    ok(r["products"][0]["why"] and r["products"][0]["date"] and r["_doc"], "principal: queda anotado el motivo, la fecha y el aviso de no editar a mano")

    # ── la biblioteca de Node acepta lo escrito (contrato script ↔ compilación)
    nodo = shutil.which("node")
    if nodo:
        js = ("import fs from 'node:fs'; import { applyProductImages } from '" + (ROOT / "site" / "lib" / "product-images.mjs").as_uri() + "';"
              "const r = JSON.parse(fs.readFileSync(process.argv[1],'utf8')); const ps = JSON.parse(fs.readFileSync(process.argv[2],'utf8'));"
              "const rep = applyProductImages({ rules: r.products, products: ps, exists: (f) => fs.existsSync(process.argv[3] + '/' + f) });"
              "console.log(JSON.stringify({ p: rep.problems, a: rep.applied.length, first: ps.find((x)=>x.id===10).images[0].file, t: Object.keys(rep.thumbs).length }));")
        res = subprocess.run([nodo, "--input-type=module", "-e", js, str(root / "data" / "catalog" / "product-images.curated.json"), str(pj), str(root / "site")], capture_output=True, text=True)
        try:
            v = json.loads(res.stdout.strip().splitlines()[-1])
        except Exception:  # noqa: BLE001
            v = {"p": [res.stderr[:200]], "a": 0}
        ok(v["p"] == [] and v["a"] == 1 and v["first"] == im["file"] and v["t"] == 1, f"la biblioteca de Node acepta la regla escrita: {v}")
    else:
        print("  (node no está: se omite el contrato con la biblioteca)")

    # ── repetir exactamente lo mismo: mismos nombres, sin duplicar
    antes = media(root)
    c, _, _ = correr(root, "--producto=variador-uno", f"--foto={f1}")
    ok(c == 0 and media(root) == antes and len(reglas(root)["products"]) == 1, "repetir la misma foto: mismos archivos y una sola regla")

    # ── otra foto sustituye la regla y borra los archivos que dejan de usarse
    f2 = foto(src / "b.png", (900, 900), (20, 20, 200))
    c, o, _ = correr(root, "--producto=10", f"--foto={f2}", "--alt=Variador de tensión portátil de 3 kVA", "--alt-en=Portable voltage variator 3 kVA", "--motivo=la foto anterior era del modelo equivocado")
    r = reglas(root)
    nuevo = r["products"][0]["images"][0]
    ok(c == 0 and len(r["products"]) == 1 and nuevo["file"] != im["file"], "sustituir: una sola regla con la foto nueva")
    ok(not big.exists() and not th.exists(), "sustituir: se borran los archivos de la foto anterior")
    ok(len(media(root)) == 3, f"sustituir: quedan la foto nueva, su miniatura y el archivo ajeno ({media(root)})")
    ok(nuevo["alt"]["es"] == "Variador de tensión portátil de 3 kVA" and nuevo["alt"]["en"] == "Portable voltage variator 3 kVA" and nuevo["alt"]["de"] == "Spannungsregler eins", "sustituir: --alt y --alt-en mandan, el resto usa el nombre")
    ok(r["products"][0]["why"].startswith("la foto anterior"), "sustituir: --motivo queda anotado")

    # ── galería con dos fotos: alt con número en la segunda
    f3 = foto(src / "c.webp", (1000, 700), (10, 120, 10))
    f4 = foto(src / "d.jpg", (1000, 700), (120, 120, 10))
    c, o, _ = correr(root, "--producto=11", f"--foto={f3}", f"--foto={f4}", "--modo=galeria")
    r = {x["product_id"]: x for x in reglas(root)["products"]}
    ok(c == 0 and r[11]["mode"] == "gallery" and len(r[11]["images"]) == 2, "galería: dos fotos, modo gallery")
    ok(r[11]["images"][0]["alt"]["es"] == "Variador dos" and r[11]["images"][1]["alt"]["es"] == "Variador dos (2)", "galería: la segunda foto lleva (2) en el alt")
    ok(sorted(r) == [10, 11], "galería: la regla del otro producto sigue ahí")
    c, _, e = correr(root, "--producto=11", f"--foto={f3}", f"--foto={f4}")
    ok(c == 2 and "una sola foto" in e, "principal con dos fotos: se rechaza con explicación")
    ok(len(reglas(root)["products"]) == 2, "principal con dos fotos rechazada: no cambia las reglas")

    # ── fotos que no valen: no dejan rastro
    estado = (media(root), json.dumps(reglas(root), sort_keys=True))
    chica = foto(src / "chica.png", (150, 150))
    c, _, e = correr(root, "--producto=12", f"--foto={chica}")
    ok(c == 2 and "demasiado pequeña" in e, "foto de 150 px: se rechaza")
    falsa = src / "falsa.jpg"
    falsa.write_text("esto no es una imagen")
    c, _, e = correr(root, "--producto=12", f"--foto={falsa}")
    ok(c == 2 and "no se puede abrir" in e, "archivo que no es una imagen: se rechaza")
    c, _, e = correr(root, "--producto=12", f"--foto={src / 'noexiste.jpg'}")
    ok(c == 2 and "no existe la foto" in e, "ruta inexistente: se rechaza")
    c, _, e = correr(root, "--producto=12")
    ok(c == 2 and "falta --foto" in e, "sin --foto: se explica")
    c, _, e = correr(root, f"--foto={f1}")
    ok(c == 2 and "falta --producto" in e, "sin --producto: se explica")
    ok((media(root), json.dumps(reglas(root), sort_keys=True)) == estado, "los rechazos no dejan archivos ni reglas")

    # ── foto mediana: se acepta con aviso
    media_foto = foto(src / "media.jpg", (600, 500))
    c, o, _ = correr(root, "--producto=12", f"--foto={media_foto}")
    ok(c == 0 and "borrosa" in o, "foto de 600 px: se acepta con aviso de que saldrá borrosa")

    # ── orientación del móvil: EXIF 6 = girar 90°
    exif = Image.Exif()
    exif[0x0112] = 6
    movil = foto(src / "movil.jpg", (1000, 500), exif=exif)
    c, _, _ = correr(root, "--producto=12", f"--foto={movil}")
    i12 = next(x for x in reglas(root)["products"] if x["product_id"] == 12)["images"][0]
    ok(c == 0 and i12["h"] > i12["w"], f"EXIF: la foto vertical del móvil queda vertical ({i12['w']}×{i12['h']})")

    # ── transparencia: se conserva
    trans = foto(src / "trans.png", (800, 800), (255, 0, 0), modo="RGBA")
    c, _, _ = correr(root, "--producto=12", f"--foto={trans}")
    i12 = next(x for x in reglas(root)["products"] if x["product_id"] == 12)["images"][0]
    with Image.open(root / "site" / i12["file"]) as w:
        ok(c == 0 and w.mode == "RGBA", f"PNG con transparencia: el WebP conserva el canal alfa ({w.mode})")

    # ── --lista
    c, o, _ = correr(root, "--lista")
    ok(c == 0 and "10 ·" in o and "11 ·" in o and "12 ·" in o and "gallery" in o, "--lista muestra los tres productos con su modo")

    # ── deshacer
    c, o, _ = correr(root, "--producto=11", "--deshacer")
    r = {x["product_id"]: x for x in reglas(root)["products"]}
    ok(c == 0 and 11 not in r and 10 in r and 12 in r and "vuelve a su foto original" in o, "deshacer: quita solo la regla de ese producto")
    ok(not any(n.startswith("foto-11-") for n in media(root)), "deshacer: borra los archivos de ese producto")
    ok(any(n.startswith("foto-10-") for n in media(root)) and any(n.startswith("foto-12-") for n in media(root)), "deshacer: no toca los archivos de los demás")
    c, o, _ = correr(root, "--producto=11", "--deshacer")
    ok(c == 0 and "no tenía ningún cambio" in o, "deshacer dos veces: lo dice sin fallar")
    for pid in ("10", "12"):
        correr(root, f"--producto={pid}", "--deshacer")
    ok(reglas(root)["products"] == [] and media(root) == ["foto-ajena.txt"], f"deshacer todo: sin reglas y solo queda el archivo ajeno ({media(root)})")
    ok(sha(pj) == h_prod and sha(root / "site" / "assets" / "media" / "abc-original.webp") == h_orig, "al final, products.json y la foto original siguen idénticos")

print(f"✗ {FAIL} fallo(s), {PASS} correctas" if FAIL else f"✓ {PASS} comprobaciones del script de fotos")
sys.exit(1 if FAIL else 0)
