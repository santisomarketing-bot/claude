#!/usr/bin/env python3
"""[BASE-RESTOS] Rastrea lo que queda del proyecto de origen en una web nacida de la base limpia: marca, IDs de Google y palabras de su sector.

  python3 -I base/buscar_restos.py [--raiz=.] [--palabras=otra,palabra] [--detalle] [--estricto]

Tres niveles, de más a menos grave:
  MARCA   nombre y dominio del proyecto de origen (los datos fiscales y los IDs reales no se listan en este archivo para que no viajen: los cubre GOOGLE). Si sale algo, el programa termina con código 1: no se entrega así.
  GOOGLE  identificadores con forma de Google Analytics, Ads, Tag Manager o Search Console (G-…, AW-…, GTM-…, UA-…, google<16 hex>.html). Revisar uno a uno:
          los de los ejemplos de prueba (G-TEST, G-AAAA…) no importan; uno real de otra marca sí.
  SECTOR  palabras del negocio de origen (transformadores, variadores, resistencias…). No son un fallo: la base trae piezas pensadas para ese sector
          (el «laboratorio» de la portada, el osciloscopio, unos textos de interfaz). El informe dice en qué archivos están para decidir si se cambian.
Con `--estricto` también termina con código 1 si hay palabras del sector fuera de las pruebas. `--palabras` suma palabras propias (separadas por comas).
No mira `node_modules`, `dist`, `.git`, `entrega`, binarios ni los dos documentos que nombran la marca de origen a propósito (`docs/ARCHIVO-MAESTRO.md`, `LEEME-BASE.md`).
Funciones: es_texto · archivos · clasificar · informe · main
"""
import argparse
import re
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
SALTAR_DIRS = {".git", "node_modules", "dist", "entrega", "__pycache__"}
SALTAR_ARCHIVOS = {"docs/ARCHIVO-MAESTRO.md", "LEEME-BASE.md", "base/buscar_restos.py"}   # el último nombra la marca (partida en trozos) para poder buscarla
EXT_BINARIAS = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".ico", ".woff", ".woff2", ".ttf", ".pdf", ".zip", ".xlsx", ".mp4", ".webm", ".gz", ".phar"}

# La marca se escribe partida para que este archivo no se delate a sí mismo si alguien busca a mano.
_M = "tori" + "vac"
MARCA = re.compile(_M, re.I)   # el nombre cubre también el dominio; datos fiscales e IDs reales NO se listan aquí: no deben viajar en la base (los cubre GOOGLE)
GOOGLE = re.compile(r"\b(?:G-[A-Z0-9]{8,12}|AW-\d{8,12}|GTM-[A-Z0-9]{6,8}|UA-\d{4,10}-\d{1,2})\b|google[0-9a-f]{16}\.html")
FALSOS_GOOGLE = re.compile(r"G-(?:TEST|DEMO|ABCDEFGHIJ|X+|1)\w*|AW-(?:0+|123456789|(\d)\1+)|GTM-X+|UA-0+-\d", re.I)   # marcadores de ejemplo y de prueba, no IDs reales
SECTOR = ["toroidal", "transformador", "transformer", "variador", "variator", "variateur", "estabilizador", "stabilizer", "reóstato", "rheostat",
          "potenciómetro", "potentiometer", "hembrilla", "portaled", "resistencia", "osciloscop", "oscilloscope", "bobina", "núcleo"]
ES_PRUEBA = re.compile(r"(^|/)(tests?|__tests__)/|(^|/)scripts/(qa|smoke|test)[-_]|\.test\.(js|mjs)$|Test\.php$|\.fixtures?\.json$")


def es_texto(ruta):
    """True si el archivo es de texto (no binario por extensión ni por bytes nulos)."""
    if ruta.suffix.lower() in EXT_BINARIAS:
        return False
    try:
        return b"\0" not in ruta.read_bytes()[:4096]
    except OSError:
        return False


def archivos(raiz):
    """Genera (ruta relativa, ruta) de los archivos de texto del proyecto, sin las carpetas ni documentos saltados."""
    for p in sorted(raiz.rglob("*")):
        if not p.is_file():
            continue
        rel = p.relative_to(raiz)
        if SALTAR_DIRS & set(rel.parts) or rel.as_posix() in SALTAR_ARCHIVOS or not es_texto(p):
            continue
        yield rel.as_posix(), p


def clasificar(raiz, palabras):
    """Recorre el proyecto y devuelve tres dicts {archivo: [(nº de línea, línea)]}: marca, ids de Google (reales) y palabras del sector."""
    sector = re.compile("|".join(re.escape(w) for w in SECTOR + palabras), re.I)
    marca, google, otros = {}, {}, {}
    for rel, p in archivos(raiz):
        for n, linea in enumerate(p.read_text(encoding="utf-8", errors="replace").splitlines(), 1):
            if MARCA.search(linea):
                marca.setdefault(rel, []).append((n, linea.strip()[:160]))
            if any(not FALSOS_GOOGLE.fullmatch(m) for m in GOOGLE.findall(linea)):
                google.setdefault(rel, []).append((n, linea.strip()[:160]))
            if sector.search(linea):
                otros.setdefault(rel, []).append((n, linea.strip()[:160]))
    return marca, google, otros


def informe(titulo, hallazgos, detalle):
    """Imprime un nivel del informe: total de líneas y archivos; con `detalle`, cada línea."""
    total = sum(len(v) for v in hallazgos.values())
    print(f"\n{titulo}: {total} líneas en {len(hallazgos)} archivos")
    for rel, filas in sorted(hallazgos.items(), key=lambda kv: -len(kv[1]))[:40]:
        print(f"  {len(filas):4d}  {rel}")
        if detalle:
            for n, linea in filas[:5]:
                print(f"        {n}: {linea}")


def main():
    """Punto de entrada: clasifica los restos, imprime el informe y devuelve 1 si hay marca de origen (o sector con --estricto)."""
    ap = argparse.ArgumentParser(description="Busca restos del proyecto de origen en una web nacida de la base limpia")
    ap.add_argument("--raiz", default=str(RAIZ), help="carpeta del proyecto (por defecto, la de esta base)")
    ap.add_argument("--palabras", default="", help="palabras propias del sector de origen que también hay que buscar, separadas por comas")
    ap.add_argument("--detalle", action="store_true", help="muestra las primeras líneas de cada archivo")
    ap.add_argument("--estricto", action="store_true", help="falla también si quedan palabras del sector fuera de las pruebas")
    a = ap.parse_args()
    extra = [w.strip() for w in a.palabras.split(",") if w.strip()]
    marca, google, otros = clasificar(Path(a.raiz).resolve(), extra)
    informe("MARCA de origen (no debe quedar nada)", marca, a.detalle)
    informe("GOOGLE (ids con forma real: revisar)", google, a.detalle)
    informe("SECTOR de origen (revisar qué piezas hay que cambiar)", otros, a.detalle)
    fuera_de_pruebas = {r: f for r, f in otros.items() if not ES_PRUEBA.search(r)}
    print(f"\nSECTOR fuera de pruebas: {sum(len(v) for v in fuera_de_pruebas.values())} líneas en {len(fuera_de_pruebas)} archivos")
    if marca:
        print("\n✗ queda marca de origen: no entregar")
        sys.exit(1)
    if a.estricto and fuera_de_pruebas:
        print("\n✗ --estricto: quedan palabras del sector fuera de las pruebas")
        sys.exit(1)
    print("\n✓ sin marca de origen")


if __name__ == "__main__":
    main()
