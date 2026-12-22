#!/usr/bin/env node
// [TEST-ESTRUCTURA] Pruebas de los cambios de estructura del catálogo (site/lib/structure.mjs y data/catalog/estructura.curated.json): con datos sintéticos, mover una categoría de padre, quitar una
// ficha de una categoría, y avisar de lo que ya no tiene efecto o rompería la web (padre inexistente, ciclo, ficha sin categoría); con el catálogo real y en el MISMO orden que la compilación (textos →
// URL → estructura), «Resistencias | Bancos de carga» queda separada en «Resistencias» y «Bancos de carga»: nombres en los 4 idiomas, URL nuevas con una redirección 301 cada una (original → final), enlaces
// internos al día, ninguna ruta repetida, cada ficha en su sitio, la ficha de los bancos de carga ya sin «Resistencias» en su ruta de navegación y la categoría nueva colocada en el orden de
// «Original» (tarjetas de Productos, menú flotante): sin eso existe pero no se ve. Además, «Resistencias de puesta a tierra» (la resistencia en neutro) es la tercera categoría principal; cada
// una lleva la foto que dice el documento del cliente (tarjeta y foto grande de la página) y las subcategorías de Resistencias llevan la palabra «Resistencia» en el título.
//   node scripts/test-estructura.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyTerminology, applyPathFixes } from '../site/lib/terminology.mjs';
import { applyStructure, applyLayout, applyCategoryImages, applyHeroes } from '../site/lib/structure.mjs';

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
  r = applyLayout({ rules: [{ list: 'shop', insert: 1, after: 3, move: true }], layout: l });
  ok(JSON.stringify(l.shop) === '[2,9,3,1]' && r.applied.length === 1 && r.problems.length === 0, 'layout: con move una categoría que ya estaba se cambia de sitio (una sola vez en la lista)');
  r = applyLayout({ rules: [{ list: 'shop', insert: 1, after: 3, move: true }, { list: 'shop', insert: 2, after: 3 }], layout: l });
  ok(r.applied.length === 0 && r.missing.length === 2 && JSON.stringify(l.shop) === '[2,9,3,1]', 'layout: un move ya hecho, o una categoría que ya está sin move, se avisan como «sin efecto»');
  l = lay(); applyLayout({ rules: [{ list: 'shop', insert: 9, after: 2 }, { list: 'panel', insert: 9, after: 3 }, { list: 'sub', parent: 2, remove: 7 }], layout: l });
  r = applyLayout({ rules: [{ list: 'shop', insert: 9, after: 2 }, { list: 'sub', parent: 2, remove: 7 }], layout: l });
  ok(r.applied.length === 0 && r.missing.length === 2 && r.problems.length === 0, 'layout: una regla ya aplicada se avisa como «sin efecto»');
  l = lay();
  r = applyLayout({ rules: [{ list: 'shop', insert: 9, after: 99 }, { list: 'otra', insert: 9, after: 1 }, { list: 'sub', parent: 5, remove: 1 }], layout: l });
  ok(r.problems.length === 3 && JSON.stringify(l) === JSON.stringify(lay()), 'layout: rechaza la categoría de referencia que falta, la lista desconocida y el padre sin lista, sin tocar nada');
}

