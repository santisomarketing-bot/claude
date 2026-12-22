#!/usr/bin/env python3
"""[TEST-PACKAGE-UPDATER] Pruebas de scripts/package_updater.py con paquetes de juguete (sin red ni dependencias): qué entra y qué no en el actualizador, la simulación byte a byte,
la negativa a llevar lo que vive solo en el servidor, --sin-htaccess y --only.  python3 -I scripts/test-package-updater.py"""
import importlib.util
import json
import sys
import tempfile
import zipfile
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("package_updater", RAIZ / "scripts" / "package_updater.py")
U = importlib.util.module_from_spec(spec)
spec.loader.exec_module(U)
ok = fallos = 0


def t(cond: bool, msg: str) -> None:
    """Anota una comprobación: correcta, o fallo con su mensaje."""
    global ok, fallos
    if cond:
        ok += 1
    else:
        fallos += 1
        print("  ✗", msg)


def zip_de(path: Path, ficheros: dict) -> Path:
    """Crea un .zip de juguete con {nombre: texto}."""
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        for n, d in ficheros.items():
            z.writestr(n, d)
    return path


def nombres(path: Path) -> list:
    """Nombres de los ficheros de un .zip, ordenados."""
    with zipfile.ZipFile(path) as z:
        return sorted(z.namelist())


with tempfile.TemporaryDirectory() as td:
    d = Path(td)
    base = {"index.html": "inicio v1", "a/index.html": "pagina a", "b/index.html": "pagina b v1", "assets/js/app.js": "js v1", ".htaccess": "reglas", "robots.txt": "User-agent: *", "api/index.php": "<?php //1"}
    nuevo = dict(base, **{"b/index.html": "pagina b v2", "assets/js/app.js": "js v2", "c/index.html": "pagina nueva"})
    A, B = zip_de(d / "A.zip", base), zip_de(d / "B.zip", nuevo)

    out = d / "act.zip"
    t(U.main([f"--from={A}", f"--to={B}", f"--out={out}"]) == 0, "actualizar con cambios devuelve 0")
    t(nombres(out) == ["assets/js/app.js", "b/index.html", "c/index.html"], f"solo lo que cambia o es nuevo: {nombres(out)}")
    t(".htaccess" not in nombres(out) and "robots.txt" not in nombres(out), "el .htaccess y robots.txt idénticos NO van")
    t(U.main([f"--from={B}", f"--to={B}", f"--out={d / 'nada.zip'}"]) == 0 and not (d / "nada.zip").exists(), "paquetes idénticos: nada que hacer y no deja .zip")

    # el .htaccess cambia: entra (con aviso) salvo --sin-htaccess
    B2 = zip_de(d / "B2.zip", dict(nuevo, **{".htaccess": "reglas v2"}))
    o2 = d / "act2.zip"; U.main([f"--from={A}", f"--to={B2}", f"--out={o2}"])
    t(".htaccess" in nombres(o2), "un .htaccess que cambió entra en el actualizador")
    o3 = d / "act3.zip"; r3 = U.main([f"--from={A}", f"--to={B2}", f"--out={o3}", "--sin-htaccess"])
    t(r3 == 0 and ".htaccess" not in nombres(o3), "con --sin-htaccess no entra aunque haya cambiado")

    # aspecto, dominio o modo distintos: se niega (compilar por descuido con otro aspecto cambiaría el diseño de la web publicada)
    bj = lambda **o: json.dumps(dict({"base": "https://x.test", "staging": False, "theme": "original"}, **o))
    P1 = zip_de(d / "P1.zip", dict(base, **{"api/generated/build.json": bj()}))
    P2 = zip_de(d / "P2.zip", dict(nuevo, **{"api/generated/build.json": bj(theme="ficha")}))
    r5 = U.main([f"--from={P1}", f"--to={P2}", f"--out={d / 'act5.zip'}"])
    t(r5 == 1 and not (d / "act5.zip").exists(), "otro aspecto en el paquete nuevo: se niega y no deja .zip")
    P3 = zip_de(d / "P3.zip", dict(nuevo, **{"api/generated/build.json": bj(base="https://otra.test")}))
    t(U.main([f"--from={P1}", f"--to={P3}", f"--out={d / 'act6.zip'}"]) == 1, "otro dominio: se niega")
    t(U.main([f"--from={P1}", f"--to={P2}", f"--out={d / 'act7.zip'}", "--permitir-cambio-de-build"]) == 0 and (d / "act7.zip").exists(), "con --permitir-cambio-de-build lo hace")
    P4 = zip_de(d / "P4.zip", dict(nuevo, **{"api/generated/build.json": bj()}))
    t(U.main([f"--from={P1}", f"--to={P4}", f"--out={d / 'act8.zip'}"]) == 0, "mismo aspecto, dominio y modo: sigue funcionando")

    # sobrantes: lo que el paquete publicado tenía y el nuevo ya no lleva no se borra, pero se avisa
    import contextlib, io
    A3 = zip_de(d / "A3.zip", dict(base, **{"vieja/index.html": "pagina que desaparece"}))
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        r4 = U.main([f"--from={A3}", f"--to={B}", f"--out={d / 'act4.zip'}"])
    t(r4 == 0 and "vieja/index.html" in buf.getvalue() and "NO los borra" in buf.getvalue(), "los sobrantes se avisan (no se borran) y la actualización sigue siendo válida")

    # lo que vive solo en el servidor: el paquete nuevo no puede llevarlo
    for malo in ("api/config.php", ".well-known/pki-validation/x.txt", "wp-content/uploads/a.pdf", "api/storage/x.json", ".env"):
        Bm = zip_de(d / "Bm.zip", dict(nuevo, **{malo: "x"}))
        t(U.main([f"--from={A}", f"--to={Bm}", f"--out={d / 'm.zip'}"]) == 1 and not (d / "m.zip").exists(), f"se niega a llevar {malo}")
    Bn = zip_de(d / "Bn.zip", dict(nuevo, **{"en/.htaccess": "x", "api/.htaccess": "y"}))
    t(U.main([f"--from={A}", f"--to={Bn}", f"--out={d / 'n.zip'}"]) == 0, "los .htaccess de subcarpetas sí son legítimos")

    # --only: un zip con solo esos ficheros
    o4 = d / "solo.zip"
    t(U.main([f"--to={B}", "--only=.htaccess", f"--out={o4}"]) == 0 and nombres(o4) == [".htaccess"], "--only crea un zip con solo ese fichero")
    t(U.main([f"--to={B}", "--only=no-existe", f"--out={d / 'x.zip'}"]) == 1, "--only con un fichero que no está: error")

    # rutas peligrosas dentro de un .zip
    Bp = d / "Bp.zip"
    with zipfile.ZipFile(Bp, "w") as z:
        z.writestr("../fuera.txt", "x")
    try:
        U.contenido(Bp); t(False, "un nombre con .. debe rechazarse")
    except SystemExit:
        t(True, "un nombre con .. se rechaza")

print(f"\n{'✓' if not fallos else '✗'} actualizador: {ok} comprobaciones correctas{f', {fallos} FALLAN' if fallos else ''}")
sys.exit(1 if fallos else 0)
