#!/usr/bin/env python3
"""[PACKAGE-UPDATER] «Actualizador»: un .zip con SOLO los ficheros que cambian entre dos paquetes de producción (el que ya está subido y el nuevo).

Para qué sirve. Extraer el paquete completo encima de la web publicada es seguro (no lleva `api/config.php`, ni la carpeta de datos, ni `.well-known/`), pero sustituye cientos de ficheros y,
sobre todo, el `.htaccess`: si alguien lo retocó a mano en el servidor, se pierde. El actualizador lleva únicamente lo que cambió y, por defecto, **no lleva el `.htaccess` ni `robots.txt`
si son idénticos** (así lo que hay en el servidor no se toca). Con `--sin-htaccess` se excluye aunque haya cambiado (y avisa de que la versión nueva queda incompleta).

  python3 -I scripts/package_updater.py --from=entrega/torivac-A.zip --to=entrega/torivac-B.zip [--out=entrega/actualizador.zip] [--sin-htaccess]
  python3 -I scripts/package_updater.py --to=entrega/torivac-B.zip --only=.htaccess --out=entrega/restaurar-htaccess.zip      # un zip con solo esos ficheros (p. ej. para restaurar el .htaccess)

Garantías (las comprueba el propio script antes de dar el .zip por bueno):
  · Los dos paquetes tienen que ser de la misma web: mismo dominio, mismo modo (producción o pruebas) y **mismo aspecto** (`theme`, en `api/generated/build.json`). Si no, se niega: compilar con otro aspecto
    por descuido cambiaría el diseño de la web publicada y quitaría redirecciones. `--permitir-cambio-de-build` lo autoriza cuando el cambio es a propósito.
  · Nunca entra nada de lo que vive solo en el servidor: `api/config.php`, `.well-known/`, `wp-content/`, `api/storage/`, `torivac-datos/`, ni ficheros ocultos que no sean el `.htaccess`.
  · Con `--from`, SIMULA la actualización: extrae el paquete antiguo, extrae el actualizador encima y comprueba que el resultado es idéntico, byte a byte, al paquete nuevo (0 distintos; los sobrantes se avisan, no se borran).
  · Integridad del .zip (CRC) y orden determinista; las fechas y permisos de cada fichero se copian del paquete nuevo.
Lo que el paquete nuevo ya no lleva (sobrantes) no se borra del servidor: el actualizador solo añade y sustituye, y los avisa en la salida.
Compara un paquete con otro, NO con lo que hay en el servidor: si alguien retocó a mano un fichero que sí cambia entre los dos paquetes, el actualizador lo sobrescribe.
Sale con 0 si todo va bien y con 1 si algo no cuadra (en ese caso no deja el .zip). Probado en scripts/test-package-updater.py (paso de qa-all.sh).
"""
import argparse
import hashlib
import json
import shutil
import sys
import tempfile
import zipfile
from pathlib import Path

#: Rutas que viven SOLO en el servidor: un paquete o un actualizador que las lleve está mal hecho.
PROHIBIDO = ("api/config.php", ".well-known/", "wp-content/", "api/storage/", "torivac-datos/")
#: Ficheros que el servidor puede haber retocado a mano: solo entran si cambiaron.
DELICADOS = (".htaccess", "robots.txt")


def sha(data: bytes) -> str:
    """Huella SHA-256 de unos bytes."""
    return hashlib.sha256(data).hexdigest()


def contenido(path: Path) -> dict:
    """{ nombre: (ZipInfo, bytes) } de todos los ficheros (no carpetas) de un .zip; los nombres con `..` o absolutos se rechazan."""
    out = {}
    with zipfile.ZipFile(path) as z:
        bad = z.testzip()
        if bad:
            raise SystemExit(f"✗ {path.name}: el fichero {bad} está dañado (CRC)")
        for info in z.infolist():
            if info.is_dir():
                continue
            n = info.filename
            if n.startswith("/") or ".." in n.split("/"):
                raise SystemExit(f"✗ {path.name}: nombre peligroso en el .zip: {n}")
            out[n] = (info, z.read(n))
    return out


