#!/usr/bin/env node
// [TEST-ESTRUCTURA] Pruebas de los cambios de estructura del catálogo (site/lib/structure.mjs y data/catalog/estructura.curated.json): con datos sintéticos, mover una categoría de padre, quitar una
// ficha de una categoría, y avisar de lo que ya no tiene efecto o rompería la web (padre inexistente, ciclo, ficha sin categoría); con el catálogo real y en el MISMO orden que la compilación (textos →
// URL → estructura), «Resistencias | Bancos de carga» queda separada en «Resistencias» y «Bancos de carga»: nombres en los 4 idiomas, URL nuevas con una redirección 301 cada una (original → final), enlaces
// internos al día, ninguna ruta repetida, cada ficha en su sitio, la ficha de los bancos de carga ya sin «Resistencias» en su ruta de navegación y la categoría nueva colocada en el orden de
// «Original» (tarjetas de Productos, menú flotante): sin eso existe pero no se ve.
//   node scripts/test-estructura.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyTerminology, applyPathFixes } from '../site/lib/terminology.mjs';
import { applyStructure, applyLayout } from '../site/lib/structure.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CAT = path.join(ROOT, 'data', 'catalog');
/** Lee un JSON de data/catalog. */
const load = (f) => JSON.parse(fs.readFileSync(path.join(CAT, f), 'utf8'));
/** Copia profunda de datos JSON. */
const clone = (o) => JSON.parse(JSON.stringify(o));
let pass = 0, fail = 0;
/** Anota una comprobación: correcta, o fallo con su mensaje. */
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.error('  ✗ ' + msg); } };

// ── con datos sintéticos
{
  /** Árbol de ejemplo: Madre → Hija → Nieta, más una categoría suelta (Otra). */
  const cats = () => [{ id: 1, parent: 0, name: { es: 'Madre' } }, { id: 2, parent: 1, name: { es: 'Hija' } }, { id: 3, parent: 2, name: { es: 'Nieta' } }, { id: 4, parent: 0, name: { es: 'Otra' } }];
  /** Dos fichas de ejemplo: A cuelga de Hija y Madre; B, solo de Nieta. */
  const prods = () => [{ id: 10, name: { es: 'A' }, category_ids: [2, 1] }, { id: 11, name: { es: 'B' }, category_ids: [3] }];
  let c = cats(), p = prods();
  let r = applyStructure({ moves: [{ category: 2, parent: 0 }, { category: 3, parent: 4 }], unassign: [{ product: 10, categories: [1] }], categories: c, products: p });
  ok(c[1].parent === 0 && c[2].parent === 4 && c[0].parent === 0 && c[3].parent === 0, 'mueve cada categoría a su padre y no toca las demás');
  ok(JSON.stringify(p[0].category_ids) === '[2]' && JSON.stringify(p[1].category_ids) === '[3]', 'quita solo la categoría pedida de la ficha pedida');
  ok(r.applied.length === 3 && r.missing.length === 0 && r.problems.length === 0, 'cuenta lo aplicado y no avisa de nada');
  // lo que ya no tiene efecto se avisa (la regla no se pudre en silencio) y no cambia nada
  r = applyStructure({ moves: [{ category: 2, parent: 0 }], unassign: [{ product: 10, categories: [1] }], categories: c, products: p });
  ok(r.applied.length === 0 && r.missing.length === 2 && r.problems.length === 0, 'una regla ya aplicada se avisa como «sin efecto», sin error');
  // lo que rompería la web se rechaza y no toca los datos
  c = cats(); p = prods();
  r = applyStructure({ moves: [{ category: 99, parent: 0 }, { category: 2, parent: 77 }, { category: 1, parent: 3 }, { category: 1, parent: 1 }], unassign: [{ product: 98, categories: [1] }, { product: 11, categories: [3] }], categories: c, products: p });
  ok(r.problems.length === 6, `rechaza categoría inexistente, padre inexistente, dos ciclos, ficha inexistente y ficha sin categoría (${r.problems.length})`);
  ok(JSON.stringify(c.map((x) => x.parent)) === '[0,1,2,0]' && JSON.stringify(p[1].category_ids) === '[3]', 'y no cambia ningún dato');
}

