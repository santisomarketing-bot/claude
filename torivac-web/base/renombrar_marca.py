#!/usr/bin/env python3
"""[BASE-RENOMBRAR] Cambia la marca y el dominio de ejemplo de la base limpia por los de la marca real, en todo el proyecto de una vez.

  python3 -I base/renombrar_marca.py --marca="Mi Marca" --dominio=mimarca.com [--slug=mimarca] [--dry-run]

Qué sustituye (en el texto de código, pruebas, documentos y catálogo; nunca en binarios, en `base/`, `CLAUDE.md`, `LEEME-BASE.md` ni `docs/ARCHIVO-MAESTRO.md`):
  ejemplo-marca.test  → el dominio (también escrito para expresiones regulares: ejemplo-marca\\.test)
  MarcaEjemplo        → el nombre visible de la marca (si va pegado a letras, guiones o barras —clases, rutas, identificadores— se usa la forma sin espacios)
  marcaejemplo        → el «slug» en minúsculas (nombres de paquete, espacios de nombres, claves)
  MARCAEJEMPLO        → el slug en mayúsculas (variables de entorno: MARCAEJEMPLO_API…)
El slug sale del nombre si no se da (solo letras y números, sin acentos). Después hay que recompilar y volver a pasar las pruebas (LEEME-BASE.md, paso 3).
Funciones: slug_de · camel_de · plan · aplicar · reemplazar · texto_de · main
"""
import argparse
import re
import sys
import unicodedata
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
SALTAR_DIRS = {".git", "node_modules", "dist", "entrega", "__pycache__"}
SALTAR_ARCHIVOS = {"docs/ARCHIVO-MAESTRO.md", "CLAUDE.md", "LEEME-BASE.md"}          # explican la base y nombran la marca de ejemplo a propósito
EXT_BINARIAS = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".ico", ".woff", ".woff2", ".ttf", ".pdf", ".zip", ".xlsx", ".mp4", ".webm", ".gz"}


def slug_de(nombre):
    """Nombre → slug: minúsculas, sin acentos y solo letras y números (`Mi Marca S.L.` → `mimarcasl`)."""
    s = unicodedata.normalize("NFKD", nombre).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]", "", s.lower())


def camel_de(nombre):
    """Nombre → forma sin espacios para identificadores (`Mi Marca` → `MiMarca`)."""
    return "".join(w[:1].upper() + w[1:] for w in re.split(r"[^A-Za-z0-9]+", unicodedata.normalize("NFKD", nombre).encode("ascii", "ignore").decode()) if w)


def reemplazar(texto, marca, camel, slug, dominio, es_php=False):
    """Aplica las cuatro sustituciones a un texto y devuelve el texto nuevo (`es_php`: en PHP la barra invertida entre letras separa espacios de nombres)."""
    dom_rx = dominio.replace(".", "\\.")
    texto = texto.replace("ejemplo-marca\\.test", dom_rx).replace("ejemplo-marca.test", dominio)
    texto = texto.replace("MARCAEJEMPLO", slug.upper()).replace("marcaejemplo", slug)
    texto = re.sub(r"(\bnamespace\s+)MarcaEjemplo\b", lambda m: m.group(1) + camel, texto)   # `namespace MarcaEjemplo;` de PHP es un identificador aunque lo siga un «;»
    ident = r"[A-Za-z0-9_/-]"

    def visible(m):
        """`MarcaEjemplo` → nombre visible, salvo pegado a letras, cifras, guiones, guiones bajos o barras, o como espacio de nombres (entonces, la forma sin espacios)."""
        ant = texto[m.start() - 1] if m.start() else " "
        sig = texto[m.end()] if m.end() < len(texto) else " "
        sig2 = texto[m.end() + 1] if m.end() + 1 < len(texto) else " "
        sig3 = texto[m.end() + 2] if m.end() + 2 < len(texto) else " "
        if es_php:   # `MarcaEjemplo\Store`, y dentro de una cadena de PHP `'MarcaEjemplo\\Store'` o `'MarcaEjemplo\\'`; no `MarcaEjemplo\]` ni `MarcaEjemplo\\]` de una expresión regular
            espacio_de_nombres = sig == "\\" and (sig2.isalpha() or (sig2 == "\\" and (sig3.isalpha() or sig3 in "'\"")))
        else:
            espacio_de_nombres = sig == "\\" and (sig2.isupper() or sig2 == "*")
        return camel if re.match(ident, ant) or re.match(ident, sig) or espacio_de_nombres else marca
    return re.sub("MarcaEjemplo", visible, texto)


def texto_de(ruta):
    """Contenido UTF-8 del archivo, o None si es binario o no se puede leer como texto."""
    if ruta.suffix.lower() in EXT_BINARIAS:
        return None
    try:
        return ruta.read_text(encoding="utf-8")
    except (UnicodeDecodeError, OSError):
        return None


def plan(marca, camel, slug, dominio):
    """Recorre el proyecto y devuelve [(ruta, texto_nuevo)] solo de los archivos que cambian."""
    cambios = []
    for p in sorted(RAIZ.rglob("*")):
        rel = p.relative_to(RAIZ)
        if not p.is_file() or set(rel.parts) & SALTAR_DIRS or str(rel) in SALTAR_ARCHIVOS or rel.parts[0] == "base":   # `base/` son las herramientas: se quedan con el nombre de ejemplo
            continue
        t = texto_de(p)
        if t is None:
            continue
        nuevo = reemplazar(t, marca, camel, slug, dominio, p.suffix == ".php")
        if nuevo != t:
            cambios.append((p, nuevo))
    return cambios


def aplicar(cambios):
    """Escribe los archivos cambiados."""
    for p, nuevo in cambios:
        p.write_text(nuevo, encoding="utf-8")


def main():
    """Lee los argumentos, enseña qué cambiaría y (sin --dry-run) lo aplica."""
    ap = argparse.ArgumentParser(description="Renombra la marca y el dominio de ejemplo de la base limpia")
    ap.add_argument("--marca", required=True, help='nombre visible de la marca, p. ej. "Mi Marca"')
    ap.add_argument("--dominio", required=True, help="dominio de producción sin https://, p. ej. mimarca.com")
    ap.add_argument("--slug", help="forma corta en minúsculas (por defecto, sale del nombre)")
    ap.add_argument("--dry-run", action="store_true", help="solo enseña qué archivos cambiarían")
    a = ap.parse_args()
    if re.search(r"[\"'\\<>&]", a.marca):
        sys.exit("✗ el nombre no puede llevar comillas, barras ni < > &")
    if not re.fullmatch(r"[a-z0-9-]+(\.[a-z0-9-]+)+", a.dominio):
        sys.exit("✗ el dominio debe ser del estilo mimarca.com (minúsculas, sin https:// ni barras)")
    slug = a.slug or slug_de(a.marca)
    if not re.fullmatch(r"[a-z][a-z0-9]{2,30}", slug):
        sys.exit(f"✗ el slug «{slug}» no vale: letras minúsculas y cifras, empieza por letra, de 3 a 31 caracteres (usa --slug=…)")
    cambios = plan(a.marca, camel_de(a.marca), slug, a.dominio)
    print(f"marca «{a.marca}» · slug «{slug}» · dominio {a.dominio} → {len(cambios)} archivos cambian")
    if a.dry_run:
        for p, _ in cambios[:40]:
            print("  ", p.relative_to(RAIZ))
        return
    aplicar(cambios)
    print("hecho. Siguiente: node site/build.mjs · python3 -I scripts/gen_code_index.py · bash scripts/qa-all.sh --rapido")


if __name__ == "__main__":
    main()
