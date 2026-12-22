// [STRUCTURE] Cambios de ESTRUCTURA del catálogo aplicados en memoria al compilar (data/catalog/estructura.curated.json): mover una categoría a otro padre (o a la raíz) y quitar un
// producto de una categoría. Los JSON de data/catalog no se tocan y se revierte borrando la regla. Es el mismo criterio que la terminología y las URL renombradas: lo que cambia la
// web respecto a la original vive en un archivo de correcciones, con su prueba, y no en los datos.
//
//   applyStructure({ moves, unassign, categories, products }) → { applied:[…], missing:[…], problems:[…] }
//
//   moves:    [{ category, parent, why }]        parent 0 = categoría principal. La ruta (URL) NO cambia aquí: se cambia con `paths` (applyPathFixes) y deja su 301.
//   unassign: [{ product, categories:[…], why }] quita esas categorías de la ficha (la ficha debe quedarse al menos con una)
//   problems: referencias que no existen, ciclos o una ficha sin categoría: la compilación se detiene (saldría una web rota).
//   missing:  reglas que ya no tienen efecto (la categoría ya está en ese padre, el producto ya no está en esa categoría): se avisan para que la regla no se pudra en silencio.
//
//   applyCategoryImages({ rules, categories, exists }) → { applied, missing, problems }
//     rules: [{ category, image: { file, thumb, w, h }, why }]   la foto de la tarjeta de una categoría (Productos, subcategorías, menú). `file` y `thumb` son archivos que YA están en site/ (`exists(ruta)` lo comprueba).
//
//   applyHeroes({ rules, heroOf, categories, exists }) → { applied, missing, problems }
//     rules: [{ category, hero: { file, w, h }, why }]   la foto grande que «Original» enseña junto al texto de la página de una categoría (site.heroOf)
//
//   applyLayout({ rules, layout }) → { applied, missing, problems }   (solo aspecto «Original»; con `move: true` una categoría que ya estaba en la lista se cambia de sitio en vez de avisar «ya está»)
//     «Original» enseña las categorías en el ORDEN de la web actual (data/catalog/original-layout.json: `shop` = tarjetas de la página de Productos, `panel` = menú flotante, `sub[padre]` = subcategorías
//     de cada categoría) y SOLO enseña las que están en esa lista. Una categoría nueva no está: existe pero no se ve. Estas reglas la colocan sin tocar el archivo:
//       {list:'shop'|'panel', insert:<id>, after:<id>}    la mete justo después de otra de la misma lista
//       {list:'sub', parent:<id>, remove:<id>}            la saca de las subcategorías de su antiguo padre

/** ¿Está `id` entre los antepasados de `start` (o es el propio `start`)? Sirve para no crear ciclos al mover una categoría bajo su descendiente. */
function isAncestorOrSelf(id, start, byId) {
  for (let x = start, n = 0; x && n < 100; x = byId.get(x.parent), n++) if (x.id === id) return true;
  return false;
}

/** Aplica los movimientos de categorías y los desasignados de productos sobre los datos en memoria; devuelve lo aplicado, lo que ya no tiene efecto y los problemas graves. */
export function applyStructure({ moves = [], unassign = [], categories = [], products = [] }) {
  const applied = [], missing = [], problems = [];
  const byId = new Map(categories.map((c) => [c.id, c]));
  for (const m of moves) {
    const c = byId.get(m.category);
    if (!c) { problems.push(`mover: la categoría ${m.category} no existe`); continue; }
    if (m.parent !== 0 && !byId.has(m.parent)) { problems.push(`mover: el padre ${m.parent} de «${c.name?.es}» (${c.id}) no existe`); continue; }
    if (m.parent !== 0 && isAncestorOrSelf(c.id, byId.get(m.parent), byId)) { problems.push(`mover: «${c.name?.es}» (${c.id}) quedaría dentro de sí misma (ciclo)`); continue; }
    if ((c.parent || 0) === m.parent) { missing.push({ rule: `category:${c.id}`, from: `ya está en el padre ${m.parent}` }); continue; }
    applied.push({ rule: `category:${c.id}`, from: c.parent || 0, to: m.parent });
    c.parent = m.parent;
  }
  for (const u of unassign) {
    const p = products.find((x) => x.id === u.product);
    if (!p) { problems.push(`desasignar: el producto ${u.product} no existe`); continue; }
    const quitar = (u.categories || []).filter((id) => p.category_ids.includes(id));
    for (const id of (u.categories || []).filter((x) => !quitar.includes(x))) missing.push({ rule: `product:${p.id}`, from: `ya no está en la categoría ${id}` });
    if (!quitar.length) continue;
    const resto = p.category_ids.filter((id) => !quitar.includes(id));
    if (!resto.length) { problems.push(`desasignar: «${p.name?.es}» (${p.id}) se quedaría sin ninguna categoría`); continue; }
    p.category_ids = resto;
    applied.push({ rule: `product:${p.id}`, from: quitar, to: resto });
  }
  return { applied, missing, problems };
}