def prohibido(nombre: str) -> bool:
    """¿Es un fichero que nunca debe viajar en un paquete ni en un actualizador?"""
    if nombre.startswith(PROHIBIDO):
        return True
    base = nombre.rsplit("/", 1)[-1]
    return base.startswith(".") and nombre not in DELICADOS and not nombre.endswith("/.htaccess")


def elegir(antiguo: dict, nuevo: dict, sin_htaccess: bool) -> tuple:
    """(nombres a incluir, nombres sin tocar, aviso o '') comparando byte a byte: lo nuevo y lo distinto; el `.htaccess` y `robots.txt` solo si cambiaron (y no con --sin-htaccess)."""
    incluir, aviso = [], ""
    for n, (_, datos) in sorted(nuevo.items()):
        if n in antiguo and sha(antiguo[n][1]) == sha(datos):
            continue
        if n in DELICADOS and sin_htaccess:
            aviso = f"{n} CAMBIÓ pero se excluye (--sin-htaccess): la versión nueva queda incompleta hasta que lo apliques a mano"
            continue
        incluir.append(n)
    sin_tocar = [n for n in nuevo if n not in incluir]
    return incluir, sin_tocar, aviso


def build_de(paquete: dict) -> dict:
    """Los datos de `api/generated/build.json` de un paquete (dominio, modo y aspecto con los que se compiló); {} si falta o no se lee."""
    try:
        return json.loads(paquete["api/generated/build.json"][1].decode("utf-8"))
    except (KeyError, ValueError):
        return {}


def diferencias_de_build(antiguo: dict, nuevo: dict) -> list:
    """Lista de diferencias de dominio, modo o aspecto entre dos paquetes («aspecto: original → ficha»); vacía si coinciden o si alguno no trae `build.json`."""
    a, b = build_de(antiguo), build_de(nuevo)
    if not a or not b:
        return []
    nombres = {"base": "dominio", "staging": "modo pruebas", "theme": "aspecto"}
    return [f"{nombres[k]}: {a.get(k)} → {b.get(k)}" for k in nombres if a.get(k) != b.get(k)]


