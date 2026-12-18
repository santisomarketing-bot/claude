#!/usr/bin/env node
// [TEST-PRODUCT-IMAGES] Pruebas del cambio de fotos de producto (site/lib/product-images.mjs y data/catalog/product-images.curated.json): cada modo (principal, galería, añadir, primera) deja las
// fotos que debe, una regla defectuosa se avisa y NO toca el producto (producto inexistente, archivo ausente, sin alt, modo desconocido, dos reglas del mismo producto), la miniatura del PDF
// llega a `thumbs`, y con el catálogo real todas las reglas del archivo curado se aplican sin problemas y apuntan a archivos que existen.
//   node scripts/test-product-images.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyProductImages, MODES } from '../site/lib/product-images.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CAT = path.join(ROOT, 'data', 'catalog');
let pass = 0, fail = 0;
/** Anota una comprobación: correcta, o fallo con su mensaje. */
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.error('  ✗ ' + msg); } };
/** Copia profunda de datos JSON. */
const clone = (o) => JSON.parse(JSON.stringify(o));
/** Imagen de catálogo de prueba, con alt en castellano. */
const img = (n) => ({ file: `assets/media/o${n}.webp`, thumb: `assets/media/o${n}-t.webp`, w: 100, h: 100, alt: { es: `orig ${n}` }, id: n });
/** Imagen de regla de prueba (la que escribe set_product_photo.py). */
const nueva = (n, extra = {}) => ({ file: `assets/media/foto-1-${n}.webp`, thumb: `assets/media/foto-1-${n}-t.webp`, w: 800, h: 600, alt: { es: `nueva ${n}`, en: `new ${n}` }, pdf_thumb: `data:image/jpeg;base64,AAA${n}`, ...extra });
/** `exists` de prueba: todos los archivos existen. */
const todos = () => true;
/** Productos de prueba: 1 con 3 fotos, 2 con una, 3 sin fotos. */
const mk = () => [{ id: 1, images: [img(1), img(2), img(3)] }, { id: 2, images: [img(4)] }, { id: 3, images: [] }];
/** Aplica una sola regla a productos nuevos y devuelve [productos, informe]. */
const una = (r, exists = todos) => { const ps = mk(); const rep = applyProductImages({ rules: [r], products: ps, exists }); return [ps, rep]; };

// ── modos
{
  let [ps, rep] = una({ product_id: 1, mode: 'main', images: [nueva('a')] });
  ok(rep.problems.length === 0 && rep.applied.length === 1, 'main: sin problemas');
  ok(ps[0].images.length === 3 && ps[0].images[0].file.endsWith('foto-1-a.webp'), 'main: la nueva es la primera y quedan 3');
  ok(ps[0].images[1].id === 2 && ps[0].images[2].id === 3, 'main: el resto de la galería queda igual y en orden');
  ok(ps[0].images[0].thumb.endsWith('foto-1-a-t.webp') && ps[0].images[0].w === 800 && ps[0].images[0].alt.en === 'new a', 'main: conserva miniatura, medidas y alt de la regla');
  ok(!('pdf_thumb' in ps[0].images[0]), 'main: la miniatura del PDF no se queda dentro de la imagen');
  ok(rep.thumbs['assets/media/foto-1-a.webp'] === 'data:image/jpeg;base64,AAAa', 'main: la miniatura del PDF va a thumbs, con la clave del archivo');
  ok(JSON.stringify(ps[1]) === JSON.stringify(mk()[1]) && JSON.stringify(ps[2]) === JSON.stringify(mk()[2]), 'main: los demás productos no cambian');

  // la foto sustituida estaba repetida en la galería (ocurre en el catálogo real): no debe volver a salir
  { const ps2 = mk(); ps2[0].images.push({ ...img(1), id: 'dup' }); applyProductImages({ rules: [{ product_id: 1, mode: 'main', images: [nueva('a')] }], products: ps2, exists: todos });
    ok(ps2[0].images.length === 3 && !ps2[0].images.some((i) => i.file === img(1).file), 'main: la foto sustituida, repetida más abajo en la galería, se quita también'); }

  [ps, rep] = una({ product_id: 3, mode: 'main', images: [nueva('b')] });
  ok(ps[2].images.length === 1 && ps[2].images[0].file.endsWith('foto-1-b.webp'), 'main en un producto sin fotos: queda con una');

  [ps, rep] = una({ product_id: 1, mode: 'gallery', images: [nueva('c'), nueva('d')] });
  ok(ps[0].images.map((i) => i.file.slice(-6)).join() === 'c.webp,d.webp', 'gallery: sustituye toda la galería');

  [ps, rep] = una({ product_id: 2, mode: 'add', images: [nueva('e')] });
  ok(ps[1].images.length === 2 && ps[1].images[0].id === 4 && ps[1].images[1].file.endsWith('e.webp'), 'add: la nueva va al final');

  [ps, rep] = una({ product_id: 2, mode: 'first', images: [nueva('f'), nueva('g')] });
  ok(ps[1].images.length === 3 && ps[1].images[0].file.endsWith('f.webp') && ps[1].images[2].id === 4, 'first: las nuevas van delante y la original queda al final');

  ok(MODES.join() === 'main,gallery,add,first', 'los modos son los documentados');
}