// ── fotos de categoría y fotos grandes, con datos sintéticos
{
  /** Dos categorías de ejemplo, cada una con su foto de tarjeta. */
  const cats = () => [{ id: 1, name: { es: 'A' }, image: { file: 'a.webp', thumb: 'a-t.webp', w: 10, h: 10 } }, { id: 2, name: { es: 'B' }, image: null }];
  const nueva = { file: 'n.webp', thumb: 'n-t.webp', w: 500, h: 400 };
  let c = cats();
  let r = applyCategoryImages({ rules: [{ category: 1, image: nueva }, { category: 2, image: nueva }], categories: c });
  ok(JSON.stringify(c[0].image) === JSON.stringify(nueva) && JSON.stringify(c[1].image) === JSON.stringify(nueva) && r.applied.length === 2 && r.problems.length === 0, 'fotos: cambia la foto de la tarjeta (con o sin foto previa)');
  r = applyCategoryImages({ rules: [{ category: 1, image: nueva }], categories: c });
  ok(r.applied.length === 0 && r.missing.length === 1 && r.problems.length === 0, 'fotos: una regla ya aplicada se avisa como «sin efecto»');
  c = cats();
  r = applyCategoryImages({ rules: [{ category: 9, image: nueva }, { category: 1, image: { file: 'n.webp' } }, { category: 1, image: nueva }], categories: c, exists: (f) => f !== 'n-t.webp' });
  ok(r.problems.length === 3 && JSON.stringify(c) === JSON.stringify(cats()), 'fotos: rechaza la categoría que falta, la foto sin tamaño y el archivo que no existe, sin tocar nada');
  const hero = new Map([[1, { file: 'h.jpg', w: 1200, h: 580 }]]);
  r = applyHeroes({ rules: [{ category: 1, hero: { file: 'h2.jpg', w: 1200, h: 580 } }, { category: 2, hero: { file: 'h2.jpg', w: 1200, h: 580 } }], heroOf: hero, categories: cats() });
  ok(r.applied.length === 2 && hero.get(1).file === 'h2.jpg' && hero.get(2).file === 'h2.jpg' && r.problems.length === 0, 'foto grande: cambia la de la página (con o sin foto previa)');
  r = applyHeroes({ rules: [{ category: 1, hero: { file: 'h2.jpg', w: 1200, h: 580 } }], heroOf: hero, categories: cats() });
  ok(r.applied.length === 0 && r.missing.length === 1, 'foto grande: una regla ya aplicada se avisa como «sin efecto»');
  const h2 = new Map();
  r = applyHeroes({ rules: [{ category: 9, hero: { file: 'h.jpg', w: 1, h: 1 } }, { category: 1, hero: { file: 'h.jpg' } }, { category: 1, hero: { file: 'h.jpg', w: 1, h: 1 } }], heroOf: h2, categories: cats(), exists: () => false });
  ok(r.problems.length === 3 && h2.size === 0, 'foto grande: rechaza la categoría que falta, la foto sin tamaño y el archivo que no existe, sin tocar nada');
}

