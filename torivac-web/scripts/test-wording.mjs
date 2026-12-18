#!/usr/bin/env node
// [TEST-WORDING] Pruebas de las correcciones de redacción (data/catalog/wording.curated.json, aplicadas con site/lib/terminology.mjs): Torivac FABRICA, así que la web no dice «distribuimos» ni habla de
// «distribuidores» (ni distributors, distributeurs, Händler…). Con el catálogo real: todas las frases de todas las reglas aparecen (si el catálogo cambia y una frase desaparece, falla); tras aplicarlas, en
// ninguno de los cuatro idiomas queda la palabra en nombres, textos cortos, descripciones, SEO, categorías ni páginas; antes sí estaba (la prueba no es vacía); no cambian nombres, URL, fotos ni otras
// páginas; y lo que no se pidió tocar sigue como estaba (los verbos «distribuir», los «intermediarios»).
//   node scripts/test-wording.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyTerminology } from '../site/lib/terminology.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CAT = path.join(ROOT, 'data', 'catalog');
/** Lee un JSON de data/catalog. */
const load = (f) => JSON.parse(fs.readFileSync(path.join(CAT, f), 'utf8'));
/** Copia profunda de datos JSON. */
const clone = (o) => JSON.parse(JSON.stringify(o));
let pass = 0, fail = 0;
/** Anota una comprobación: correcta, o fallo con su mensaje. */
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.error('  ✗ ' + msg); } };

// la palabra prohibida en cada idioma (el «distribuir» como verbo y los «intermediarios» NO cuentan)
const PROHIBIDA = {
  es: /distribuidor\w*|distribuimos/i,
  en: /distributor\w*/i,
  fr: /distributeur\w*/i,
  de: /Verteiler\w*|Vertreiber\w*|(?<!Zwischen)Händler\w*|Distributor\w*|Vertriebspartner\w*/i,
};
const LANGS = Object.keys(PROHIBIDA);

/** Todas las cadenas de un valor JSON (cadena, lista u objeto), con su ruta, para buscar texto. */
function* cadenas(v, ruta = '') {
  if (typeof v === 'string') yield [ruta, v];
  else if (Array.isArray(v)) for (let i = 0; i < v.length; i++) yield* cadenas(v[i], `${ruta}[${i}]`);
  else if (v && typeof v === 'object') for (const k of Object.keys(v)) yield* cadenas(v[k], `${ruta}.${k}`);
}

/** Cuántas cadenas del catálogo (productos, categorías y páginas) de un idioma llevan la palabra prohibida de ese idioma. */
function contar({ products, categories, pages }, lang) {
  const re = PROHIBIDA[lang];
  let n = 0;
  for (const p of products) for (const k of ['name', 'short', 'description', 'seo']) for (const [, s] of cadenas(p[k]?.[lang])) if (re.test(s)) n++;
  for (const c of categories) for (const k of ['name', 'description', 'seo']) for (const [, s] of cadenas(c[k]?.[lang])) if (re.test(s)) n++;
  for (const [, pg] of Object.entries(pages[lang] || {})) for (const [, s] of cadenas(pg)) if (re.test(s)) n++;
  return n;
}

// ── con datos sintéticos: la regla solo toca su idioma, su destino y su frase
{
  const products = [{ id: 1, description: { es: [{ t: 'p', h: 'Para fabricantes y distribuidores.' }], en: [{ t: 'p', h: 'For manufacturers and distributors.' }] } }];
  const r = applyTerminology({ rules: [{ scope: 'product', id: 1, lang: 'es', fields: ['description'], pairs: [['fabricantes y distribuidores', 'fabricantes']] }], products, categories: [], pages: {} });
  ok(products[0].description.es[0].h === 'Para fabricantes.', 'sustituye la frase en castellano');
  ok(products[0].description.en[0].h === 'For manufacturers and distributors.', 'no toca el inglés');
  ok(r.applied.length === 1 && r.missing.length === 0, 'una regla aplicada, nada que avisar');
}