/** Coloca una categoría en las listas de orden de «Original» (`layout` = data/catalog/original-layout.json ya leído, que se modifica en memoria): insertar tras otra en `shop` o `panel`, y sacar de `sub[padre]`. */
export function applyLayout({ rules = [], layout = {} }) {
  const applied = [], missing = [], problems = [];
  for (const r of rules) {
    const tag = `layout:${r.list}:${r.insert ?? r.remove}`;
    if (r.list === 'shop' || r.list === 'panel') {
      const a = layout[r.list];
      if (!Array.isArray(a)) { problems.push(`layout: «${r.list}» no es una lista del orden de «Original»`); continue; }
      const from = a.indexOf(r.insert);
      if (from >= 0 && !r.move) { missing.push({ rule: tag, from: 'ya está en la lista' }); continue; }
      if (from >= 0 && a.indexOf(r.after) >= 0 && a[a.indexOf(r.after) + 1] === r.insert) { missing.push({ rule: tag, from: 'ya está justo después de la indicada' }); continue; }
      if (a.indexOf(r.after) < 0) { problems.push(`layout: ${r.list}: la categoría ${r.after} (la que va antes de la ${r.insert}) no está en la lista`); continue; }
      if (from >= 0) a.splice(from, 1);                                                                     // «move»: se saca de donde estaba y se pone después de la indicada
      const i = a.indexOf(r.after);
      a.splice(i + 1, 0, r.insert);
      applied.push({ rule: tag, from: from >= 0 ? from : null, to: i + 1 });
    } else if (r.list === 'sub') {
      const a = (layout.sub || {})[String(r.parent)];
      if (!Array.isArray(a)) { problems.push(`layout: sub: la categoría ${r.parent} no tiene lista de subcategorías`); continue; }
      const i = a.indexOf(r.remove);
      if (i < 0) { missing.push({ rule: tag, from: `no estaba en las subcategorías de ${r.parent}` }); continue; }
      a.splice(i, 1);
      applied.push({ rule: tag, from: i, to: null });
    } else problems.push(`layout: lista «${r.list}» desconocida (shop, panel o sub)`);
  }
  return { applied, missing, problems };
}

/** Cambia la foto de varias categorías (la de sus tarjetas): cada regla da el archivo, su miniatura y su tamaño; los archivos tienen que existir en site/ (`exists`) y la categoría también. */
export function applyCategoryImages({ rules = [], categories = [], exists = () => true }) {
  const applied = [], missing = [], problems = [];
  const byId = new Map(categories.map((c) => [c.id, c]));
  for (const r of rules) {
    const c = byId.get(r.category), im = r.image || {};
    if (!c) { problems.push(`foto: la categoría ${r.category} no existe`); continue; }
    if (!im.file || !im.thumb || !(im.w > 0) || !(im.h > 0)) { problems.push(`foto: «${c.name?.es}» (${c.id}) necesita file, thumb, w y h`); continue; }
    const falta = [im.file, im.thumb].filter((f) => !exists(f));
    if (falta.length) { problems.push(`foto: «${c.name?.es}» (${c.id}): no existe ${falta.join(' ni ')}`); continue; }
    if (c.image?.file === im.file) { missing.push({ rule: `image:${c.id}`, from: 'ya lleva esa foto' }); continue; }
    applied.push({ rule: `image:${c.id}`, from: c.image?.file || null, to: im.file });
    c.image = { file: im.file, thumb: im.thumb, w: im.w, h: im.h };
  }
  return { applied, missing, problems };
}

/** Cambia la foto grande de la página de varias categorías (`heroOf`, el mapa id → { file, w, h } de «Original»): el archivo tiene que existir en site/ (`exists`) y la categoría también. */
export function applyHeroes({ rules = [], heroOf = new Map(), categories = [], exists = () => true }) {
  const applied = [], missing = [], problems = [];
  const byId = new Map(categories.map((c) => [c.id, c]));
  for (const r of rules) {
    const c = byId.get(r.category), h = r.hero || {};
    if (!c) { problems.push(`hero: la categoría ${r.category} no existe`); continue; }
    if (!h.file || !(h.w > 0) || !(h.h > 0)) { problems.push(`hero: «${c.name?.es}» (${c.id}) necesita file, w y h`); continue; }
    if (!exists(h.file)) { problems.push(`hero: «${c.name?.es}» (${c.id}): no existe ${h.file}`); continue; }
    if (heroOf.get(c.id)?.file === h.file) { missing.push({ rule: `hero:${c.id}`, from: 'ya lleva esa foto' }); continue; }
    applied.push({ rule: `hero:${c.id}`, from: heroOf.get(c.id)?.file || null, to: h.file });
    heroOf.set(c.id, { file: h.file, w: h.w, h: h.h });
  }
  return { applied, missing, problems };
}