// ── con el catálogo real, en el orden de la compilación
{
  const est = load('estructura.curated.json');
  ok(est.moves?.length === 2 && est.unassign?.length === 2 && est.images?.length === 2 && est.heroes?.length === 1 && est.layout?.length === 7 && est.texts?.length === 24 && est.paths?.length === 11, 'el archivo trae 2 movimientos, 2 desasignados, 2 fotos de tarjeta, 1 foto grande, 7 reglas de orden, 24 textos y 11 reglas de URL');
  const products = load('products.json'), categories = load('categories.json'), pages = load('pages.json');
  const before = clone({ products, categories, pages });
  const terms = load('terminology.curated.json');
  /** Elemento de una lista de productos o categorías por su id. */
  const byId = (a, id) => a.find((x) => x.id === id);
  // 1) textos
  const t = applyTerminology({ rules: est.texts, products, categories, pages });
  ok(t.missing.length === 0 && t.applied.length === 24, 'los 24 textos surten efecto' + (t.missing.length ? ': ' + JSON.stringify(t.missing) : ''));
  const nombres = { es: 'Resistencias', en: 'Resistors', fr: 'Résistances', de: 'Widerstände' };
  for (const [l, n] of Object.entries(nombres)) ok(byId(categories, 88).name[l] === n, `categoría 88 se llama «${n}» en ${l}`);
  ok(byId(categories, 93).name.es === 'Bancos de carga' && byId(categories, 93).name.en === 'Load banks', 'Bancos de carga conserva su nombre');
  // la ficha 964 ya no se llama «Resistencias – Banco de carga» (petición del cliente, 22 dic 2026)
  const ficha = { es: 'Banco de carga', en: 'Load bank', fr: 'Banc de charge', de: 'Lastbank' };
  for (const [l, n] of Object.entries(ficha)) ok(byId(products, 964).name[l] === n, `la ficha 964 se llama «${n}» en ${l}`);
  ok(byId(categories, 95).name.es === 'Resistencias de puesta a tierra' && byId(categories, 95).name.en === 'Grounding resistors', 'Resistencias de puesta a tierra conserva su nombre');
  // las subcategorías llevan la palabra «Resistencia» en el título (documento del cliente), en los 4 idiomas
  const subs = { 92: { es: 'Resistencias cementadas', en: 'Cemented resistors', fr: 'Résistances cimentées', de: 'Zementierte Widerstände' }, 120: { es: 'Resistencia en caja', en: 'Boxed resistor', fr: 'Résistance en boîte', de: 'Widerstand in Box' }, 90: { es: 'Resistencias helicoidales', en: 'Helical resistors', fr: 'Résistances hélicoïdales', de: 'Wendelwiderstände' } };
  for (const [id, ns] of Object.entries(subs)) for (const [l, n] of Object.entries(ns)) ok(byId(categories, +id).name[l] === n, `subcategoría ${id} se llama «${n}» en ${l}`);
  ok(JSON.stringify(pages).includes('Resistencias (5)') && JSON.stringify(pages).includes('Resistors (5)'), 'la tarjeta de la página de productos cuenta 5 productos (sin los bancos de carga ni la puesta a tierra)');
  ok(JSON.stringify(pages).indexOf('Resistencias | Bancos de carga') === -1 && JSON.stringify(pages).indexOf('Resistors : Load banks') === -1, 'la página de productos ya no dice «Resistencias | Bancos de carga» (ni en inglés)');
  // 2) URL
  const NUEVAS = 26;            // 25 de la separación de los bancos de carga + 1 de la puesta a tierra en castellano (en en/fr/de la ruta ya cambiaba: su redirección se queda en una sola)
  const u = applyPathFixes({ rules: [...terms.paths, ...est.paths], products, categories, pages });
  ok(u.missing.length === 0, 'URL: todas las reglas surten efecto' + (u.missing.length ? ': ' + JSON.stringify(u.missing) : ''));
  ok(u.redirects.length === 7 + NUEVAS, `URL: ${7 + NUEVAS} redirecciones (7 de «inverter» + ${NUEVAS} de esta separación), salen ${u.redirects.length}`);
  const nuevas = u.redirects.filter(([old]) => /resistencias|resistors-load-banks|resistances-bancs-de-charge|widerstande-lastbanke/.test(old));
  ok(nuevas.length === NUEVAS, `URL: ${NUEVAS} redirecciones de Resistencias, puesta a tierra y Bancos de carga, salen ${nuevas.length}`);
  for (const [old, nuevo] of nuevas) ok(before.categories.some((x) => Object.values(x.path || {}).includes(old)), `URL: la redirección parte de una URL original del catálogo (${old})`);
  const esperado = { es: '/categoria-producto/bancos-de-carga/', en: '/en/categoria-producto/load-banks/', fr: '/fr/categoria-producto/bancs-de-charge/', de: '/de/categoria-producto/ladebanke/' };
  for (const [l, ruta] of Object.entries(esperado)) ok(byId(categories, 93).path[l] === ruta, `URL: Bancos de carga en ${l} es ${ruta}`);
  const tierra = { es: '/categoria-producto/resistencias-de-puesta-a-tierra/', en: '/en/categoria-producto/grounding-resistors/', fr: '/fr/categoria-producto/resistances-de-mise-a-la-terre/', de: '/de/categoria-producto/erdungswiderstande/' };
  for (const [l, ruta] of Object.entries(tierra)) ok(byId(categories, 95).path[l] === ruta, `URL: Resistencias de puesta a tierra en ${l} es ${ruta}`);
  ok(byId(categories, 88).path.es === '/categoria-producto/resistencias/' && byId(categories, 88).path.en === '/en/categoria-producto/resistors/' && byId(categories, 88).path.fr === '/fr/categoria-producto/resistances/' && byId(categories, 88).path.de === '/de/categoria-producto/widerstande/', 'URL: Resistencias sin «bancos de carga» en los 4 idiomas');
  for (const id of [90, 92, 94, 120, 444]) for (const l of ['en', 'fr', 'de']) ok(!/load-banks|lastbanke|bancs-de-charge/.test(byId(categories, id).path[l]) && byId(categories, id).path[l].startsWith(byId(categories, 88).path[l]), `URL: la subcategoría ${id} (${l}) cuelga de la ruta nueva de Resistencias`);
  ok(byId(categories, 93).slug.en === 'load-banks' && byId(categories, 88).slug.en === 'resistors', 'URL: los slugs acompañan a la ruta');
  for (const l of ['es', 'en', 'fr', 'de']) { const all = [...products, ...categories].map((x) => x.path?.[l]).filter(Boolean); ok(new Set(all).size === all.length, `URL: ninguna ruta repetida en ${l}`); }
  const html = JSON.stringify(pages);
  ok(!u.redirects.some(([old]) => html.includes(old)), 'URL: ninguna página enlaza ya a una URL antigua');
  ok(html.includes('/categoria-producto/bancos-de-carga/') && !html.includes('/resistencias/bancos-de-carga/'), 'URL: los enlaces a Bancos de carga apuntan a la ruta nueva');
  // 3) estructura
  const s = applyStructure({ moves: est.moves, unassign: est.unassign, categories, products });
  ok(s.problems.length === 0 && s.missing.length === 0 && s.applied.length === 4, 'estructura: 4 cambios aplicados, sin avisos' + (s.problems.length ? ': ' + JSON.stringify(s.problems) : ''));
  ok([88, 93, 95].every((id) => byId(categories, id).parent === 0), 'Resistencias, Bancos de carga y Resistencias de puesta a tierra son categorías principales');
  /** Ids de una categoría y de todas sus descendientes. */
  const subtree = (id) => [id, ...categories.filter((c) => c.parent === id).flatMap((c) => subtree(c.id))];
  /** Ids de los productos de una categoría y sus subcategorías, ordenados. */
  const prodsOf = (id) => { const ids = new Set(subtree(id)); return products.filter((p) => p.category_ids.some((x) => ids.has(x))).map((p) => p.id).sort((a, b) => a - b); };
  ok(JSON.stringify(prodsOf(88)) === JSON.stringify([965, 8339, 8340, 8346, 15355]), `Resistencias lista sus 5 productos, sin el banco de carga ni la puesta a tierra (${prodsOf(88)})`);
  ok(JSON.stringify(prodsOf(95)) === '[966]' && JSON.stringify(byId(products, 966).category_ids) === '[95]', 'Resistencias de puesta a tierra lista solo su producto, y la ficha 966 ya no cuelga de Resistencias');
  ok(JSON.stringify(prodsOf(93)) === '[964]', `Bancos de carga lista solo su producto (${prodsOf(93)})`);
  ok(JSON.stringify(byId(products, 964).category_ids) === '[93]', 'la ficha 964 solo cuelga de Bancos de carga (su ruta de navegación ya no dice Resistencias)');
  const otros = products.filter((p) => ![964, 966].includes(p.id)).every((p) => JSON.stringify(p.category_ids) === JSON.stringify(byId(before.products, p.id).category_ids));
  ok(otros, 'ninguna otra ficha cambia de categorías');
  // 4) orden de «Original»: la categoría nueva sale junto a Resistencias
  const lay = load('original-layout.json'), layBefore = clone(lay);
  const L = applyLayout({ rules: est.layout, layout: lay });
  ok(L.problems.length === 0 && L.missing.length === 0 && L.applied.length === 7, 'orden de «Original»: 7 cambios aplicados, sin avisos' + (L.problems.length ? ': ' + JSON.stringify(L.problems) : ''));
  ok(JSON.stringify(lay.shop.slice(lay.shop.indexOf(122), lay.shop.indexOf(122) + 5)) === '[122,95,93,88,22]' && lay.shop.length === layBefore.shop.length + 2 && [95, 93, 88].every((id) => lay.shop.filter((x) => x === id).length === 1), 'orden de «Original»: en Productos, tras «Reostatos y potenciómetros bobinados» van Resistencias de puesta a tierra, Bancos de carga y Resistencias, cada una una sola vez');
  ok(lay.panel[lay.panel.indexOf(88) + 1] === 93 && lay.panel[lay.panel.indexOf(88) - 1] === 95 && lay.panel.length === layBefore.panel.length + 2 && [95, 93, 88].every((id) => lay.panel.filter((x) => x === id).length === 1), 'orden de «Original»: en el menú flotante, puesta a tierra, Resistencias y Bancos de carga siguen juntas');
  ok(!lay.sub['88'].includes(93) && !lay.sub['88'].includes(95) && lay.sub['88'].length === layBefore.sub['88'].length - 2, 'orden de «Original»: ya no son subcategorías de Resistencias');
  ok(JSON.stringify(Object.entries(lay.sub).filter(([k]) => k !== '88')) === JSON.stringify(Object.entries(layBefore.sub).filter(([k]) => k !== '88')), 'orden de «Original»: las subcategorías de las demás categorías no cambian');
  ok(lay.shop.concat(lay.panel).every((id) => byId(categories, id)), 'orden de «Original»: todas las categorías de las listas existen');
  // 5) fotos: tarjetas y foto grande
  const I = applyCategoryImages({ rules: est.images, categories, exists: (f) => fs.existsSync(path.join(ROOT, 'site', f)) });
  ok(I.problems.length === 0 && I.missing.length === 0 && I.applied.length === 2, 'fotos: 2 tarjetas cambiadas, sin avisos' + (I.problems.length ? ': ' + JSON.stringify(I.problems) : ''));
  ok(byId(categories, 95).image.file === 'assets/media/foto-966-88b67e33.webp', 'fotos: Resistencias de puesta a tierra lleva la foto nueva (armario cerrado con dos aisladores)');
  ok(byId(categories, 93).image.file === 'assets/media/64858880-banco-de-carga1-1.webp' && byId(before.categories, 93).image.file === byId(categories, 93).image.file, 'fotos: Bancos de carga conserva la foto que ya tenía («dejar la foto que está»)');
  ok(/^assets\/media\/categoria-88-[0-9a-f]{8}\.webp$/.test(byId(categories, 88).image.file) && /-t\.webp$/.test(byId(categories, 88).image.thumb), 'fotos: Resistencias lleva la foto de «Resistencia en caja»');
  const heroOf = new Map(Object.entries(lay.hero).map(([k, v]) => [+k, v]));
  const H = applyHeroes({ rules: est.heroes, heroOf, categories, exists: (f) => fs.existsSync(path.join(ROOT, 'site', f)) });
  ok(H.problems.length === 0 && H.missing.length === 0 && H.applied.length === 1 && heroOf.get(88).file === 'assets/img/original/resistencias-generales.jpg' && heroOf.get(88).w === 1200 && heroOf.get(88).h === 580, 'foto grande: la página de Resistencias ya no enseña el banco de carga ni la caja de puesta a tierra');
  // lo demás del catálogo no se mueve
  const iguales = categories.filter((c) => ![88, 93, 95].includes(c.id)).every((c) => c.parent === byId(before.categories, c.id).parent);
  ok(iguales, 'ninguna otra categoría cambia de padre');
}

console.log(`\n${fail ? '✗' : '✓'} estructura: ${pass} comprobaciones correctas${fail ? `, ${fail} FALLAN` : ''}`);
process.exit(fail ? 1 : 0);