// ── con el catálogo real
{
  const products = load('products.json'), categories = load('categories.json'), pages = load('pages.json');
  const term = load('terminology.curated.json').rules;
  const wording = load('wording.curated.json');
  const rules = wording.rules;
  ok(typeof wording._doc === 'string' && wording._doc.length > 50, 'el archivo explica para qué sirve (_doc)');
  ok(rules.length > 0 && rules.every((r) => LANGS.includes(r.lang) && r.why && r.pairs?.length && r.fields?.length), 'cada regla tiene idioma, motivo, campos y frases');
  ok(LANGS.every((l) => rules.some((r) => r.lang === l)), 'hay reglas en los cuatro idiomas');
  ok(rules.every((r) => r.pairs.every(([de, a]) => typeof de === 'string' && typeof a === 'string' && de !== a && !PROHIBIDA[r.lang].test(a))), 'ninguna frase nueva lleva la palabra prohibida ni es igual a la antigua');

  // el estado en que lo deja la compilación: primero terminología, luego redacción
  applyTerminology({ rules: term, products, categories, pages });
  const before = clone({ products, categories, pages });
  const nBefore = Object.fromEntries(LANGS.map((l) => [l, contar(before, l)]));
  for (const l of LANGS) ok(nBefore[l] > 0, `antes de aplicar, ${l} lleva la palabra (${nBefore[l]} cadenas): la prueba no es vacía`);
  const r = applyTerminology({ rules, products, categories, pages });
  ok(r.missing.length === 0, 'todas las frases de todas las reglas aparecen en el catálogo' + (r.missing.length ? ': ' + JSON.stringify(r.missing) : ''));
  ok(r.applied.length === rules.length, `se aplican las ${rules.length} reglas`);
  const after = { products, categories, pages };
  for (const l of LANGS) ok(contar(after, l) === 0, `tras aplicarlas, ${l} ya no dice «distribuidor» (quedan ${contar(after, l)})`);

  // lo que NO se pidió tocar
  /** Elemento de una lista por su id. */
  const byId = (a, id) => a.find((x) => x.id === id);
  for (const p of products) {
    const b = byId(before.products, p.id);
    ok(JSON.stringify(p.name) === JSON.stringify(b.name) && JSON.stringify(p.short) === JSON.stringify(b.short), `producto ${p.id}: nombre y texto corto intactos`);
    ok(JSON.stringify(p.slug) === JSON.stringify(b.slug) && JSON.stringify(p.path) === JSON.stringify(b.path) && JSON.stringify(p.images) === JSON.stringify(b.images), `producto ${p.id}: URL y fotos intactas`);
  }
  const tocados = new Set(rules.filter((r) => r.scope === 'product').map((r) => r.id));
  for (const p of products) if (!tocados.has(p.id)) ok(JSON.stringify(p) === JSON.stringify(byId(before.products, p.id)), `producto ${p.id}: sin regla, sin cambios`);
  for (const c of categories) { const b = byId(before.categories, c.id); ok(JSON.stringify(c.name) === JSON.stringify(b.name) && JSON.stringify(c.slug) === JSON.stringify(b.slug) && JSON.stringify(c.path) === JSON.stringify(b.path), `categoría ${c.id}: nombre y URL intactos`); }
  const rutas = new Set(rules.filter((r) => r.scope === 'page').map((r) => `${r.lang} ${r.path}`));
  for (const l of LANGS) for (const k of Object.keys(pages[l] || {})) if (!rutas.has(`${l} ${k}`)) ok(JSON.stringify(pages[l][k]) === JSON.stringify(before.pages[l][k]), `página ${k}: sin regla, sin cambios`);

  // el sentido: «fabricamos» y «fabricantes» donde antes decía «distribuimos» y «distribuidores»
  const p966 = byId(products, 966), cat = byId(categories, 101);
  /** Todo el texto de la descripción de un producto en un idioma, en una sola cadena. */
  const txt = (p, l) => [...cadenas(p.description[l])].map(([, s]) => s).join(' ');
  ok(txt(p966, 'es').includes('Somos fabricantes especializados en regulación de tensión'), '966 (es): «Somos fabricantes especializados…»');
  ok(txt(p966, 'en').includes('We are specialized manufacturers in voltage regulation'), '966 (en): «We are specialized manufacturers…»');
  ok(txt(p966, 'fr').includes('Nous sommes des fabricants spécialisés'), '966 (fr): «Nous sommes des fabricants spécialisés…»');
  ok(txt(p966, 'de').includes('Wir sind spezialisierte Hersteller für Spannungsregelung'), '966 (de): «Wir sind spezialisierte Hersteller…»');
  ok(cat.seo.es.description === 'En Torivac fabricamos todo tipo de equipos electrónicos de control industrial. Echa un vistazo a nuestro catálogo.', 'categoría 101: «fabricamos todo tipo de equipos…»');
  ok(!cat.seo.en?.description && !cat.seo.fr?.description && !cat.seo.de?.description, 'categoría 101: en/fr/de siguen sin descripción propia (la web usa la de castellano, ya corregida)');
  ok(txt(p966, 'en').includes('not only distribute components, but also manufacture them') && txt(p966, 'de').includes('Zwischenhändler'), 'lo que no pedía tocar sigue igual (el verbo «distribute», los «Zwischenhändler»)');
  const art = pages.es['/eficiencia-de-los-transformadores-clave-en-europa/'];
  const arts = [...cadenas(art)].map(([, s]) => s).join(' ');
  ok(arts.includes('procesos de compra de fabricantes y operadores eléctricos') && arts.includes('Los fabricantes que desean mantenerse a la vanguardia'), 'artículo (es): frases corregidas con sentido');
}

console.log(`${pass} comprobaciones correctas, ${fail} fallos`);
process.exit(fail ? 1 : 0);
