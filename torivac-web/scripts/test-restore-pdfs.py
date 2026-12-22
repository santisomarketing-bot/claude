#!/usr/bin/env python3
"""[TEST-RESTORE-PDFS] Pruebas de scripts/restore_pdfs.py con un manifiesto de juguete (sin red): obtener desde una carpeta local (también en subcarpetas), rechazar un PDF cuyo sha256 no
coincide, no exigir los de más de 14 MB salvo con --todos, y --check.  python3 -I scripts/test-restore-pdfs.py"""
import hashlib
import importlib.util
import json
import sys
import tempfile
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("restore_pdfs", RAIZ / "scripts" / "restore_pdfs.py")
R = importlib.util.module_from_spec(spec)
spec.loader.exec_module(R)
ok = fallos = 0


def t(cond: bool, msg: str) -> None:
    """Anota una comprobación: correcta, o fallo con su mensaje."""
    global ok, fallos
    if cond:
        ok += 1
    else:
        fallos += 1
        print("  ✗", msg)


def sha(b: bytes) -> str:
    """Huella SHA-256 de unos bytes."""
    return hashlib.sha256(b).hexdigest()


with tempfile.TemporaryDirectory() as td:
    d = Path(td)
    chico, otro, grande = b"%PDF-chico", b"%PDF-otro", b"%PDF-grande"
    manifiesto = {"pdfs": [
        {"url": "https://x.invalid/a/chico.pdf", "file": "pdf/chico.pdf", "sha256": sha(chico), "bytes": len(chico)},
        {"url": "https://x.invalid/b/otro.pdf", "file": "pdf/otro.pdf", "sha256": sha(otro), "bytes": len(otro)},
        {"url": "https://x.invalid/c/grande.pdf", "file": "pdf/grande.pdf", "sha256": sha(grande), "bytes": 33 * 1048576},
    ]}
    man = d / "manifest.json"
    man.write_text(json.dumps(manifiesto), encoding="utf-8")
    espejo = d / "uploads" / "2025" / "02"
    espejo.mkdir(parents=True)
    (espejo / "chico.pdf").write_bytes(chico)
    (d / "uploads" / "otro.pdf").write_bytes(b"%PDF-CORRUPTO")            # nombre bueno, contenido que no es el del manifiesto
    (d / "uploads" / "grande.pdf").write_bytes(grande)
    destino = d / "pdf"
    args = [f"--manifest={man}", f"--dest={destino}"]

    t(R.main(args + ["--check"]) == 1, "--check sin nada descargado sale con 1")
    r = R.main(args + [f"--from={d / 'uploads'}"])
    t((destino / "chico.pdf").read_bytes() == chico, "obtiene desde una carpeta local, también de una subcarpeta")
    t(not (destino / "otro.pdf").exists() and r == 1, "un PDF cuyo sha256 no coincide NO se guarda y el resultado es 1")
    t(not (destino / "grande.pdf").exists(), "por defecto no se exigen ni se copian los de más de 14 MB")
    (d / "uploads" / "otro.pdf").write_bytes(otro)
    t(R.main(args + [f"--from={d / 'uploads'}"]) == 0 and (destino / "otro.pdf").exists(), "con el PDF bueno, sale con 0 (el de más de 14 MB no se exige)")
    t(R.main(args + ["--check"]) == 0, "--check con todo lo exigido presente sale con 0")
    t(R.main(args + ["--check", "--todos"]) == 1, "--todos exige también el de más de 14 MB")
    t(R.main(args + ["--todos", f"--from={d / 'uploads'}"]) == 0 and (destino / "grande.pdf").read_bytes() == grande, "--todos lo obtiene si la fuente lo tiene")
    t(R.main(args + ["--from=/no/existe"]) == 0, "una carpeta que no existe se ignora (ya estaba todo)")

print(f"\n{'✓' if not fallos else '✗'} restore_pdfs: {ok} comprobaciones correctas{f', {fallos} FALLAN' if fallos else ''}")
sys.exit(1 if fallos else 0)
