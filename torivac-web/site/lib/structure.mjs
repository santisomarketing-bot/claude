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
