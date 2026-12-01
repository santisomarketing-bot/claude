#!/usr/bin/env python3
"""[RESTORE-PDFS] Recupera `data/raw/pdf` (los PDF técnicos de la web original), que NO está en git.

Sin esa carpeta el build no puede empaquetar las fichas técnicas: los enlaces quedan apuntando a /wp-content/uploads de la web antigua y, retirado WordPress, dan 404.
`scripts/package_cpanel.py` se niega a generar un paquete de producción en ese estado.

Cada PDF se descarga de la primera fuente que lo tenga y SE COMPRUEBA contra el sha256 de `data/raw/manifest.json` (los dibujos técnicos salen de estos PDF: tienen que ser idénticos).
Fuentes, en orden: 1) cada `--from=URL` (una carpeta con los PDF por nombre, p. ej. https://new.grupotorivac.com/assets/pdf/ del paquete de pruebas publicado), 2) la URL original del manifiesto.

  python3 -I scripts/restore_pdfs.py --from=https://new.grupotorivac.com/assets/pdf/
  python3 -I scripts/restore_pdfs.py --check        # solo comprueba lo que hay, sin descargar

Sale con 0 si los 56 PDF están y coinciden; con 1 si falta alguno o no coincide (los que no se pueden verificar no se guardan).
"""
import argparse
import hashlib
import json
import subprocess
import sys
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = ROOT / "data" / "raw" / "manifest.json"
DEST = ROOT / "data" / "raw" / "pdf"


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


def main() -> int:
    """Recorre el manifiesto, descarga lo que falta, verifica el sha256 y cuenta el resultado."""
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--from", dest="mirrors", action="append", default=[], help="carpeta con los PDF por nombre (se puede repetir)")
    ap.add_argument("--check", action="store_true", help="solo comprueba lo que ya está en data/raw/pdf")
    a = ap.parse_args()
    pdfs = json.loads(MANIFEST.read_text(encoding="utf-8"))["pdfs"]
    DEST.mkdir(parents=True, exist_ok=True)
    ok = skipped = 0
    missing = []
    for item in pdfs:
        name = Path(item["file"]).name
        target = DEST / name
        if target.exists() and sha256(target) == item["sha256"]:
            skipped += 1
            continue
        if a.check:
            missing.append(f"{name} (no está o no coincide)")
            continue
        sources = [m.rstrip("/") + "/" + quote(name) for m in a.mirrors] + [item["url"]]
        done = False
        for src in sources:
            tmp = DEST / (name + ".part")
            if download(src, tmp) and sha256(tmp) == item["sha256"]:
                tmp.replace(target)
                ok += 1
                done = True
                break
            tmp.unlink(missing_ok=True)
        if not done:
            missing.append(f"{name} (ninguna fuente lo tiene con el sha256 del manifiesto)")
    print(f"PDF del manifiesto: {len(pdfs)} · ya estaban: {skipped} · descargados y verificados: {ok} · faltan: {len(missing)}")
    for m in missing:
        print("  ✗", m)
    return 1 if missing else 0


if __name__ == "__main__":
    sys.exit(main())
