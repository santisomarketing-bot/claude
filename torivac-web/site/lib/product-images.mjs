// [PRODUCT-IMAGES] Cambio de fotos de producto, aplicado en memoria al compilar (los JSON de data/catalog/products.json no se tocan; se revierte borrando la regla).
// Las reglas viven en data/catalog/product-images.curated.json y las escribe scripts/set_product_photo.py, que además prepara los archivos de la foto (WebP de 1200 px, miniatura de 480 px
// y la miniatura de 96 px que lleva el PDF del presupuesto). Aquí solo se decide QUÉ fotos tiene cada producto y se comprueba que lo que dice la regla existe de verdad.
//
//   applyProductImages({ rules, products, exists }) → { applied:[{id, mode, n}], problems:[texto], thumbs:{ '<archivo>': 'data:image/jpeg;base64,…' } }
//
// Regla: { product_id, mode:'main'|'gallery'|'add'|'first', images:[{ file, thumb, w, h, alt:{es,en,fr,de}, pdf_thumb }], videos:[{ file, poster, poster_thumb, w, h, duration, alt:{es,en,fr,de} }], why }
//   main     sustituye la foto principal y deja el resto de la galería (la foto nueva es la primera; admite una sola imagen). Si la foto sustituida estaba repetida más abajo, también se quita
//   gallery  sustituye TODA la galería por las imágenes de la regla
//   add      añade las imágenes al final de la galería
//   first    pone las imágenes de la regla delante de las que ya había
//   videos   (opcional) vídeos MP4 de la ficha, que van en su galería detrás de las fotos (p.videos): cada uno lleva su póster (una foto del propio vídeo) y un título por idioma (alt). Una regla puede traer
//            solo vídeos (sin `images`): entonces las fotos del producto no se tocan. Un vídeo necesita que la ficha tenga al menos una foto (la galería se apoya en ella).
// Un problema (producto que no existe, archivo ausente, alt sin castellano, modo desconocido) NO se corrige en silencio: el llamador debe parar la compilación, porque una foto que no
// se aplica o que apunta a un archivo que no está sería una imagen rota en la web publicada.

export const MODES = ['main', 'gallery', 'add', 'first'];

/** Comprueba una imagen de regla y devuelve la lista de defectos (vacía si está bien); `exists(ruta)` dice si el archivo está en site/. */
function defectsOf(im, exists) {
  const out = [];
  if (!im || typeof im !== 'object') return ['imagen vacía'];
  if (!im.file || typeof im.file !== 'string') out.push('falta «file»');
  else if (!exists(im.file)) out.push(`no existe ${im.file}`);
  if (im.thumb && !exists(im.thumb)) out.push(`no existe la miniatura ${im.thumb}`);
  if (!im.alt || typeof im.alt.es !== 'string' || !im.alt.es.trim()) out.push('falta el texto alternativo (alt) en castellano');
  return out;
}

/** Comprueba un vídeo de regla (archivo MP4/WebM, póster y título en castellano) y devuelve la lista de defectos (vacía si está bien). */
function videoDefectsOf(v, exists) {
  const out = [];
  if (!v || typeof v !== 'object') return ['vídeo vacío'];
  if (!v.file || typeof v.file !== 'string') out.push('falta «file»');
  else if (!/\.(mp4|webm)$/i.test(v.file)) out.push(`${v.file} no es un .mp4 ni un .webm`);
  else if (!exists(v.file)) out.push(`no existe ${v.file}`);
  if (!v.poster || typeof v.poster !== 'string') out.push('falta el póster («poster»)');
  else if (!exists(v.poster)) out.push(`no existe el póster ${v.poster}`);
  if (v.poster_thumb && !exists(v.poster_thumb)) out.push(`no existe la miniatura ${v.poster_thumb}`);
  if (!v.alt || typeof v.alt.es !== 'string' || !v.alt.es.trim()) out.push('falta el título (alt) en castellano');
  return out;
}

/** Aplica las reglas sobre los productos en memoria; devuelve lo aplicado, los problemas y las miniaturas del PDF a añadir a thumbs. */
export function applyProductImages({ rules = [], products = [], exists = () => true }) {
  const byId = new Map(products.map((p) => [p.id, p]));
  const applied = [], problems = [], thumbs = {};
  const seen = new Set();
  for (const r of rules) {
    const tag = `producto ${r?.product_id}`;
    if (!r || !byId.has(r.product_id)) { problems.push(`${tag}: no existe en el catálogo`); continue; }
    if (seen.has(r.product_id)) { problems.push(`${tag}: hay dos reglas para el mismo producto (déjese una)`); continue; }
    seen.add(r.product_id);
    if (!MODES.includes(r.mode)) { problems.push(`${tag}: modo «${r.mode}» desconocido (${MODES.join(', ')})`); continue; }
    const ims = Array.isArray(r.images) ? r.images : [];
    const vids = Array.isArray(r.videos) ? r.videos : [];
    if (!ims.length && !vids.length) { problems.push(`${tag}: la regla no trae imágenes ni vídeos`); continue; }
    if (r.mode === 'main' && ims.length > 1) { problems.push(`${tag}: el modo «main» admite una sola imagen (hay ${ims.length})`); continue; }
    const bad = [...ims.flatMap((im, i) => defectsOf(im, exists).map((d) => `imagen ${i + 1}: ${d}`)), ...vids.flatMap((v, i) => videoDefectsOf(v, exists).map((d) => `vídeo ${i + 1}: ${d}`))];
    if (bad.length) { problems.push(`${tag}: ${bad.join('; ')}`); continue; }
    const p = byId.get(r.product_id);
    const fresh = ims.map((im) => ({ file: im.file, thumb: im.thumb || im.file, w: im.w ?? null, h: im.h ?? null, alt: { ...im.alt }, id: `curated-${im.file}` }));
    const old = Array.isArray(p.images) ? p.images : [];
    let next = old;
    if (fresh.length) {
      if (r.mode === 'main') next = [...fresh, ...old.slice(1).filter((i) => !old[0] || i.file !== old[0].file)];   // si la foto sustituida estaba repetida más abajo en la galería, se va también
      else if (r.mode === 'gallery') next = fresh;
      else if (r.mode === 'add') next = [...old, ...fresh];
      else next = [...fresh, ...old];
    }
    if (vids.length && !next.length) { problems.push(`${tag}: un vídeo necesita que la ficha tenga al menos una foto`); continue; }
    p.images = next;
    if (vids.length) p.videos = vids.map((v) => ({ file: v.file, poster: v.poster, thumb: v.poster_thumb || v.poster, w: v.w ?? null, h: v.h ?? null, duration: v.duration ?? null, date: r.date || null, alt: { ...v.alt }, id: `curated-${v.file}` }));
    for (const im of ims) if (typeof im.pdf_thumb === 'string' && im.pdf_thumb.startsWith('data:image/')) thumbs[im.file] = im.pdf_thumb;
    applied.push({ id: p.id, mode: r.mode, n: fresh.length, v: vids.length });
  }
  return { applied, problems, thumbs };
}