// ── orden de «Original», con datos sintéticos
{
  /** Orden de «Original» de ejemplo: tarjetas (shop), menú (panel) y subcategorías de la 2. */
  const lay = () => ({ shop: [1, 2, 3], panel: [3, 2, 1], sub: { 2: [7, 8] } });
  let l = lay();
  let r = applyLayout({ rules: [{ list: 'shop', insert: 9, after: 2 }, { list: 'panel', insert: 9, after: 3 }, { list: 'sub', parent: 2, remove: 7 }], layout: l });
  ok(JSON.stringify(l.shop) === '[1,2,9,3]' && JSON.stringify(l.panel) === '[3,9,2,1]' && JSON.stringify(l.sub[2]) === '[8]', 'layout: inserta justo después de la indicada en cada lista y saca de las subcategorías');
  ok(r.applied.length === 3 && r.missing.length === 0 && r.problems.length === 0, 'layout: cuenta lo aplicado y no avisa de nada');
  r = applyLayout({ rules: [{ list: 'shop', insert: 9, after: 2 }, { list: 'sub', parent: 2, remove: 7 }], layout: l });
  ok(r.applied.length === 0 && r.missing.length === 2 && r.problems.length === 0, 'layout: una regla ya aplicada se avisa como «sin efecto»');
  l = lay();
  r = applyLayout({ rules: [{ list: 'shop', insert: 9, after: 99 }, { list: 'otra', insert: 9, after: 1 }, { list: 'sub', parent: 5, remove: 1 }], layout: l });
  ok(r.problems.length === 3 && JSON.stringify(l) === JSON.stringify(lay()), 'layout: rechaza la categoría de referencia que falta, la lista desconocida y el padre sin lista, sin tocar nada');
}