// ── la miniatura de la foto grande puede faltar en la regla: se usa la propia foto
{
  const [ps, rep] = una({ product_id: 2, mode: 'main', images: [{ file: 'assets/media/x.webp', alt: { es: 'x' } }] });
  ok(rep.problems.length === 0 && ps[1].images[0].thumb === 'assets/media/x.webp' && ps[1].images[0].w === null, 'sin thumb ni medidas: thumb = file y medidas nulas, sin romper');
}

// ── defectos: se avisan y el producto queda intacto
{
  /** Comprueba que la regla `r` da un problema que contiene `texto` y deja los productos como estaban. */
  const malo = (r, texto, msg, exists = todos) => {
    const [ps, rep] = una(r, exists);
    ok(rep.applied.length === 0 && rep.problems.some((p) => p.includes(texto)), `${msg}: se avisa («${texto}»)`);
    ok(JSON.stringify(ps) === JSON.stringify(mk()), `${msg}: los productos no cambian`);
    ok(Object.keys(rep.thumbs).length === 0, `${msg}: no se añade ninguna miniatura de PDF`);
  };
  malo({ product_id: 99, mode: 'main', images: [nueva('a')] }, 'no existe en el catálogo', 'producto inexistente');
  malo({ product_id: 1, mode: 'main', images: [nueva('a')] }, 'no existe assets/media/foto-1-a.webp', 'archivo ausente', (f) => !f.includes('foto-1-a.webp'));
  malo({ product_id: 1, mode: 'main', images: [nueva('a')] }, 'no existe la miniatura', 'miniatura ausente', (f) => !f.endsWith('-t.webp'));
  malo({ product_id: 1, mode: 'main', images: [nueva('a', { alt: { en: 'only english' } })] }, 'texto alternativo', 'alt sin castellano');
  malo({ product_id: 1, mode: 'main', images: [nueva('a', { alt: { es: '   ' } })] }, 'texto alternativo', 'alt en blanco');
  malo({ product_id: 1, mode: 'main', images: [nueva('a', { file: '' })] }, 'falta «file»', 'sin archivo');
  malo({ product_id: 1, mode: 'raro', images: [nueva('a')] }, 'modo «raro» desconocido', 'modo desconocido');
  malo({ product_id: 1, mode: 'main', images: [] }, 'no trae imágenes', 'sin imágenes');
  malo({ product_id: 1, mode: 'main', images: [nueva('a'), nueva('b')] }, 'una sola imagen', 'main con dos imágenes');
  malo({ product_id: 1, mode: 'gallery', images: [nueva('a'), nueva('b', { alt: {} })] }, 'imagen 2', 'una imagen mala invalida la regla entera');
}

