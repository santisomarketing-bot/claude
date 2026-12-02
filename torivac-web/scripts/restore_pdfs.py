#!/usr/bin/env python3
"""[RESTORE-PDFS] Recupera `data/raw/pdf` (los PDF técnicos de la web original), que NO está en git.

Sin esa carpeta el build no puede empaquetar las fichas técnicas: los enlaces quedan apuntando a /wp-content/uploads de la web antigua y, retirado WordPress, dan 404.
`scripts/package_cpanel.py` se niega a generar un paquete de producción en ese estado.

Cada PDF se obtiene de la primera fuente que lo tenga y SE COMPRUEBA contra el sha256 de `data/raw/manifest.json` (los dibujos técnicos salen de estos PDF: tienen que ser idénticos).
Fuentes, en orden: 1) cada `--from=` (se puede repetir): una **URL http(s) de una carpeta** con los PDF por nombre (p. ej. https://new.grupotorivac.com/assets/pdf/, la del paquete de pruebas publicado)
o una **carpeta local** (se busca el nombre del PDF en ella y en sus subcarpetas, p. ej. un `wp-content/uploads` descomprimido); 2) la URL original del manifiesto.

  python3 -I scripts/restore_pdfs.py --from=https://new.grupotorivac.com/assets/pdf/
  python3 -I scripts/restore_pdfs.py --from=/ruta/a/wp-content/uploads
  python3 -I scripts/restore_pdfs.py --check        # solo comprueba lo que hay, sin descargar

Por defecto solo se exigen los PDF que el paquete lleva dentro (los de hasta 14 MB, igual que `site/build.mjs`): los más grandes (en Torivac, `catalogue-torivac-DE.pdf`, 33 MB) siguen en su URL original
y no hacen falta para empaquetar; `--todos` los exige también. `--manifest` y `--dest` cambian el manifiesto y la carpeta de destino (las pruebas los usan).
Sale con 0 si todos los exigidos están y coinciden; con 1 si falta alguno o no coincide (los que no se pueden verificar no se guardan).
"""
import argparse
import hashlib
import json
import shutil
import subprocess
import sys
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = ROOT / "data" / "raw" / "manifest.json"
DEST = ROOT / "data" / "raw" / "pdf"
#: Tamaño máximo de un PDF para ir dentro del paquete (el mismo límite que `pdfLocal` en site/build.mjs y PDF_MAX_BYTES en package_cpanel.py).
PDF_MAX_BYTES = 14 * 1048576


def sha256(path: Path) -> str:
    """Huella sha256 de un archivo."""
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def download(url: str, out: Path) -> bool:
    """Descarga `url` en `out` con curl (usa el proxy y los certificados del entorno); True si responde 200 y el archivo no está vacío."""
    r = subprocess.run(["curl", "-sS", "-L", "-m", "120", "-o", str(out), "-w", "%{http_code}", url], capture_output=True, text=True)
    return r.stdout.strip() == "200" and out.exists() and out.stat().st_size > 0


def traer(fuente: str, name: str, tmp: Path) -> bool:
    """Deja en `tmp` el PDF `name` desde una fuente: una carpeta local (se busca por nombre en ella y en sus subcarpetas) o una URL http(s) de una carpeta; True si lo consiguió."""
    if not fuente.startswith(("http://", "https://")):
        carpeta = Path(fuente)
        if not carpeta.is_dir():
            return False
        hallado = next((p for p in carpeta.rglob(name) if p.is_file()), None)
        if hallado is None:
            return False
        shutil.copyfile(hallado, tmp)
        return True
    return download(fuente.rstrip("/") + "/" + quote(name), tmp)


def main(argv=None) -> int:
    """Recorre el manifiesto, obtiene lo que falta, verifica el sha256 y cuenta el resultado."""
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--from", dest="mirrors", action="append", default=[], help="URL http(s) de una carpeta con los PDF por nombre, o carpeta local (se puede repetir)")
    ap.add_argument("--check", action="store_true", help="solo comprueba lo que ya está en data/raw/pdf")
    ap.add_argument("--todos", action="store_true", help="exigir también los PDF de más de 14 MB (por defecto solo los que lleva el paquete)")
    ap.add_argument("--manifest", default=str(MANIFEST), help="manifiesto de la cosecha (por defecto data/raw/manifest.json)")
    ap.add_argument("--dest", default=str(DEST), help="carpeta de destino (por defecto data/raw/pdf)")
    a = ap.parse_args(argv)
    dest = Path(a.dest)
    pdfs = json.loads(Path(a.manifest).read_text(encoding="utf-8"))["pdfs"]
    grandes = [x for x in pdfs if x.get("bytes", 0) > PDF_MAX_BYTES]
    exigidos = pdfs if a.todos else [x for x in pdfs if x.get("bytes", 0) <= PDF_MAX_BYTES]
    dest.mkdir(parents=True, exist_ok=True)
    ok = skipped = 0
    missing = []
    for item in exigidos:
        name = Path(item["file"]).name
        target = dest / name
        if target.exists() and sha256(target) == item["sha256"]:
            skipped += 1
            continue
        if a.check:
            missing.append(f"{name} (no está o no coincide)")
            continue
        fuentes = a.mirrors + [item["url"]]
        done = False
        for src in fuentes:
            tmp = dest / (name + ".part")
            if traer(src, name, tmp) and sha256(tmp) == item["sha256"]:
                tmp.replace(target)
                ok += 1
                done = True
                break
            tmp.unlink(missing_ok=True)
        if not done:
            missing.append(f"{name} (ninguna fuente lo tiene con el sha256 del manifiesto)")
    print(f"PDF exigidos: {len(exigidos)} de {len(pdfs)} del manifiesto · ya estaban: {skipped} · obtenidos y verificados: {ok} · faltan: {len(missing)}")
    if grandes and not a.todos:
        print(f"  (no se exigen {len(grandes)} de más de 14 MB, que no entran en el paquete: {', '.join(Path(x['file']).name for x in grandes)})")
    for m in missing:
        print("  ✗", m)
    return 1 if missing else 0


if __name__ == "__main__":
    sys.exit(main())