// ── con el catálogo real, en el orden de la compilación
{
  const est = load('estructura.curated.json');
  ok(est.moves?.length === 1 && est.unassign?.length === 1 && est.layout?.length === 3 && est.texts?.length === 8 && est.paths?.length === 7, 'el archivo trae 1 movimiento, 1 desasignado, 3 reglas de orden, 8 textos y 7 reglas de URL');
  const products = load('products.json'), categories = load('categories.json'), pages = load('pages.json');
  const before = clone({ products, categories, pages });
  const terms = load('terminology.curated.json');
  /** Elemento de una lista de productos o categorías por su id. */
  const byId = (a, id) => a.find((x) => x.id === id);
  // 1) textos
  const t = applyTerminology({ rules: est.texts, products, categories, pages });
  ok(t.missing.length === 0 && t.applied.length === 8, 'los 8 textos surten efecto' + (t.missing.length ? ': ' + JSON.stringify(t.missing) : ''));
  const nombres = { es: 'Resistencias', en: 'Resistors', fr: 'Résistances', de: 'Widerstände' };
  for (const [l, n] of Object.entries(nombres)) ok(byId(categories, 88).name[l] === n, `categoría 88 se llama «${n}» en ${l}`);
  ok(byId(categories, 93).name.es === 'Bancos de carga' && byId(categories, 93).name.en === 'Load banks', 'Bancos de carga conserva su nombre');
  ok(JSON.stringify(pages).indexOf('Resistencias | Bancos de carga') === -1 && JSON.stringify(pages).indexOf('Resistors : Load banks') === -1, 'la página de productos ya no dice «Resistencias | Bancos de carga» (ni en inglés)');
  // 2) URL
  const u = applyPathFixes({ rules: [...terms.paths, ...est.paths], products, categories, pages });
  ok(u.missing.length === 0, 'URL: todas las reglas surten efecto' + (u.missing.length ? ': ' + JSON.stringify(u.missing) : ''));
  ok(u.redirects.length === 7 + 25, `URL: 32 redirecciones (7 de «inverter» + 25 de esta separación), salen ${u.redirects.length}`);
  const nuevas = u.redirects.filter(([old]) => /resistencias|resistors-load-banks|resistances-bancs-de-charge|widerstande-lastbanke/.test(old));
  ok(nuevas.length === 25, `URL: 25 redirecciones de Resistencias y Bancos de carga, salen ${nuevas.length}`);
  for (const [old, nuevo] of nuevas) ok(before.categories.some((x) => Object.values(x.path || {}).includes(old)), `URL: la redirección parte de una URL original del catálogo (${old})`);
  const esperado = { es: '/categoria-producto/bancos-de-carga/', en: '/en/categoria-producto/load-banks/', fr: '/fr/categoria-producto/bancs-de-charge/', de: '/de/categoria-producto/ladebanke/' };
  for (const [l, ruta] of Object.entries(esperado)) ok(byId(categories, 93).path[l] === ruta, `URL: Bancos de carga en ${l} es ${ruta}`);
  ok(byId(categories, 88).path.es === '/categoria-producto/resistencias/' && byId(categories, 88).path.en === '/en/categoria-producto/resistors/' && byId(categories, 88).path.fr === '/fr/categoria-producto/resistances/' && byId(categories, 88).path.de === '/de/categoria-producto/widerstande/', 'URL: Resistencias sin «bancos de carga» en los 4 idiomas');
  for (const id of [90, 92, 94, 95, 120, 444]) for (const l of ['en', 'fr', 'de']) ok(!/load-banks|lastbanke|bancs-de-charge/.test(byId(categories, id).path[l]) && byId(categories, id).path[l].startsWith(byId(categories, 88).path[l]), `URL: la subcategoría ${id} (${l}) cuelga de la ruta nueva de Resistencias`);
  ok(byId(categories, 93).slug.en === 'load-banks' && byId(categories, 88).slug.en === 'resistors', 'URL: los slugs acompañan a la ruta');
  for (const l of ['es', 'en', 'fr', 'de']) { const all = [...products, ...categories].map((x) => x.path?.[l]).filter(Boolean); ok(new Set(all).size === all.length, `URL: ninguna ruta repetida en ${l}`); }
  const html = JSON.stringify(pages);
  ok(!u.redirects.some(([old]) => html.includes(old)), 'URL: ninguna página enlaza ya a una URL antigua');
  ok(html.includes('/categoria-producto/bancos-de-carga/') && !html.includes('/resistencias/bancos-de-carga/'), 'URL: los enlaces a Bancos de carga apuntan a la ruta nueva');
  // 3) estructura
  const s = applyStructure({ moves: est.moves, unassign: est.unassign, categories, products });
  ok(s.problems.length === 0 && s.missing.length === 0 && s.applied.length === 2, 'estructura: 2 cambios aplicados, sin avisos' + (s.problems.length ? ': ' + JSON.stringify(s.problems) : ''));
  ok(byId(categories, 93).parent === 0 && byId(categories, 88).parent === 0, 'Bancos de carga y Resistencias son categorías principales');
  /** Ids de una categoría y de todas sus descendientes. */
  const subtree = (id) => [id, ...categories.filter((c) => c.parent === id).flatMap((c) => subtree(c.id))];
  /** Ids de los productos de una categoría y sus subcategorías, ordenados. */
  const prodsOf = (id) => { const ids = new Set(subtree(id)); return products.filter((p) => p.category_ids.some((x) => ids.has(x))).map((p) => p.id).sort((a, b) => a - b); };
  ok(JSON.stringify(prodsOf(88)) === JSON.stringify([965, 966, 8339, 8340, 8346, 15355]), `Resistencias lista sus 6 productos, sin el banco de carga (${prodsOf(88)})`);
  ok(JSON.stringify(prodsOf(93)) === '[964]', `Bancos de carga lista solo su producto (${prodsOf(93)})`);
  ok(JSON.stringify(byId(products, 964).category_ids) === '[93]', 'la ficha 964 solo cuelga de Bancos de carga (su ruta de navegación ya no dice Resistencias)');
  const otros = products.filter((p) => p.id !== 964).every((p) => JSON.stringify(p.category_ids) === JSON.stringify(byId(before.products, p.id).category_ids));
  ok(otros, 'ninguna otra ficha cambia de categorías');
  // 4) orden de «Original»: la categoría nueva sale junto a Resistencias
  const lay = load('original-layout.json'), layBefore = clone(lay);
  const L = applyLayout({ rules: est.layout, layout: lay });
  ok(L.problems.length === 0 && L.missing.length === 0 && L.applied.length === 3, 'orden de «Original»: 3 cambios aplicados, sin avisos' + (L.problems.length ? ': ' + JSON.stringify(L.problems) : ''));
  for (const k of ['shop', 'panel']) ok(lay[k][lay[k].indexOf(88) + 1] === 93 && lay[k].length === layBefore[k].length + 1 && lay[k].filter((x) => x === 93).length === 1, `orden de «Original»: ${k}: Bancos de carga va justo después de Resistencias, una sola vez`);
  ok(!lay.sub['88'].includes(93) && lay.sub['88'].length === layBefore.sub['88'].length - 1, 'orden de «Original»: ya no es una subcategoría de Resistencias');
  ok(JSON.stringify(Object.entries(lay.sub).filter(([k]) => k !== '88')) === JSON.stringify(Object.entries(layBefore.sub).filter(([k]) => k !== '88')), 'orden de «Original»: las subcategorías de las demás categorías no cambian');
  ok(lay.shop.concat(lay.panel).every((id) => byId(categories, id)), 'orden de «Original»: todas las categorías de las listas existen');
  // lo demás del catálogo no se mueve
  const iguales = categories.filter((c) => ![88, 93].includes(c.id)).every((c) => c.parent === byId(before.categories, c.id).parent);
  ok(iguales, 'ninguna otra categoría cambia de padre');
}

console.log(`\n${fail ? '✗' : '✓'} estructura: ${pass} comprobaciones correctas${fail ? `, ${fail} FALLAN` : ''}`);
process.exit(fail ? 1 : 0);