// ── dos reglas del mismo producto: la segunda se rechaza, la primera se aplica
{
  const ps = mk();
  const rep = applyProductImages({ rules: [{ product_id: 1, mode: 'main', images: [nueva('a')] }, { product_id: 1, mode: 'main', images: [nueva('b')] }], products: ps, exists: todos });
  ok(rep.applied.length === 1 && rep.problems.some((p) => p.includes('dos reglas')), 'dos reglas del mismo producto: se avisa');
  ok(ps[0].images[0].file.endsWith('foto-1-a.webp'), 'dos reglas del mismo producto: queda aplicada la primera');
}

// ── la miniatura del PDF solo se acepta si es una imagen data:
{
  const [, rep] = una({ product_id: 1, mode: 'main', images: [nueva('a', { pdf_thumb: 'javascript:alert(1)' })] });
  ok(rep.problems.length === 0 && Object.keys(rep.thumbs).length === 0, 'pdf_thumb que no es data:image/: se ignora, no se cuela en thumbs');
}

// ── vídeos de la galería (p.videos)
{
  /** Vídeo de regla de prueba (el que escribe set_product_photo.py --video): MP4, póster y miniatura del póster. */
  const vid = (n, extra = {}) => ({ file: `assets/media/video-1-${n}.mp4`, poster: `assets/media/video-1-${n}-poster.webp`, poster_thumb: `assets/media/video-1-${n}-poster-t.webp`, w: 1280, h: 720, duration: 23, alt: { es: `vídeo ${n}`, en: `video ${n}` }, ...extra });
  let [ps, rep] = una({ product_id: 1, mode: 'main', images: [nueva('a')], videos: [vid('a')], date: '2026-12-14' });
  ok(rep.problems.length === 0 && rep.applied[0].v === 1, 'vídeo + foto: sin problemas y se cuenta el vídeo');
  ok(ps[0].videos.length === 1 && ps[0].videos[0].file.endsWith('video-1-a.mp4') && ps[0].videos[0].poster.endsWith('video-1-a-poster.webp') && ps[0].videos[0].thumb.endsWith('-poster-t.webp'), 'vídeo: archivo, póster y miniatura del póster');
  ok(ps[0].videos[0].duration === 23 && ps[0].videos[0].alt.en === 'video a' && ps[0].videos[0].date === '2026-12-14', 'vídeo: duración, título por idioma y fecha de la regla (para el JSON-LD)');
  ok(ps[0].images[0].file.endsWith('foto-1-a.webp') && ps[0].images.length === 3, 'vídeo + foto: la foto se aplica como siempre y el vídeo no entra en la lista de fotos');

  [ps, rep] = una({ product_id: 1, mode: 'main', images: [], videos: [vid('b')] });
  ok(rep.problems.length === 0 && ps[0].videos.length === 1 && JSON.stringify(ps[0].images) === JSON.stringify(mk()[0].images), 'solo vídeo: las fotos del producto no se tocan');
  ok(!('videos' in ps[1]) && !('videos' in ps[2]), 'solo vídeo: los demás productos no ganan la propiedad videos');

  [ps, rep] = una({ product_id: 1, mode: 'main', images: [], videos: [{ file: 'assets/media/v.webm', poster: 'assets/media/p.webp', alt: { es: 'x' } }] });
  ok(rep.problems.length === 0 && ps[0].videos[0].thumb === 'assets/media/p.webp' && ps[0].videos[0].duration === null, 'vídeo sin miniatura del póster ni duración: thumb = póster y duración nula; admite .webm');

  [ps, rep] = una({ product_id: 3, mode: 'main', images: [], videos: [vid('c')] });
  ok(rep.applied.length === 0 && rep.problems.some((p) => p.includes('al menos una foto')), 'un vídeo en un producto sin fotos se rechaza');
  [ps, rep] = una({ product_id: 3, mode: 'main', images: [nueva('d')], videos: [vid('d')] });
  ok(rep.problems.length === 0 && ps[2].images.length === 1 && ps[2].videos.length === 1, 'un vídeo en un producto sin fotos vale si la regla trae una foto');

  /** Comprueba que la regla `r` da un problema que contiene `texto` y deja los productos como estaban. */
  const malo = (r, texto, msg, exists = todos) => {
    const [pp, rr] = una(r, exists);
    ok(rr.applied.length === 0 && rr.problems.some((p) => p.includes(texto)), `${msg}: se avisa («${texto}»)`);
    ok(JSON.stringify(pp) === JSON.stringify(mk()), `${msg}: los productos no cambian (ni fotos ni vídeos)`);
  };
  malo({ product_id: 1, mode: 'main', images: [nueva('a')], videos: [vid('a')] }, 'no existe assets/media/video-1-a.mp4', 'MP4 ausente', (f) => !f.endsWith('.mp4'));
  malo({ product_id: 1, mode: 'main', images: [], videos: [vid('a')] }, 'no existe el póster', 'póster ausente', (f) => !f.endsWith('-poster.webp'));
  malo({ product_id: 1, mode: 'main', images: [], videos: [vid('a')] }, 'no existe la miniatura', 'miniatura del póster ausente', (f) => !f.endsWith('-poster-t.webp'));
  malo({ product_id: 1, mode: 'main', images: [], videos: [vid('a', { file: 'assets/media/video-1-a.mov' })] }, 'no es un .mp4 ni un .webm', 'extensión no web');
  malo({ product_id: 1, mode: 'main', images: [], videos: [vid('a', { alt: {} })] }, 'título (alt) en castellano', 'vídeo sin título');
  malo({ product_id: 1, mode: 'main', images: [], videos: [vid('a', { poster: '' })] }, 'falta el póster', 'vídeo sin póster');
  malo({ product_id: 1, mode: 'main', images: [nueva('a')], videos: [vid('a', { alt: {} })] }, 'vídeo 1', 'un vídeo malo invalida también la foto buena de la regla');
  malo({ product_id: 1, mode: 'main', images: [], videos: [] }, 'ni vídeos', 'regla sin fotos ni vídeos');
}