def escribir(destino: Path, nuevo: dict, nombres: list) -> None:
    """Escribe el .zip del actualizador: orden alfabético, compresión máxima, y fecha y permisos de cada fichero copiados del paquete nuevo."""
    destino.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(destino, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for n in nombres:
            origen, datos = nuevo[n]
            zi = zipfile.ZipInfo(n, date_time=origen.date_time)                 # ZipInfo NUEVO: reutilizar el del paquete lo mutaría al escribir
            zi.external_attr = origen.external_attr
            zi.compress_type = zipfile.ZIP_DEFLATED
            z.writestr(zi, datos)


def simular(antiguo_zip: Path, actualizador: Path, nuevo: dict) -> tuple:
    """Extrae el paquete antiguo, el actualizador encima, y devuelve (ficheros distintos del paquete nuevo, ficheros que sobran)."""
    tmp = Path(tempfile.mkdtemp(prefix="tv-actualizador-"))
    try:
        with zipfile.ZipFile(antiguo_zip) as a, zipfile.ZipFile(actualizador) as u:
            a.extractall(tmp)
            u.extractall(tmp)
        distintos = [n for n, (_, d) in nuevo.items() if not (tmp / n).is_file() or sha((tmp / n).read_bytes()) != sha(d)]
        existentes = {p.relative_to(tmp).as_posix() for p in tmp.rglob("*") if p.is_file()}
        return distintos, sorted(existentes - set(nuevo))
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def main(argv=None) -> int:
    """Lee los argumentos, elige los ficheros, escribe el .zip, lo verifica (y simula la actualización con --from) y cuenta el resultado."""
    ap = argparse.ArgumentParser(description="Actualizador: un .zip con solo lo que cambia entre dos paquetes de producción")
    ap.add_argument("--from", dest="desde", help="paquete que ya está publicado (.zip)")
    ap.add_argument("--to", dest="hasta", required=True, help="paquete nuevo (.zip)")
    ap.add_argument("--out", help="ruta del actualizador (por defecto, junto al paquete nuevo)")
    ap.add_argument("--sin-htaccess", action="store_true", help="no incluir .htaccess ni robots.txt aunque hayan cambiado")
    ap.add_argument("--permitir-cambio-de-build", action="store_true", help="permitir que el dominio, el modo o el aspecto de los dos paquetes sean distintos (cambio a propósito)")
    ap.add_argument("--only", action="append", default=[], help="en vez de comparar, un .zip con solo estos ficheros del paquete nuevo (se puede repetir)")
    a = ap.parse_args(argv)
    hasta = Path(a.hasta)
    nuevo = contenido(hasta)
    malos = [n for n in nuevo if prohibido(n)]
    if malos:
        print("✗ el paquete nuevo lleva ficheros que viven solo en el servidor:", ", ".join(malos[:5]))
        return 1
    if a.only:
        faltan = [n for n in a.only if n not in nuevo]
        if faltan:
            print("✗ no están en el paquete nuevo:", ", ".join(faltan))
            return 1
        out = Path(a.out or hasta.with_name("solo-" + "-".join(Path(n).name.strip(".") or "x" for n in a.only) + ".zip"))
        escribir(out, nuevo, sorted(a.only))
        print(f"✓ {out} · {len(a.only)} fichero(s): {', '.join(sorted(a.only))}")
        return 0
    if not a.desde:
        print("✗ falta --from (el paquete que ya está publicado) o --only")
        return 1
    desde = Path(a.desde)
    antiguo = contenido(desde)
    cambios = diferencias_de_build(antiguo, nuevo)
    if cambios and not a.permitir_cambio_de_build:
        print("✗ los dos paquetes no son de la misma web: " + "; ".join(cambios) + ". Compila el nuevo con las mismas opciones que el publicado (o usa --permitir-cambio-de-build si es a propósito).")
        return 1
    incluir, sin_tocar, aviso = elegir(antiguo, nuevo, a.sin_htaccess)
    if not incluir:
        print("✓ los dos paquetes son idénticos: no hay nada que actualizar")
        return 0
    out = Path(a.out or hasta.with_name(f"actualizador-{desde.stem[-8:]}-a-{hasta.stem[-8:]}.zip"))
    escribir(out, nuevo, incluir)
    with zipfile.ZipFile(out) as z:
        if z.testzip():
            out.unlink()
            print("✗ el actualizador salió dañado (CRC)")
            return 1
    distintos, sobran = simular(desde, out, nuevo)
    if a.sin_htaccess:                                                          # lo excluido a propósito no cuenta como diferencia
        distintos = [n for n in distintos if n not in DELICADOS]
    if distintos:
        out.unlink()
        print(f"✗ la simulación no da el paquete nuevo: {len(distintos)} fichero(s) distintos, p. ej. {distintos[0]}")
        return 1
    cuenta = {"html": sum(n.endswith(".html") for n in incluir), "js": sum(n.endswith(".js") for n in incluir), "css": sum(n.endswith(".css") for n in incluir)}
    otros = [n for n in incluir if not n.endswith((".html", ".js", ".css"))]
    print(f"✓ {out} · {len(incluir)} ficheros ({out.stat().st_size / 1048576:.1f} MB) de {len(nuevo)}; sin tocar: {len(sin_tocar)}")
    print(f"  incluye: {cuenta['html']} html · {cuenta['js']} js · {cuenta['css']} css · otros: {', '.join(otros) if otros else 'ninguno'}")
    print(f"  .htaccess: {'INCLUIDO (sobrescribe el del servidor)' if '.htaccess' in incluir else 'no va (idéntico o excluido): el del servidor no se toca'} · robots.txt: {'incluido' if 'robots.txt' in incluir else 'no va'}")
    print(f"  simulación (publicado + actualizador) frente al paquete nuevo: {len(distintos)} distintos · {len(sobran)} sobrantes · SHA-256 {sha(out.read_bytes())}")
    if aviso:
        print("  ⚠", aviso)
    if sobran:                                                                  # ficheros del paquete antiguo que el nuevo ya no lleva: el actualizador no los borra
        print(f"  ⚠ {len(sobran)} fichero(s) del paquete publicado ya no existen en el nuevo y el actualizador NO los borra (no molestan; se pueden quitar a mano): {', '.join(sobran[:5])}{' …' if len(sobran) > 5 else ''}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