// ── sin reglas no hace nada
{
  const ps = mk();
  const rep = applyProductImages({ products: ps });
  ok(rep.applied.length === 0 && rep.problems.length === 0 && JSON.stringify(ps) === JSON.stringify(mk()), 'sin reglas no cambia nada');
}

// ── con el catálogo real: todas las reglas del archivo curado se aplican y sus archivos existen
{
  const products = JSON.parse(fs.readFileSync(path.join(CAT, 'products.json'), 'utf8'));
  const file = path.join(CAT, 'product-images.curated.json');
  ok(fs.existsSync(file), 'existe data/catalog/product-images.curated.json');
  const cur = JSON.parse(fs.readFileSync(file, 'utf8'));
  ok(Array.isArray(cur.products), 'el archivo curado tiene la lista «products»');
  const rep = applyProductImages({ rules: cur.products, products: clone(products), exists: (f) => fs.existsSync(path.join(ROOT, 'site', f)) });
  ok(rep.problems.length === 0, 'catálogo real: todas las reglas se aplican (' + rep.problems.join(' | ') + ')');
  ok(rep.applied.length === cur.products.length, `catálogo real: ${cur.products.length} regla(s), ${rep.applied.length} aplicada(s)`);
  const sinAlt = clone(products);
  applyProductImages({ rules: cur.products, products: sinAlt, exists: todos });
  ok(sinAlt.every((p) => (p.images || []).every((i) => (i.file || i.src) && (!i.id || typeof i.id !== 'string' || !i.id.startsWith('curated-') || i.alt?.es))), 'catálogo real: toda foto cambiada trae alt en castellano');
}

console.log(fail ? `✗ ${fail} fallo(s), ${pass} correctas` : `✓ ${pass} comprobaciones de fotos de producto`);
process.exit(fail ? 1 : 0);
