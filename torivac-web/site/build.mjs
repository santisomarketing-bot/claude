#!/usr/bin/env node
// [BUILD] Generador del sitio estático Torivac (demo).  Uso:  node site/build.mjs [--base=https://dominio] [--out=carpeta]
// Lee data/catalog/*.json (fuente única de verdad) y escribe dist/ (HTML por idioma + assets + datos para JS).
// Secciones: [LOAD] [CATS] [PRODUCTS] [SITE] [EMIT] [DATA] [ASSETS]

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Ctx, writeFile, esc, attr, mapLink, plain, setCleanUrls, setVersionedAssets, VERSION_MARK } from './lib/render.mjs';
import { htaccess, langHtaccess, robotsTxt, basePathOf } from './lib/hosting.mjs';
import { LANGS, T, t } from './lib/i18n.mjs';
import * as TPL from './templates.mjs';
import { productNode, videoNode, itemListNode, postNode, jsonScript, clip } from './lib/seo.mjs';
import { loadGoogle, cspHosts, verifyFileBody } from './lib/google.mjs';
import { cookieTitle } from './lib/cookies.mjs';
import { THEMES, themeBootJs } from './lib/themes.mjs';
import { plainTextScript, blogMarkdownScript } from './lib/shared-client.mjs';
import { applyApproved } from './lib/proposals-apply.mjs';
import { applyTerminology, applyPathFixes } from './lib/terminology.mjs';
import { applyStructure, applyLayout, applyCategoryImages, applyHeroes } from './lib/structure.mjs';
import { applyProductImages } from './lib/product-images.mjs';
import { dropBuilderLabels } from './lib/outline.mjs';
import { loadNewContent, applyNewContent } from './lib/newcontent.mjs';
import { blogShell, splitIndex, llmsHeads } from './lib/blog-shell.mjs';
import crypto from 'node:crypto';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CAT = path.join(ROOT, 'data', 'catalog');
// Valor de la opción `--k=valor` de la línea de comandos ('' si no se pasó).
const arg0 = (k) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || '').split('=').slice(1).join('=');
const DIST = arg0('out') ? path.resolve(arg0('out')) : path.join(ROOT, 'dist');            // --out=carpeta (p. ej. para auditar SEO con --base sin tocar dist/)
// Igual que arg0: valor de la opción `--k=valor` de la línea de comandos ('' si no se pasó).
const arg = (k) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || '').split('=').slice(1).join('=');
const ABS = arg('base') || '';
const STAGING = process.argv.includes('--staging') || process.env.TORIVAC_STAGING === '1';   // dominio de pruebas: noindex, robots Disallow y cinta «entorno de pruebas»
const PHP_API = process.argv.includes('--php-api');                                          // el API (PHP) vive en la misma web, en /api (hosting con cPanel)
// [THEME] aspecto de la web: «ficha» = Ficha técnica (nuevo, por defecto) · «clasico» = el de la web original. Ver docs/DISENO-TEMAS.md
const THEME = arg('theme') || process.env.TORIVAC_THEME || 'ficha';
if (!THEMES.includes(THEME)) { console.error(`--theme debe ser uno de: ${THEMES.join(', ')} (recibido: ${THEME})`); process.exit(2); }
// El selector de aspecto (cinta y pie) se muestra por defecto en el demo y en pruebas, para que el cliente compare; en producción se publica UN aspecto salvo que se pida --theme-switch.
const THEME_SWITCH = process.argv.includes('--theme-switch') || (!process.argv.includes('--no-theme-switch') && (!ABS || STAGING));
// Aspectos que lleva ESTA compilación: con selector, todos; sin él, solo el elegido (así «Clásico» solo y «Ficha técnica» sola salen exactamente como antes, sin marcado ni hojas de otros aspectos).
const THEME_LIST = THEME_SWITCH ? THEMES : [THEME];
setCleanUrls(!!ABS);                                                                         // producción: URLs sin index.html; demo (doble clic): con index.html
setVersionedAssets(!!ABS);                                                                   // producción: CSS y JS con «?v=huella» (actualizar sin caché vieja); demo: sin versión
// Lee data/catalog/<f> como JSON; devuelve `d` si el archivo no existe o no es JSON válido.
const jl = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(CAT, f), 'utf8')); } catch { return d; } };

// ───────────────────────────────────────────────────────────── [LOAD]
const meta = jl('meta.json', {});
const rawCats = jl('categories.json', []);
const rawProducts = jl('products.json', []);
const pages = jl('pages.json', {});
// [NEWCONTENT] páginas nuevas (plan 2027): solo entran las versiones APROBADAS; los borradores solo con --drafts (vista previa interna) y nunca con --base (paquetes)
const DRAFTS = process.argv.includes('--drafts');
if (DRAFTS && ABS) { console.error('✗ --drafts es solo para vista previa interna: no se puede combinar con --base (un paquete nunca lleva borradores)'); process.exit(2); }
let NC_ENTRIES = [];
{
  const nc = loadNewContent({ dir: process.env.TORIVAC_CONTENT_NEW || path.join(ROOT, 'data', 'content-new'), langs: LANGS, existing: new Set(LANGS.flatMap((l) => Object.keys(pages[l] || {}))) });
  if (nc.problems.length) { console.error('✗ data/content-new:\n  - ' + nc.problems.join('\n  - ')); process.exit(2); }
  NC_ENTRIES = nc.entries;
  const n = applyNewContent(pages, nc.entries, { drafts: DRAFTS });
  if (nc.entries.length) console.log(`CONTENIDO NUEVO: ${n.published} versión(es) aprobada(s) publicada(s)${DRAFTS ? ` · ${n.drafts} BORRADOR(ES) en vista previa` : ''}${n.pending ? ` · ${n.pending} en borrador sin publicar` : ''}`);
}
const vtagList = jl('voltage-tags.json', []);
// [LIVE] compilación con servidor (TORIVAC_API o meta.api_base): pedidos y precios reales. Los precios DE DEMOSTRACIÓN nunca viajan en una compilación así
//   (si el servidor no responde, la web dice «Consultar»; jamás enseña un precio de demostración como si fuera real).
const API_URL = process.env.TORIVAC_API || jl('meta.json', {}).api_base || (PHP_API && ABS ? ABS.replace(/\/$/, '') : '');
const LIVE = !!API_URL;
// [GOOGLE] Con servidor (LIVE) los IDs de Analytics/Ads y las conversiones se leen del servidor en el navegador (se editan en el panel: Ajustes → Google) y esta compilación solo deja lista la maquinaria; site/google.config.json da los valores de arranque y los de Search Console; --google-demo = IDs ficticios solo para el paquete de pruebas. Sin IDs no sale nada visible. Ver docs/GOOGLE.md
const GOOGLE = loadGoogle({ file: path.join(ROOT, 'site', 'google.config.json'), base: ABS, staging: STAGING, demo: process.argv.includes('--google-demo'), runtime: LIVE });
if (GOOGLE.errors.length) { console.error('✗ site/google.config.json:\n  - ' + GOOGLE.errors.join('\n  - ')); process.exit(2); }
console.log(GOOGLE.runtime ? `GOOGLE: ajustes en el servidor (panel)${GOOGLE.ga4 || GOOGLE.ads ? ' · arranque: ' + [GOOGLE.ga4 && 'GA4 ' + GOOGLE.ga4, GOOGLE.ads && 'Ads ' + GOOGLE.ads].filter(Boolean).join(' · ') : ''}${GOOGLE.test ? ' (modo prueba: no se descarga nada de Google)' : ''}${GOOGLE.verify.meta || GOOGLE.verify.file ? ' · Search Console' : ''}` : GOOGLE.active ? `GOOGLE: ${[GOOGLE.ga4 && 'GA4 ' + GOOGLE.ga4, GOOGLE.ads && 'Ads ' + GOOGLE.ads].filter(Boolean).join(' · ')}${GOOGLE.test ? ' (modo prueba: no se descarga nada de Google)' : ''}${GOOGLE.verify.meta || GOOGLE.verify.file ? ' · Search Console' : ''}` : GOOGLE.verify.meta || GOOGLE.verify.file ? 'GOOGLE: solo verificación de Search Console (sin medición ni aviso de cookies)' : 'GOOGLE: sin IDs (no se carga nada de Google)');
let prices = jl('prices.json', { updated_at: null, source: 'none', currency: 'EUR', mode: 'demo', items: {} });
if (LIVE && prices.mode === 'demo') { prices = { updated_at: null, source: 'none', currency: prices.currency || 'EUR', mode: 'none', items: {} }; console.log('[LIVE] precios de demostración omitidos del paquete: los precios los da el servidor'); }
const thumbs = jl('thumbs.json', {});
const imageMap = jl('image-map.json', {});
const proposals = jl('proposals.json', []);

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

// ───────────────────────────────────────────────────────────── [CATS] limpieza del árbol (duplicados → fusionados) y rutas
// Normaliza un nombre de categoría para detectar duplicados: minúsculas, sin tildes ni signos y con las palabras en singular.
const normName = (s = '') => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean).map((w) => w.replace(/s$/, '')).join(' ');
const byId = new Map(rawCats.map((c) => [c.id, { ...c, children: [], direct: new Set() }]));
for (const p of rawProducts) for (const cid of p.category_ids) byId.get(cid)?.direct.add(p.id);
// Profundidad de una categoría en el árbol (0 = raíz), subiendo por `parent`.
const depthOf = (c) => { let d = 0, x = c; while (x && x.parent) { d++; x = byId.get(x.parent); } return d; };
const canonical = new Map();
// Id de la categoría que se conserva tras fusionar duplicados (el mismo `id` si no se fusionó).
const canon = (id) => { while (canonical.has(id)) id = canonical.get(id); return id; };
const groups = new Map();
for (const c of [...byId.values()].sort((a, b) => depthOf(a) - depthOf(b) || a.id - b.id)) {
  const key = `${canon(c.parent)}|${normName(c.name.es)}`;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(c);
  if (groups.get(key).length > 1) {
    const m = groups.get(key);
    const keep = m.slice().sort((a, b) => b.direct.size - a.direct.size || a.id - b.id)[0];
    for (const o of m) if (o !== keep) canonical.set(o.id, keep.id);
    for (const o of m) if (o === keep) canonical.delete(o.id);
  }
}
const aliasPaths = [];            // [{from:{lang:path}, to:canonicalId}]
for (const [id, to] of canonical) { const c = byId.get(id); aliasPaths.push({ from: c.path, to: canon(to), id }); }
const products = rawProducts.map((p) => ({ ...p, category_ids: [...new Set(p.category_ids.map(canon))], voltage_tags: p.voltage_tags || [], variants: p.variants || [], pdfs: p.pdfs || [] }));
// [SEO-OVERRIDES] decisiones de SEO documentadas (data/catalog/seo-overrides.json): home_title = <title> de la portada por idioma (la original solo dice «Torivac»)
const seoOv = jl('seo-overrides.json', {});
// [OVERRIDES] decisiones documentadas que cambian lo que muestra la web respecto a la original (data/catalog/content-overrides.json): hide_table oculta, en todos los idiomas, la tabla cuya primera celda empieza por first_cell
for (const o of jl('content-overrides.json', { overrides: [] }).overrides) {
  const p = products.find((x) => x.id === o.product_id); if (!p || o.action !== 'hide_table') continue;
  let hidden = 0;
  for (const lang of LANGS) {
    const bl = p[o.field]?.[lang]; if (!Array.isArray(bl)) continue;
    p[o.field][lang] = bl.filter((b) => { const hit = b.t === 'table' && [].concat(o.first_cell).some((f) => (b.rows?.[0]?.[0]?.x || '').startsWith(f)); if (hit) hidden++; return !hit; });
  }
  console.log(`[OVERRIDE] ${p.name.es}: tabla oculta en ${hidden} idioma(s) · ${o.why.slice(0, 70)}…`);
}
// [TERMINOLOGY] correcciones de terminología por idioma (data/catalog/terminology.curated.json): «variador de tensión» no es «inverter» ni «variable speed drive». Se aplican en memoria. Las URL solo cambian con las reglas `paths` de ese mismo archivo (bloque [URL-FIXES], más abajo), y siempre con 301.
{
  const rep = applyTerminology({ rules: jl('terminology.curated.json', { rules: [] }).rules, products, categories: [...byId.values()], pages });
  console.log(`[TERMINOLOGÍA] ${rep.applied.length} regla(s), ${rep.applied.reduce((n, a) => n + a.hits, 0)} sustitución(es)`);
  for (const m of rep.missing) console.warn(`[TERMINOLOGÍA] sin efecto: ${m.rule} · «${m.from}»`);
}
// [WORDING] correcciones de redacción en los cuatro idiomas (data/catalog/wording.curated.json): Torivac fabrica, así que la web no dice «distribuimos» ni «distribuidores». Mismo motor y mismo formato que la terminología; se aplican en memoria, después de ella.
{
  const rep = applyTerminology({ rules: jl('wording.curated.json', { rules: [] }).rules, products, categories: [...byId.values()], pages });
  console.log(`[REDACCIÓN] ${rep.applied.length} regla(s), ${rep.applied.reduce((n, a) => n + a.hits, 0)} sustitución(es)`);
  for (const m of rep.missing) console.warn(`[REDACCIÓN] sin efecto: ${m.rule} · «${m.from}»`);
}
// [SEMÁNTICA] errata, nombre de la ficha de estabilizadores y metadatos de categorías con poco texto (data/catalog/semantica.curated.json): mismo motor que la redacción, más `set` para escribir meta descripciones que faltaban. Se aplican en memoria, después de ella.
{
  const rep = applyTerminology({ rules: jl('semantica.curated.json', { rules: [] }).rules, products, categories: [...byId.values()], pages });
  console.log(`[SEMÁNTICA] ${rep.applied.length} regla(s), ${rep.applied.reduce((n, a) => n + a.hits, 0)} cambio(s)`);
  for (const m of rep.missing) console.warn(`[SEMÁNTICA] sin efecto: ${m.rule} · «${m.from}»`);
}
// [ESTRUCTURA-TEXTOS] nombres y textos que cambian al separar o mover categorías (data/catalog/estructura.curated.json › texts): mismo motor y formato que la terminología. La estructura en sí (movimientos y desasignados) se aplica más abajo, antes de construir el árbol.
const estructura = jl('estructura.curated.json', {});
{
  const rep = applyTerminology({ rules: estructura.texts || [], products, categories: [...byId.values()], pages });
  console.log(`[ESTRUCTURA] textos: ${rep.applied.length} regla(s), ${rep.applied.reduce((n, a) => n + a.hits, 0)} sustitución(es)`);
  for (const m of rep.missing) console.warn(`[ESTRUCTURA] sin efecto: ${m.rule} · «${m.from}»`);
}
// [LIMPIEZA] restos del maquetador de la web original («Columna izquierda», «Columna derecha»): no son contenido y salían tal cual en 3 fichas × 4 idiomas. Ver site/lib/outline.mjs
{
  const n = dropBuilderLabels({ products, categories: [...byId.values()], pages });
  console.log(`[LIMPIEZA] ${n} etiqueta(s) del maquetador quitada(s)`);
}
// [PROPOSALS-APPLIED] propuestas aprobadas con SU texto desde el panel (data/catalog/proposals.applied.json, que sale de scripts/apply_proposals.mjs): sustituyen un párrafo, traducen una ficha o cambian
//   el título de la portada. Se aplica sobre los datos en memoria (los JSON de data/catalog no se tocan) y todo lo escrito se escapa. Lo que no encaja se avisa aquí y en apply_proposals.mjs.
{
  const ap = jl('proposals.applied.json', { entries: [] }), entries = Array.isArray(ap.entries) ? ap.entries : [];
  if (entries.length) {
    const rep = applyApproved({ entries, pages, products, categories: [...byId.values()], seo: seoOv, langs: LANGS });
    for (const a of rep.applied) console.log(`[PROPUESTA] ${a.id} aplicada: ${a.where}`);
    for (const n of rep.notFound) console.warn(`[PROPUESTA] ${n.id} NO se aplicó: ${n.why}`);
    if (rep.manual.length) console.log(`[PROPUESTA] ${rep.manual.length} aprobada(s) esperan trabajo a mano (${rep.manual.map((m) => m.id).join(', ')})`);
  }
}
// [URL-FIXES] URL renombradas (data/catalog/terminology.curated.json › paths): se cambia la ruta en el idioma indicado, la antigua queda como redirección 301 y los enlaces internos pasan a la nueva.
//   Va DESPUÉS de las propuestas aprobadas (que localizan categorías por su ruta original) y ANTES de construir el árbol, de modo que menú, sitemap, hreflang y llms.txt ya usan la ruta nueva.
const pathRedirects = [];
{
  const rep = applyPathFixes({ rules: [...(jl('terminology.curated.json', { paths: [] }).paths || []), ...(estructura.paths || [])], products, categories: [...byId.values()], pages });
  pathRedirects.push(...rep.redirects);
  console.log(`[URL] ${rep.redirects.length} URL(s) renombrada(s) con 301 · ${rep.links} enlace(s) interno(s) actualizado(s)`);
  for (const m of rep.missing) console.warn(`[URL] sin efecto: ${m.rule} · «${m.from}»`);
}
// [ESTRUCTURA] mover categorías de padre y quitar fichas de categorías (data/catalog/estructura.curated.json › moves, unassign). Va DESPUÉS de las URL (que ya tienen su ruta nueva y su 301) y ANTES del árbol:
//   el menú, las rutas de navegación, los listados, el sitemap y los datos estructurados salen ya con la estructura nueva. Una referencia que no existe, un ciclo o una ficha sin categoría paran la compilación.
{
  const rep = applyStructure({ moves: estructura.moves || [], unassign: estructura.unassign || [], categories: [...byId.values()], products });
  console.log(`[ESTRUCTURA] ${rep.applied.length} cambio(s) de estructura`);
  for (const m of rep.missing) console.warn(`[ESTRUCTURA] sin efecto: ${m.rule} · ${m.from}`);
  if (rep.problems.length) { console.error('✗ data/catalog/estructura.curated.json:\n  - ' + rep.problems.join('\n  - ')); process.exit(2); }
  // fotos de las tarjetas de categoría (estructura.curated.json › images): los archivos tienen que estar ya en site/
  const im = applyCategoryImages({ rules: estructura.images || [], categories: [...byId.values()], exists: (f) => fs.existsSync(path.join(ROOT, 'site', f)) });
  console.log(`[ESTRUCTURA] ${im.applied.length} foto(s) de categoría cambiada(s)`);
  for (const m of im.missing) console.warn(`[ESTRUCTURA] sin efecto: ${m.rule} · ${m.from}`);
  if (im.problems.length) { console.error('✗ data/catalog/estructura.curated.json (images):\n  - ' + im.problems.join('\n  - ')); process.exit(2); }
}
const nodes = new Map();
for (const c of byId.values()) {
  if (canonical.has(c.id)) continue;
  nodes.set(c.id, { ...c, parent: canon(c.parent) || 0, children: [], pathFor: {}, trail: [] });
}
for (const c of nodes.values()) for (const l of LANGS) c.pathFor[l] = c.path[l] || (l === 'es' ? c.path.es : `/${l}${c.path.es}`);
for (const c of nodes.values()) { const par = nodes.get(c.parent); if (par && par !== c) par.children.push(c); }
// Ids de una categoría y de todas sus descendientes.
const subtreeIds = (c) => [c.id, ...c.children.flatMap(subtreeIds)];
// Ids de los productos asignados a una categoría o a cualquiera de sus subcategorías.
const prodIdsOf = (c) => { const ids = new Set(subtreeIds(c)); return products.filter((p) => p.category_ids.some((x) => ids.has(x))).map((p) => p.id); };
for (const c of nodes.values()) c.total = prodIdsOf(c).length;
const HIDE = new Set(['sin-categorizar']);
// Una categoría se muestra si tiene productos y su slug no está en la lista de ocultas (HIDE).
const visible = (c) => c.total > 0 && !HIDE.has(c.slug.es);
// Quita (recursivo) las categorías no visibles y ordena cada nivel por nombre en español.
const prune = (arr) => arr.filter(visible).sort((a, b) => (a.name.es || '').localeCompare(b.name.es || 'es')).map((c) => { c.children = prune(c.children); return c; });
const catTree = prune([...nodes.values()].filter((c) => !nodes.get(c.parent) || c.parent === 0));
const flatVisible = []; (function w(a, trail = []) { for (const c of a) { c.trail = [...trail, c]; flatVisible.push(c); w(c.children, c.trail); } })(catTree);
const catById = new Map(flatVisible.map((c) => [c.id, c]));
const aliases = new Map();       // ruta antigua → ruta canónica (se emiten como páginas de redirección)
for (const a of aliasPaths) { const to = catById.get(a.to); if (!to) continue; for (const l of LANGS) if (a.from[l] && a.from[l] !== to.pathFor[l]) aliases.set(a.from[l], to.pathFor[l]); }
for (const [from, to] of pathRedirects) aliases.set(from, to);   // URL renombradas ([URL-FIXES]): la antigua redirige a la nueva

// [PRODUCT-IMAGES] fotos de producto cambiadas a mano (data/catalog/product-images.curated.json, que escribe scripts/set_product_photo.py). Se aplican en memoria ANTES de filtrar las imágenes y de elegir la
//   foto de cada categoría, así ficha, listados, categorías, JSON-LD, sitemap de imágenes y PDF del presupuesto usan la nueva. Un problema (producto inexistente, archivo ausente) para la compilación: sería una foto rota en la web.
{
  const rep = applyProductImages({ rules: jl('product-images.curated.json', { products: [] }).products || [], products, exists: (f) => fs.existsSync(path.join(ROOT, 'site', f)) });
  Object.assign(thumbs, rep.thumbs);
  if (rep.applied.length) console.log(`[FOTOS] ${rep.applied.length} producto(s) con foto cambiada (${rep.applied.map((a) => `${a.id}:${a.mode}${a.v ? '+' + a.v + ' vídeo(s)' : ''}`).join(', ')})`);
  if (rep.problems.length) { console.error('✗ data/catalog/product-images.curated.json:\n  - ' + rep.problems.join('\n  - ') + '\n  Arréglalo con scripts/set_product_photo.py (--deshacer quita la regla de un producto).'); process.exit(2); }
}
// ───────────────────────────────────────────────────────────── [PRODUCTS] rutas por idioma, categoría principal
for (const p of products) {
  p.pathFor = {};
  for (const l of LANGS) p.pathFor[l] = p.path[l] || (l === 'es' ? `/product/${p.slug.es}/` : `/${l}/product/${p.slug.es}/`);
  const cats = p.category_ids.map((id) => catById.get(id)).filter(Boolean);
  p.mainCategory = cats.sort((a, b) => b.trail.length - a.trail.length || a.id - b.id)[0] || null;
  p.images = (p.images || []).filter((i) => i.file || i.src);
  // aún no hay variantes (se rellenan en la sesión 2 desde PDFs): cada producto sigue siendo pedible como línea genérica
}
const prodById = new Map(products.map((p) => [p.id, p]));
const vtags = new Map(vtagList.map((v, i) => [v.id, { ...v, sort: v.sort ?? i }]));

// ───────────────────────────────────────────────────────────── [SITE] estructura global por idioma
// Ruta de una URL de grupotorivac.com con barra final, salvo que termine en una extensión de archivo.
const pth = (u) => { const p = new URL(u, 'https://grupotorivac.com').pathname; return p.endsWith('/') || /\.\w{2,5}$/.test(p) ? p : p + '/'; };
const pdfDir = path.join(ROOT, 'data', 'raw', 'pdf');
const pdfLocal = new Map();
if (fs.existsSync(pdfDir)) for (const f of fs.readdirSync(pdfDir)) { const s = fs.statSync(path.join(pdfDir, f)).size; if (s <= 14 * 1048576) pdfLocal.set(f, f); }
const logoKey = Object.keys(imageMap).find((k) => /Torivac_negativo/i.test(k));
const fundES = Object.keys(imageMap).find((k) => /MANUAL-FEDER/i.test(k));
const fundOT = Object.keys(imageMap).find((k) => /Logotipos_FondosEuropeos/i.test(k));
const logo = imageMap[logoKey]?.file || 'assets/img/logo.png';
const NAVKEYS = ['home', 'company', 'products', 'projects', 'catalog', 'blog', 'contact'];
const site = { registry: [], meta, demo: meta.price_mode === 'demo' && !LIVE, staging: STAGING, theme: THEME, themeSwitch: THEME_SWITCH, themes: THEME_LIST, O: THEME_LIST.includes('original'), ONLY_O: THEME_LIST.length === 1 && THEME_LIST[0] === 'original', absBase: ABS, logo, catTree, vtags, pdfLocal, aliases, paths: new Set(), funding: {}, home: {}, products: {}, shop: {}, blog: {}, quote: {}, contact: {}, company: {}, projects: {}, navItems: {}, footer: {}, nav: {} };
const QSLUG = { es: '/presupuesto/', en: '/en/quote/', fr: '/fr/devis/', de: '/de/angebot/' };
const SHOPSLUG = { es: '/tienda/', en: '/en/shop/', fr: '/fr/boutique/', de: '/de/shop/' };          // la tienda (todos los productos): página nueva, no existe en la web original
meta.catalogHref = {};
// [DRAWINGS] dibujos técnicos con cotas de las fichas en PDF (data/catalog/drawings.json, generado por scripts/extract_drawings.py): id de producto → dibujos, en orden. Si falta un archivo, la compilación se detiene.
{
  const dw = jl('drawings.json', { items: [], by_product: {} }), byId = new Map(dw.items.map((d) => [d.id, d]));
  for (const d of dw.items) if (!fs.existsSync(path.join(ROOT, 'site', d.file))) { console.error(`✗ falta ${d.file} (dibujo técnico «${d.id}»): ejecuta python3 -I scripts/extract_drawings.py`); process.exit(2); }
  site.drawings = new Map(Object.entries(dw.by_product).map(([pid, ids]) => [Number(pid), ids.map((id) => byId.get(id)).filter(Boolean)]));
}
site.cookies = {};                                                                      // política de cookies propia por idioma (la de la web original era un shortcode de Complianz que no se puede copiar)
for (const l of LANGS) {
  const items = meta.nav[l];
  site.navItems[l] = items.map((n, i) => {
    const key = NAVKEYS[i];
    if (key === 'catalog') {
      const file = decodeURIComponent(n.href.split('/').pop());
      const local = pdfLocal.has(file);
      meta.catalogHref[l] = { file, local, url: n.href };
      return { key, label: n.label, pdfFile: local ? file : null, pdfUrl: n.href };
    }
    return { key, label: n.label, path: pth(n.href) };
  });
  site.shop[l] = SHOPSLUG[l];
  if (!site.ONLY_O) site.navItems[l].splice(site.navItems[l].findIndex((n) => n.key === 'products') + 1, 0, { key: 'shop', label: t('shop', l), path: SHOPSLUG[l] });          // «Original» (selector) lo oculta con la clase o-skip; compilado solo «Original», no existe
  for (const n of site.navItems[l]) if (n.key !== 'catalog') site[n.key][l] = n.path;
  site.quote[l] = QSLUG[l];
  { const im = imageMap[l === 'es' ? fundES : fundOT] || {}; site.funding[l] = { img: im.file || '', w: im.w || 520, h: im.h || 62 }; }
  const f = meta.footer[l];
  const lines = f.lines;
  site.footer[l] = {
    copyright: lines.find((x) => /^(©|\d{4}\s)/.test(x)) || '© Torivac',
    devBy: lines.find((x) => /Desarrollado|Developed|Développé|Entwickelt/.test(x)) || '',
    funding: f.funding_text || '',
    links: f.links.slice(0, 3).map((x) => ({ label: x.label, href: x.href })),
  };
  // la web original enlaza la política de cookies solo desde el banner de consentimiento; sin banner (la web nueva no usa cookies de seguimiento) va en el pie
  { const cp = Object.keys(pages[l] || {}).find((k) => /politica-de-cookies/.test(k)); if (cp) { site.cookies[l] = cp; site.footer[l].links.push({ label: (pages[l][cp].title || '').replace(/\s*-\s*Torivac$/, '') || cookieTitle(l), path: cp }); } }
}

site.google = GOOGLE;
site.prodById = prodById;
site.catById = catById;
site.homeMeta = Object.fromEntries(LANGS.map((l) => [l, ((pages[l] || {})[site.home[l]] || {}).meta_description || '']));   // descripción de la portada en cada idioma (texto de la web original): último recurso de <meta description>
site.homeEs = (pages.es || {})[site.home.es];                                    // portada en castellano: de ella se toma la foto que falta en las traducidas
for (const c of flatVisible) c.firstProduct = prodIdsOf(c)[0];
// [ORIGINAL] datos del aspecto «Original»: el orden de las categorías de la web actual (data/catalog/original-layout.json, de scripts/probe_original_layout.mjs), qué categorías hoja llevan a UN solo producto
//   (la web actual las redirige a él) y los textos del bloque de contacto de la portada, que la web actual repite al pie de cada ficha de producto.
site.orderShop = []; site.orderPanel = []; site.orderSub = new Map(); site.leafProduct = new Map(); site.contactBlocks = {}; site.heroOf = new Map(); site.oSections = new Map();
if (site.O) {
  const oLayout = jl('original-layout.json', { shop: [], panel: [], sub: {} });
  // El orden de «Original» es el de la web actual; una categoría movida o nueva se coloca con data/catalog/estructura.curated.json › layout (si no, existe pero no se ve).
  { const rep = applyLayout({ rules: estructura.layout || [], layout: oLayout });
    console.log(`[ESTRUCTURA] ${rep.applied.length} cambio(s) en el orden de «Original»`);
    for (const m of rep.missing) console.warn(`[ESTRUCTURA] sin efecto: ${m.rule} · ${m.from}`);
    if (rep.problems.length) { console.error('✗ data/catalog/estructura.curated.json (layout):\n  - ' + rep.problems.join('\n  - ')); process.exit(2); } }
  // Categorías visibles (ya fusionadas) de una lista de ids, en el mismo orden y sin repetir.
  const pickCats = (ids) => ids.map(canon).filter((id, i, a) => a.indexOf(id) === i).map((id) => catById.get(id)).filter(Boolean);
  site.orderShop = pickCats(oLayout.shop); site.orderPanel = pickCats(oLayout.panel);
  site.orderSub = new Map(Object.entries(oLayout.sub).map(([k, ids]) => [canon(+k), pickCats(ids)]));
  site.oSections = new Map(Object.entries(oLayout.sections || {}).filter(([k]) => !k.startsWith('_')));          // cómo maqueta la web actual cada sección de las páginas (por id de sección de Elementor)
  site.heroOf = new Map(Object.entries(oLayout.hero || {}).map(([k, v]) => [canon(+k), v]));          // foto grande de cada categoría que la web actual enseña junto al texto (scripts/probe_original_heroes.mjs)
  { const rep = applyHeroes({ rules: estructura.heroes || [], heroOf: site.heroOf, categories: flatVisible, exists: (f) => fs.existsSync(path.join(ROOT, 'site', f)) });          // estructura.curated.json › heroes: la foto grande de la página de una categoría
    console.log(`[ESTRUCTURA] ${rep.applied.length} foto(s) grande(s) de categoría cambiada(s)`);
    for (const m of rep.missing) console.warn(`[ESTRUCTURA] sin efecto: ${m.rule} · ${m.from}`);
    if (rep.problems.length) { console.error('✗ data/catalog/estructura.curated.json (heroes):\n  - ' + rep.problems.join('\n  - ')); process.exit(2); } }
  for (const c of flatVisible) if (!c.children.length && prodIdsOf(c).length === 1) site.leafProduct.set(c.id, prodById.get(prodIdsOf(c)[0]));
  for (const l of LANGS) {
    const sec = ((pages[l] || {})[site.home[l]]?.sections || [])[6], hs = (sec?.blocks || []).filter((b) => b.t === 'h'), ps = (sec?.blocks || []).filter((b) => b.t === 'p' && !/reCAPTCHA|^\./.test(b.h));
    site.contactBlocks[l] = { kicker: hs.find((h) => h.l >= 4)?.x || '', title: hs.find((h) => h.l <= 3)?.x || '', titleH: hs.find((h) => h.l <= 3)?.h || '', text: ps[0]?.h || '' };
  }
}
// rutas lógicas existentes (para reescribir enlaces internos)
for (const l of LANGS) for (const p of Object.keys(pages[l] || {})) site.paths.add(p);
for (const p of products) for (const l of LANGS) site.paths.add(p.pathFor[l]);
for (const c of flatVisible) for (const l of LANGS) site.paths.add(c.pathFor[l]);
for (const l of LANGS) { site.paths.add(site.quote[l]); site.paths.add(site.products[l]); site.paths.add(site.shop[l]); }
for (const [from] of aliases) site.paths.add(from);
// equivalentes por idioma de cada página: un enlace de una página traducida que apunta a la versión en otro idioma se lleva a la versión de SU idioma (mapLink)
site.equiv = new Map();
/** Registra un grupo de páginas equivalentes ({ es, en, fr, de } → ruta): cada ruta del grupo apunta al grupo entero. */
const groupEquiv = (m) => { for (const a of Object.values(m)) if (a) site.equiv.set(a, m); };
for (const l of LANGS) for (const [pp, v] of Object.entries(pages[l] || {})) groupEquiv({ ...(v.alternates || {}), [l]: pp });
for (const p of products) groupEquiv(p.pathFor);
for (const c of flatVisible) groupEquiv(c.pathFor);
groupEquiv(site.quote); groupEquiv(site.products); groupEquiv(site.shop);
// el carrito / tienda de WooCommerce se sustituyen por el presupuesto y el listado
for (const l of LANGS) for (const old of ['/carrito/', '/en/carrito/', '/fr/carrito/', '/de/carrito/', '/tienda/', '/en/tienda/', '/shop/', '/en/shop/']) if (!site.paths.has(old)) aliases.set(old, old.includes('carrito') ? QSLUG[old.startsWith('/en') ? 'en' : old.startsWith('/fr') ? 'fr' : old.startsWith('/de') ? 'de' : 'es'] : site.shop[old.startsWith('/en') ? 'en' : 'es']);

// ───────────────────────────────────────────────────────────── [EMIT]
let count = 0;
// Escribe en dist el HTML de la ruta lógica `p` (como p/index.html si termina en barra) y suma una página al contador.
const emit = (p, html) => { writeFile(DIST, p.replace(/^\//, '') + (p.endsWith('/') ? 'index.html' : ''), html); count++; };
// Contexto de render (Ctx) de la página `p` en el idioma `lang`; `section` marca el ítem activo del menú.
const mkctx = (lang, p, section) => { const c = new Ctx({ lang, path: p, site }); c.section = section; return c; };
const LEGAL_MIN = 700;
// [SEO] migas de pan y nodos JSON-LD (solo se emiten con --base; ver site/lib/seo.mjs)

// título ≤ 65: «Nombre · Torivac» si cabe; si no, solo el nombre (recortado). Las categorías homónimas llevan el nombre del padre.
const fitTitle = (name) => { const full = `${name} · Torivac`; return full.length <= 65 ? full : (name.length <= 65 ? name : name.slice(0, 64).replace(/\s+\S*$/, '') + '…'); };
// Miga de pan «Inicio» del idioma `lang`: { name, path }.
const crumbHome = (lang) => ({ name: t('home', lang), path: site.home[lang] });
// Miga de pan «Productos» del idioma `lang`: { name, path }.
const crumbProducts = (lang) => ({ name: t('products', lang), path: site.products[lang] });
// Texto alt de una imagen en el idioma `lang` (español si falta; '' si no hay).
const pickAlt = (a, lang) => (a && (a[lang] || a.es)) || '';
// URL absoluta de una imagen (solo con --base); null si no hay base o la imagen no tiene archivo.
const absImg = (im) => (ABS && im && im.file ? ABS + '/' + im.file : null);

// [BLOG] lo que el servidor necesita para pintar las entradas que se crean desde el panel (ver site/lib/blog-shell.mjs): listado terminado, plantillas y entradas de la web original, por idioma
const blog = { index: {}, shell: {}, posts: {} };
for (const lang of LANGS) {
  const L = pages[lang] || {};
  // Traducciones de la página `pagePath` ({ idioma: ruta }), solo las que existen en el sitio generado.
  const alts = (pagePath) => { const a = L[pagePath]?.alternates || {}; return Object.fromEntries(Object.entries(a).filter(([, v]) => v && site.paths.has(v))); };

  // home
  const homePath = site.home[lang];
  if (L[homePath]) {
    const ctx = mkctx(lang, homePath, 'home');
    const h = TPL.homeBody(ctx, L[homePath]);
    emit(homePath, TPL.layout(ctx, { title: seoOv.home_title?.[lang] || L[homePath].title || 'Torivac', description: L[homePath].meta_description, template: 'home', hero: h.hero, body: h.body, alts: alts(homePath), scripts: ['assets/js/contact.js'], crumbs: [crumbHome(lang)], preloadImage: h.heroImg }));
  }

  // listado de productos (la página "Productos" de la web original aporta el texto de introducción)
  {
    const pp = site.products[lang];
    const ctx = mkctx(lang, pp, 'products');
    const intro = (L[pp]?.sections || []).flatMap((s) => s.blocks);
    const h1 = intro.find((b) => b.t === 'h');
    const title = h1?.x || t('products', lang);
    // «Original»: encima del titular va el rótulo «PRODUCTOS A MEDIDA» y el titular pasa a ser «Nuestros productos» (como la web actual)
    const hero = `<section class="page-hero bp"><div class="container">${site.O ? `<p class="${TPL.oc(site, 'o-kicker')}">${esc(t('o_shop_kicker', lang))}</p>` : ''}<h1>${TPL.lbl(site, esc(title), esc(t('o_shop_title', lang)))}</h1></div></section>`;
    const alt = Object.fromEntries(LANGS.map((l) => [l, site.products[l]]));
    emit(pp, TPL.layout(ctx, { title: L[pp]?.title || title, description: L[pp]?.meta_description, template: 'shop', bodyClass: 'tv-shop-root', hero, body: TPL.shopBody(ctx, { products: [], intro: [] }), alts: alt, crumbs: [crumbHome(lang), crumbProducts(lang)], ld: [itemListNode(ABS, pp, catTree.map((c) => ({ path: c.pathFor[lang], name: c.name[lang] || c.name.es })))] }));          // «Productos» = las categorías; los productos están en la tienda
  }

  // tienda: TODOS los productos en un listado (tarjetas con foto, tensión, precio y «añadir al presupuesto»), con filtros por categoría, tensión y texto, y orden
  {
    const sp = site.shop[lang];
    const ctx = mkctx(lang, sp, 'shop');
    const title = t('shop', lang);
    const hero = `<section class="page-hero bp"><div class="container">${site.O ? `<p class="${TPL.oc(site, 'o-kicker')}">${esc(t('o_shop_kicker', lang))}</p>` : ''}<h1>${esc(title)}</h1></div></section>`;
    const alt = Object.fromEntries(LANGS.map((l) => [l, site.shop[l]]));
    emit(sp, TPL.layout(ctx, { title: `${t('shop_seo_title', lang)} · Torivac`, description: t('shop_meta', lang), template: 'shop', bodyClass: 'tv-shop-store', hero, body: TPL.storeBody(ctx, { products }), alts: alt, scripts: ['assets/js/shop.js'], crumbs: [crumbHome(lang), crumbProducts(lang), { name: title, path: sp }], ld: [itemListNode(ABS, sp, products.map((x) => ({ path: x.pathFor[lang], name: x.name[lang] || x.name.es })))] }));
  }

  // categorías (nombres repetidos en el mismo idioma → se desambiguan en el <title> con el nombre del padre)
  const dupNames = new Map(); for (const c of flatVisible) { const k = `${lang}|${c.name[lang] || c.name.es}`; dupNames.set(k, (dupNames.get(k) || 0) + 1); }
  for (const c of flatVisible) {
    const cp = c.pathFor[lang];
    const leafP = site.leafProduct.get(c.id);
    if (site.ONLY_O && leafP) { aliases.set(cp, leafP.pathFor[lang]); continue; }          // solo «Original»: una categoría hoja con UN producto redirige a él, como la web actual (se emite como redirección 301)
    const ctx = mkctx(lang, cp, 'products');
    const ids = new Set(prodIdsOf(c));
    const name = c.name[lang] || c.name.es;
    const hero = `<section class="page-hero bp"><div class="container"><h1>${esc(name)}</h1></div></section>`;
    const alt = Object.fromEntries(LANGS.map((l) => [l, c.pathFor[l]]));
    emit(cp, TPL.layout(ctx, { title: fitTitle(dupNames.get(`${lang}|${name}`) > 1 && c.trail.length > 1 ? `${name} (${c.trail[c.trail.length - 2].name[lang] || c.trail[c.trail.length - 2].name.es})` : name), description: c.seo?.[lang]?.description || c.seo?.es?.description, template: 'shop', bodyClass: 'tv-shop-cat', oRedirect: leafP ? leafP.pathFor[lang] : '', hero, body: TPL.shopBody(ctx, { products: products.filter((p) => ids.has(p.id)), category: c, intro: (c.description[lang] || c.description.es || []) }), alts: alt, scripts: ['assets/js/shop.js', ...(c.id === 19 ? ['assets/js/lab.js'] : [])], crumbs: [crumbHome(lang), crumbProducts(lang), ...c.trail.map((x) => ({ name: x.name[lang] || x.name.es, path: x.pathFor[lang] }))], ld: [itemListNode(ABS, cp, products.filter((x) => ids.has(x.id)).map((x) => ({ path: x.pathFor[lang], name: x.name[lang] || x.name.es })))] }));
  }

  // fichas de producto
  for (const p of products) {
    const pp = p.pathFor[lang];
    const ctx = mkctx(lang, pp, 'products');
    const name = p.name[lang] || p.name.es;
    const rel = p.related.map((id) => prodById.get(id)).filter(Boolean);
    const alt = Object.fromEntries(LANGS.map((l) => [l, p.pathFor[l]]));
    const seo = p.seo[lang] || p.seo.es || {};
    emit(pp, TPL.layout(ctx, { title: (seo.title || fitTitle(name)).replace(/&amp;/g, '&'), description: seo.description, template: 'product', body: TPL.productBody(ctx, p, rel), alts: alt, scripts: ['assets/js/shop.js'], ogImage: p.images[0] && (ABS ? ABS + '/' + p.images[0].file : undefined), images: [...p.images.slice(0, 4).map((im) => ({ file: im.file, alt: pickAlt(im.alt, lang) })), ...TPL.drawingImages(site, p, name, lang)], crumbs: [crumbHome(lang), crumbProducts(lang), ...(p.mainCategory ? p.mainCategory.trail.map((x) => ({ name: x.name[lang] || x.name.es, path: x.pathFor[lang] })) : []), { name, path: pp }], ld: [productNode(ABS, { path: pp, name, description: plain(p.short?.[lang] || p.short?.es || []), images: p.images.slice(0, 4).map(absImg).filter(Boolean), category: p.mainCategory ? (p.mainCategory.name[lang] || p.mainCategory.name.es) : null }), ...(p.videos || []).map((v) => videoNode(ABS, { path: pp, name: pickAlt(v.alt, lang) || name, description: plain(p.short?.[lang] || p.short?.es || []), contentUrl: absImg(v), thumbnailUrl: absImg({ file: v.poster }), uploadDate: v.date || new Date().toISOString().slice(0, 10), duration: v.duration }))] }));
  }

  // blog
  const posts = Object.values(L).filter((x) => x.kind === 'post').sort((a, b) => String(b.date).localeCompare(String(a.date)));
  {
    const bp = site.blog[lang];
    const ctx = mkctx(lang, bp, 'blog');
    // El H1 del listado es el título propio del blog (antes salía el titular de la primera entrada, que repetía el H1 de esa entrada). Ver blog_h1 en site/lib/i18n.mjs
    const hero = `<section class="page-hero bp"><div class="container"><h1>${esc(t('blog_h1', lang))}</h1></div></section>`;
    const indexHtml = TPL.layout(ctx, { title: L[bp]?.title || 'Blog', description: L[bp]?.meta_description, template: 'blog', hero, body: TPL.blogIndexBody(ctx, posts), alts: alts(bp), crumbs: [crumbHome(lang), { name: t('blog_crumb', lang), path: bp }] });
    emit(bp, indexHtml);
    blog.index[lang] = indexHtml;
    blog.posts[lang] = posts;
  }
  const bp0 = site.blog[lang];
  for (const post of posts) {
    const ctx = mkctx(lang, post.path, 'blog');
    const b = TPL.postBody(ctx, post);
    emit(post.path, TPL.layout(ctx, { title: post.title, description: post.meta_description || post.excerpt, template: 'post', hero: b.hero, body: b.body, alts: alts(post.path), ogImage: post.featured && ABS ? ABS + '/' + post.featured.file : undefined, crumbs: [crumbHome(lang), { name: 'Blog', path: bp0 }, { name: post.title, path: post.path }], ld: [postNode(ABS, lang, { path: post.path, title: post.title, description: post.meta_description || post.excerpt, date: post.date, image: post.featured && ABS ? ABS + '/' + post.featured.file : undefined })] }));
  }

  if (PHP_API && ABS) blog.shell[lang] = blogShell({ lang, site, mkctx, posts });          // plantillas para las entradas que se crean desde el panel (se guardan al final, con las huellas de versión ya resueltas)

  // contacto
  {
    const cp = site.contact[lang];
    const ctx = mkctx(lang, cp, 'contact');
    const pg = L[cp];
    const bl = (pg?.sections || []).flatMap((s) => s.blocks);
    const head = bl.filter((b) => b.t === 'h' || b.t === 'p').filter((b) => !(b.t === 'p' && /reCAPTCHA/i.test(b.h)));
    const h1 = head.find((b) => b.t === 'h');
    const title = h1?.x || t('contact_us', lang);
    const hero = `<section class="page-hero bp"><div class="container"><h1>${esc(title)}</h1></div></section>`;
    const classic = `<section class="sec"><div class="container split" style="align-items:start"><div class="prose">${TPL.contactIntro(ctx, head.filter((b) => b !== h1))}</div>${TPL.contactForm(ctx, 'page')}</div></section>`;
    // «Original»: formulario en un recuadro y los datos al lado, como la web actual; con selector de aspecto, cada hoja muestra su bloque (el de siempre lleva `o-not`, que «Original» oculta)
    const original = site.O ? TPL.contactPageOriginal(ctx, head.filter((b) => b !== h1 && !(b.t === 'p' && /^\s*\./.test(b.h.replace(/<[^>]+>/g, '')))), bl.find((b) => b.t === 'img' && b.img?.w >= 400), pg?.sections?.[0]?.bg) : '';
    const body = !site.O ? classic : site.ONLY_O ? original : `<div class="o-not">${classic}</div>${original}`;
    emit(cp, TPL.layout(ctx, { title: pg?.title || title, description: pg?.meta_description, template: 'contact', hero, body, alts: alts(cp), scripts: ['assets/js/contact.js'], crumbs: [crumbHome(lang), { name: title, path: cp }] }));
  }

  // presupuesto
  {
    const qp = site.quote[lang];
    const ctx = mkctx(lang, qp, 'quote');
    const hero = `<section class="page-hero bp"><div class="container"><h1>${t('quote_yours', lang)}</h1></div></section>`;
    const alt = Object.fromEntries(LANGS.map((l) => [l, site.quote[l]]));
    emit(qp, TPL.layout(ctx, { title: `${t('quote', lang)} · Torivac`, description: '', template: 'quote', hero, body: TPL.quoteBody(ctx), alts: alt, scripts: ['assets/vendor/jspdf.umd.min.js', 'assets/vendor/jspdf.plugin.autotable.min.js', 'assets/vendor/xlsx.mini.min.js', 'assets/js/pdf.js', 'assets/js/plain-text.js', 'assets/js/forms.js', 'assets/js/captcha.js', 'assets/js/quote-page.js'], noindex: true }));
  }

  // páginas genéricas (empresa, proyectos, legales…)
  const special = new Set([homePath, site.products[lang], site.blog[lang], site.contact[lang]]);
  for (const [pp, pg] of Object.entries(L)) {
    if (pg.kind !== 'page' || special.has(pp)) continue;
    const words = pg.sections.reduce((n, s) => n + s.blocks.length, 0);
    if (words < 2) continue;                       // p. ej. política de cookies: es un shortcode dinámico de Complianz
    const ctx = mkctx(lang, pp, 'page');
    const g = TPL.genericPage(ctx, pg);
    emit(pp, TPL.layout(ctx, { title: pg.title || g.title, description: pg.meta_description, template: 'page', hero: g.hero, body: g.body, alts: alts(pp), crumbs: [crumbHome(lang), { name: pg.title || g.title, path: pp }] }));
  }
}
// política de cookies propia (misma dirección que la de la web original en cada idioma)
for (const lang of LANGS) {
  const cp = site.cookies[lang]; if (!cp) continue;
  const ctx = mkctx(lang, cp, 'page');
  const title = (pages[lang][cp].title || '').replace(/\s*-\s*Torivac$/, '') || cookieTitle(lang);
  const g = TPL.cookiePage(ctx, title);
  emit(cp, TPL.layout(ctx, { title: `${title} · Torivac`, description: g.description, template: 'page', hero: g.hero, body: g.body, alts: Object.fromEntries(LANGS.filter((l) => site.cookies[l]).map((l) => [l, site.cookies[l]])), crumbs: [crumbHome(lang), { name: title, path: cp }] }));
}
// Cadenas de redirección: si el destino de una redirección es a su vez otra redirección (p. ej. una categoría renombrada cuyo único producto es su destino), la antigua va directa al final: un solo salto.
for (const [from, to] of aliases) { let fin = to; for (let n = 0; aliases.has(fin) && aliases.get(fin) !== fin && n < 10; n++) fin = aliases.get(fin); if (fin !== from) aliases.set(from, fin); }
// redirecciones de rutas fusionadas / sustituidas
for (const [from, to] of aliases) {
  if (!from.endsWith('/')) continue;
  const depth = from.split('/').filter(Boolean).length;
  const up = '../'.repeat(depth);
  const target = up + to.replace(/^\//, '') + 'index.html';
  emit(from, `<!doctype html><meta charset="utf-8"><title>Redirect</title><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0;url=${attr(target)}"><link rel="canonical" href="${attr(ABS + to)}"><a href="${attr(target)}">→</a>`);
}
// archivo de verificación de Search Console (alternativa a la etiqueta meta cuando no hay acceso al DNS)
if (GOOGLE.verify.file) fs.writeFileSync(path.join(DIST, GOOGLE.verify.file), verifyFileBody(GOOGLE.verify.file));
// raíz de /en, /fr, /de ya emitida como home; portada del demo
console.log(`HTML emitidos: ${count}`);

// ───────────────────────────────────────────────────────────── [DATA] datos para el navegador (compatibles con file://)
const itemsJs = {};
for (const p of products) {
  const vs = p.variants.length ? p.variants : [{ ref: 'P' + p.id, specs: {}, default: true }];
  for (const v of vs) {
    const specLabel = v.label?.es ? v.label.es : Object.entries(v.specs || {}).slice(0, 4).map(([k, x]) => `${k} ${x.raw}`).join(' · ');
    const im = (v.image || p.images[0]) || {};
    itemsJs[v.ref] = { pid: p.id, n: Object.fromEntries(LANGS.map((l) => [l, p.name[l] || p.name.es])), v: specLabel, d: !!v.default, ...(v.code ? { c: 1 } : {}), p: p.pathFor, img: im.thumb || im.file || null, th: im.file ? (thumbs[im.file] ? im.file : null) : null };
  }
}
// [WORKER] referencias pedibles para validar pedidos en el servidor (workers/api): { ref: { n: nombre ES, pid } }
{
  const wk = path.join(ROOT, 'workers', 'api', 'src', 'generated');
  fs.mkdirSync(wk, { recursive: true });
  const slim = Object.fromEntries(Object.entries(itemsJs).map(([ref, i]) => [ref, { n: i.n.es, pid: i.pid }]));
  const skus = Object.fromEntries(products.filter((p) => p.sku).map((p) => [p.sku, p.id]));
  const rules = jl('ref-rules.json', { rules: [] }).rules.map(({ pattern, pid }) => ({ pattern, pid }));
  // el mismo catálogo para el API en PHP (hosting con cPanel)
  const php = path.join(ROOT, 'backend-php', 'api', 'generated');
  fs.mkdirSync(php, { recursive: true });
  fs.writeFileSync(path.join(php, 'catalog.json'), JSON.stringify({ items: slim, skus, rules }));
  fs.writeFileSync(path.join(wk, 'items.js'), `// GENERADO por site/build.mjs (no editar a mano). refs pedibles: { ref: { n: nombre ES, pid } } · skus: SKU de WooCommerce → id de producto · rules: códigos nuevos de una tarifa que encajan en un producto\nexport default ${JSON.stringify(slim)};\nexport const skus = ${JSON.stringify(skus)};\nexport const rules = ${JSON.stringify(rules)};\n`);
}
const i18n = Object.fromEntries(LANGS.map((l) => [l, Object.fromEntries(Object.keys(T).map((k) => [k, T[k][l] ?? T[k].es]))]));
const thumbsUsed = Object.fromEntries(Object.entries(thumbs).filter(([k]) => k !== '__logo' && Object.values(itemsJs).some((i) => i.th === k)));
const catalogJs = `/* [DATA] generado por site/build.mjs — no editar */\nwindow.TV=window.TV||{};\n(function(){var e=document.getElementById('tv-boot');if(e){try{var b=JSON.parse(e.textContent);window.TV_LANG=b.lang;window.TV_PATHS=b.paths}catch(x){}}})();\nTV.meta=${JSON.stringify({ currency: meta.currency || 'EUR', demo: site.demo, recipients: LIVE ? (meta.order_recipients?.to || []).slice(0, 1) : meta.order_recipients?.to || [], api: API_URL, clean: !!ABS, contact: meta.contact })};\nTV.i18n=${JSON.stringify(i18n)};\nTV.items=${JSON.stringify(itemsJs)};\nTV.sheet=${JSON.stringify({ skus: Object.fromEntries(products.filter((p) => p.sku).map((p) => [p.sku, p.id])), rules: jl('ref-rules.json', { rules: [] }).rules.map(({ pattern, pid }) => ({ pattern, pid })) })};\nTV.thumbs=${JSON.stringify(thumbsUsed)};\nTV.logo=${JSON.stringify(thumbs.__logo || null)};\n`;
writeFile(DIST, 'assets/data/catalog.js', catalogJs);
writeFile(DIST, 'assets/data/prices.js', `/* [DATA] precios — se regenera con scripts/build_prices.py (Sesión 6) */\nwindow.TV=window.TV||{};\nTV.prices=${JSON.stringify(prices)};\n`);

// [ADMIN] datos de cobertura para la vista Contenido + página /admin/
const adminProducts = products.map((p) => ({ id: p.id, name: p.name.es, cat: p.mainCategory ? p.mainCategory.name.es : '', st: { en: p.translation_status.en, fr: p.translation_status.fr, de: p.translation_status.de }, variants: p.variants.length, vtags: (p.voltage_tags || []).length, pdfs: p.pdfs.length, paths: p.pathFor }));
// Rutas de las páginas de cada categoría y de las portadas por idioma: la vista Propuestas las usa para enseñar la página real donde se probaría un cambio
const adminCats = Object.fromEntries([...nodes.values()].map((c) => [c.id, c.pathFor])), adminHomes = Object.fromEntries(LANGS.map((l) => [l, site.home[l]]));
const byRef = {}; for (const p of products) { const vs = p.variants.length ? p.variants : [{ ref: 'P' + p.id }]; for (const v of vs) byRef[v.ref] = { cat: p.mainCategory ? p.mainCategory.trail.map((c) => c.name.es).join(' ') : '' }; }
// Propuestas de cambio y cobertura del catálogo son datos INTERNOS de gestión (incluyen carencias legales detectadas en la web original): con servidor solo los ve un manager
//   (GET /api/admin/data, que lee estos archivos generados); sin servidor (demo con doble clic) van en la propia demo, que no es pública.
if (LIVE) {
  const data = { proposals, admin: { products: adminProducts, byRef, cats: adminCats, homes: adminHomes } };
  fs.writeFileSync(path.join(ROOT, 'backend-php', 'api', 'generated', 'admin-data.json'), JSON.stringify(data));
  fs.writeFileSync(path.join(ROOT, 'backend-php', 'api', 'generated', 'newcontent.json'), JSON.stringify({ pages: NC_ENTRIES.map((e) => ({ id: e.id, kind: e.kind, slug: e.slug, notes: e.notes, history: e.history, langs: e.langs })) }));      // «Contenido nuevo» del panel: lo que dicen los archivos (el servidor le suma lo hecho en el panel)
  fs.writeFileSync(path.join(ROOT, 'workers', 'api', 'src', 'generated', 'admin-data.js'), `// GENERADO por site/build.mjs (no editar a mano). Propuestas y cobertura del catálogo: solo para managers (GET /api/admin/data).\nexport default ${JSON.stringify(data)};\n`);
} else {
  writeFile(DIST, 'assets/data/proposals.js', `window.TV=window.TV||{};TV.proposals=${JSON.stringify(proposals)};\n`);
  writeFile(DIST, 'assets/data/admin-data.js', `window.TV=window.TV||{};TV.admin=${JSON.stringify({ products: adminProducts, byRef, cats: adminCats, homes: adminHomes })};\n`);
}
for (const f of ['prices.demo.xlsx', 'prices.demo.csv']) if (!LIVE && fs.existsSync(path.join(CAT, f))) { fs.mkdirSync(path.join(DIST, 'assets', 'data'), { recursive: true }); fs.copyFileSync(path.join(CAT, f), path.join(DIST, 'assets', 'data', f)); }
{
  const ctx = mkctx('es', '/admin/', 'admin');
  // Ruta relativa al recurso `s` desde /admin/ (assets del panel).
  const a = (s) => ctx.asset(s);
  writeFile(DIST, 'admin/index.html', `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Panel · Torivac${API_URL ? '' : ' (demo)'}</title><link rel="icon" href="${a('assets/img/favicon.png')}">${['fonts', 'tokens', 'base', 'layout', 'components', 'admin'].map((c) => `<link rel="stylesheet" href="${a(`assets/css/${c}.css`)}">`).join('')}</head><body class="admin tv-admin" data-path="/admin/"><input type="hidden" id="logo-src" value="${a(site.logo)}"><div id="admin-root"></div><div class="toast" id="toast" role="status"></div>${jsonScript('tv-boot', { lang: 'es', paths: {} })}<script src="${a('assets/data/catalog.js')}"></script><script src="${a('assets/data/prices.js')}"></script>${API_URL ? '' : `<script src="${a('assets/data/proposals.js')}"></script><script src="${a('assets/data/admin-data.js')}"></script>`}<script src="${a('assets/js/quote.js')}"></script><script src="${a('assets/vendor/jspdf.umd.min.js')}"></script><script src="${a('assets/vendor/jspdf.plugin.autotable.min.js')}"></script><script src="${a('assets/vendor/xlsx.mini.min.js')}"></script><script src="${a('assets/js/pdf.js')}"></script><script src="${a('assets/js/price-sheet.js')}"></script><script src="${a('assets/js/admin-report.js')}"></script>${API_URL ? `<script src="${a('assets/js/admin-proposals.js')}"></script><script src="${a('assets/js/admin-newcontent.js')}"></script><script src="${a('assets/js/blog-markdown.js')}"></script><script src="${a('assets/js/admin-blog.js')}"></script><script src="${a('assets/js/admin-quotes.js')}"></script><script src="${a('assets/js/admin-google.js')}"></script><script src="${a('assets/js/admin-customers.js')}"></script><script src="${a('assets/js/admin-prices.js')}"></script><script src="${a('assets/js/admin-security.js')}"></script>` : ''}<script src="${a(API_URL ? 'assets/js/admin-live.js' : 'assets/js/admin.js')}"></script></body></html>`);
  count++;
}

// [PRICE-SHEET] la lectura de hojas de precios es la MISMA que usa el Worker (shared/price-sheet.mjs): se publica como script clásico (TV.PriceSheet) para el panel
{
  const src = fs.readFileSync(path.join(ROOT, 'shared', 'price-sheet.mjs'), 'utf8').replace(/^export (const|function) /gm, '$1 ');
  writeFile(DIST, 'assets/js/price-sheet.js', `/* [PRICE-SHEET] GENERADO desde shared/price-sheet.mjs por site/build.mjs — no editar a mano */\n(function () {\n'use strict';\n${src}\nwindow.TV = window.TV || {}; TV.PriceSheet = { readSheet: readSheet, applySheetItems: applySheetItems, parseNumber: parseNumber, normHeader: normHeader, normRef: normRef, findHeader: findHeader, ALIASES: ALIASES, DEFAULT_DECIMALS: DEFAULT_DECIMALS };\n})();\n`);
}

// [PLAIN-TEXT] el aviso de «solo texto plano» del navegador es el MISMO validador que aplican el Worker y el servidor PHP (shared/plain-text.mjs): TV.PlainText
writeFile(DIST, 'assets/js/plain-text.js', plainTextScript(ROOT));
writeFile(DIST, 'assets/js/blog-markdown.js', blogMarkdownScript(ROOT));

// ───────────────────────────────────────────────────────────── [ASSETS] estáticos
const SRC = path.join(ROOT, 'site', 'assets');
// Copia recursivamente la carpeta `a` en `b`, creando los directorios que falten.
const copyDir = (a, b) => { fs.mkdirSync(b, { recursive: true }); for (const e of fs.readdirSync(a, { withFileTypes: true })) { const s = path.join(a, e.name), d = path.join(b, e.name); e.isDirectory() ? copyDir(s, d) : fs.copyFileSync(s, d); } };
copyDir(SRC, path.join(DIST, 'assets'));
if (!site.O) fs.rmSync(path.join(DIST, 'assets', 'img', 'original'), { recursive: true, force: true });          // fotos de categoría del aspecto «Original»: no van en una web que no lo lleva
if (LIVE) fs.rmSync(path.join(DIST, 'assets', 'js', 'admin.js'), { force: true });          // panel de demostración (con credenciales de ejemplo): no se publica donde hay servidor real
// ───────────────────────────────────────────────────────────── [CSS] hoja única site.css: fuentes + aspecto «Clásico» (capa classic) + aspecto «Ficha técnica» (capa ficha, que gana siempre)
//   Con --base: minificada y con las fuentes como archivos woff2 (cacheables, no bloquean el pintado).
//   Sin --base (demo con doble clic): legible y con las fuentes en base64, porque file:// no carga fuentes externas.
//   Si la web se publica solo en «Clásico» (sin selector) no se incluye el aspecto nuevo: la hoja es la de siempre, sin capas.
{
  // Texto del archivo site/assets/css/<n>.css.
  const css = (n) => fs.readFileSync(path.join(SRC, 'css', n + '.css'), 'utf8');
  const withFicha = THEME_LIST.includes('ficha'), withOriginal = THEME_LIST.includes('original');
  const fonts = ['fonts', ...(withFicha ? ['fonts-ficha'] : []), ...(withOriginal ? ['fonts-original'] : [])].map((n) => css(ABS ? n + '-files' : n)).join('\n');
  const classic = ['tokens', 'base', 'layout', 'components', 'art'].map(css).join('\n');
  const layers = ['classic', ...(withFicha ? ['ficha'] : []), ...(withOriginal ? ['original'] : [])];
  const body = layers.length > 1 ? `@layer ${layers.join(',')};\n@layer classic{\n${classic}\n}` + (withFicha ? `\n@layer ficha{\n${['ficha-tokens', 'ficha'].map(css).join('\n')}\n}` : '') + (withOriginal ? `\n@layer original{\n${['original-tokens', 'original'].map(css).join('\n')}\n}` : '') : classic;
  const all = `${fonts}\n${body}`;
  const out = ABS ? all.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').replace(/\s*([{};,>])\s*/g, '$1').replace(/;}/g, '}').trim() : all;
  fs.writeFileSync(path.join(DIST, 'assets', 'css', 'site.css'), out);
  for (const f of ['ficha.css', 'ficha-tokens.css', 'fonts-ficha.css', 'fonts-ficha-files.css', 'original.css', 'original-tokens.css', 'fonts-original.css', 'fonts-original-files.css']) fs.rmSync(path.join(DIST, 'assets', 'css', f), { force: true });     // solo viven dentro de site.css
  console.log(`CSS: site.css ${(out.length / 1024).toFixed(0)} KB · aspecto ${THEME}${layers.length > 1 ? '' : ' (solo Clásico)'}${THEME_SWITCH ? ' · con selector de aspecto' : ''}`);
}
fs.mkdirSync(path.join(DIST, 'assets', 'pdf'), { recursive: true });
for (const f of pdfLocal.keys()) fs.copyFileSync(path.join(pdfDir, f), path.join(DIST, 'assets', 'pdf', f));
// portada del demo: abre el español; selector con los 4 idiomas en demo.html
if (!ABS) fs.writeFileSync(path.join(DIST, 'README-DEMO.txt'), `Torivac · demo (no es la web oficial)\nAbre index.html (español). Idiomas: en/index.html, fr/index.html, de/index.html.\nPrecios y envío de pedido: SIMULADOS.\n${THEME_SWITCH ? 'Aspecto: «Ficha técnica» (nuevo) o «Clásico» (el de la web original) con el selector «Aspecto» de la cinta superior o del pie; el navegador recuerda la elección.\n' : ''}`);
// ───────────────────────────────────────────────────────────── [SEO-FILES] sitemap.xml (hreflang + imágenes), robots.txt, llms.txt, llms-full.txt (solo con --base)
if (ABS && !STAGING) {
  const reg = site.registry, regPaths = new Set(reg.map((r) => r.path));
  // Escapa &, <, > y comillas para el XML del sitemap (null/undefined → '').
  const xml = (x) => String(x ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  // Entrada <url> del sitemap de una página registrada: loc, enlaces hreflang (con x-default) e imágenes con alt.
  const url = (r) => {
    const alt = Object.entries({ ...r.alts, [r.lang]: r.path }).filter(([, pth]) => regPaths.has(pth));
    const links = alt.length > 1 ? alt.map(([l, pth]) => `<xhtml:link rel="alternate" hreflang="${l}" href="${xml(ABS + pth)}"/>`).join('') + (r.alts.es || r.lang === 'es' ? `<xhtml:link rel="alternate" hreflang="x-default" href="${xml(ABS + (r.lang === 'es' ? r.path : r.alts.es))}"/>` : '') : '';
    const imgs = r.images.filter((i) => i.file).map((i) => `<image:image><image:loc>${xml(ABS + '/' + i.file)}</image:loc>${i.alt ? `<image:caption>${xml(i.alt.slice(0, 250))}</image:caption>` : ''}</image:image>`).join('');
    return `<url><loc>${xml(ABS + r.path)}</loc>${links}${imgs}</url>`;
  };
  fs.writeFileSync(path.join(DIST, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">${reg.map(url).join('')}</urlset>`);
  // llms.txt: índice para modelos de lenguaje (qué es Torivac, páginas clave y fichas por idioma). llms-full.txt: lo mismo con el texto de cada ficha.
  const LNAME = { es: 'Español', en: 'English', fr: 'Français', de: 'Deutsch' };
  const c = meta.contact || {};
  const head = `# Torivac\n\n> ${meta.legal_name || 'Torivac S.L.'} — fabricante europeo de transformadores toroidales y convencionales, variadores y estabilizadores de tensión, resistencias y bancos de carga, reóstatos y potenciómetros bobinados, botones de mando, hembrillas, portaleds, bobinas encapsuladas y núcleos. ${(c.address || []).join(', ')}. Tel. ${c.phone}. ${c.email}.\n\nPrecios: la web no publica tarifas; los pedidos se hacen por referencia y cantidad y se reciben como presupuesto en PDF.\n`;
  // Sección Markdown de llms.txt: encabezado `## título` y una línea por fila.
  const sec = (title, rows) => `\n## ${title}\n${rows.join('\n')}\n`;
  let short = head, full = head;
  for (const lang of LANGS) {
    const pagesL = reg.filter((r) => r.lang === lang);
    const key = pagesL.filter((r) => ['home', 'contact', 'blog'].includes(r.template) || r.path === site.products[lang] || r.path === site.shop[lang]);
    short += sec(`${LNAME[lang]} · páginas`, key.map((r) => `- [${r.title}](${ABS}${r.path})${r.description ? ': ' + r.description : ''}`));
    const prods = products.map((x) => ({ x, path: x.pathFor[lang], name: x.name[lang] || x.name.es, desc: plain(x.short?.[lang] || x.short?.es || []) }));
    short += sec(`${LNAME[lang]} · productos`, prods.map((r) => `- [${r.name}](${ABS}${r.path})${r.desc ? ': ' + r.desc.slice(0, 160) : ''}`));
    const bposts = blog.posts[lang] || [], heads = llmsHeads(lang);
    if (bposts.length) {          // entradas del blog de la web original (las que se creen desde el panel las añade el servidor justo debajo de estos títulos)
      short += sec(heads.short.slice(3), bposts.map((p) => `- [${p.title}](${ABS}${p.path})${p.meta_description || p.excerpt ? ': ' + clip(p.meta_description || p.excerpt, 160) : ''}`));
      full += sec(heads.full.slice(3), bposts.map((p) => `### ${p.title}\n${ABS}${p.path}\n${String(p.date || '').slice(0, 10)}\n${plain(p.sections.flatMap((x) => x.blocks))}\n`));
    }
    full += sec(`${LNAME[lang]} · productos (texto completo)`, prods.map((r) => `### ${r.name}\n${ABS}${r.path}\n${r.desc}\n${r.x.voltage_tags?.length ? 'Tensiones: ' + r.x.voltage_tags.map((id) => { const v = vtags.get(id); const l = v && (typeof v.label === 'string' ? v.label : v.label[lang] || v.label.es); return l || id; }).join(', ') + '\n' : ''}`));
  }
  fs.writeFileSync(path.join(DIST, 'llms.txt'), short);
  fs.writeFileSync(path.join(DIST, 'llms-full.txt'), full);
  console.log(`SEO: sitemap ${reg.length} URLs · llms.txt ${(short.length / 1024).toFixed(0)} KB · llms-full.txt ${(full.length / 1024).toFixed(0)} KB`);
}

// ───────────────────────────────────────────────────────────── [HOSTING] .htaccess, robots.txt y 404 por idioma para cPanel (solo con --base)
if (ABS) {
  const bp = basePathOf(ABS), origin = new URL(ABS).origin;
  fs.writeFileSync(path.join(DIST, 'robots.txt'), robotsTxt({ base: ABS, staging: STAGING }));
  fs.writeFileSync(path.join(DIST, '.htaccess'), htaccess({ base: ABS, staging: STAGING, aliases, pdfRedirects: [...pdfLocal], apiOrigin: API_URL ? new URL(API_URL).origin : '', phpApi: PHP_API, scriptHashes: THEME_SWITCH ? [crypto.createHash('sha256').update(themeBootJs()).digest('base64')] : [], google: cspHosts(GOOGLE) }));
  for (const lang of LANGS) {
    // Texto de interfaz `k` en el idioma del bucle (español si falta la traducción; la propia clave si no existe).
    const t = (k) => T[k]?.[lang] ?? T[k]?.es ?? k;
    const ctx = mkctx(lang, '/', 'page');
    const homeAlts = Object.fromEntries(LANGS.map((l) => [l, site.home[l]]));
    const body = `<section class="sec"><div class="container"><h1>${esc(t('not_found_title'))}</h1><p>${esc(t('not_found_text'))}</p><p><a class="btn" href="${attr(ctx.href(site.home[lang]))}">${esc(t('home'))}</a> <a class="btn ghost" href="${attr(ctx.href(site.products[lang]))}">${esc(t('products'))}</a> <a class="btn ghost" href="${attr(ctx.href(site.contact[lang]))}">${esc(t('contact'))}</a></p></div></section>`;
    // el 404 se sirve en cualquier profundidad: sus rutas relativas pasan a absolutas desde la raíz del sitio
    const html = TPL.layout(ctx, { title: `${t('not_found_title')} · Torivac`, description: '', template: 'page', body, alts: homeAlts, scripts: [], noindex: true }).replace(/(href|src)="\.\//g, `$1="${bp}/`);
    writeFile(DIST, lang === 'es' ? '404.html' : `${lang}/404.html`, html);
    if (lang !== 'es') fs.writeFileSync(path.join(DIST, lang, '.htaccess'), langHtaccess(lang, bp));
  }
  void origin;
  console.log(`HOSTING: .htaccess (${aliases.size} redirecciones 301 + ${pdfLocal.size} PDF antiguos) · robots.txt${STAGING ? ' (pruebas: Disallow total)' : ''} · 404 en ${LANGS.length} idiomas`);
}
// ───────────────────────────────────────────────────────────── [VERSIONES] huella de cada CSS y JS en las URLs (actualizar sin que quede caché vieja)
//   Se resuelve al final, con los archivos ya definitivos: «?v=@@TVV:assets/js/app.js@@» → «?v=<10 primeros hex del SHA-256 de ese archivo>».
//   Un archivo referenciado que no existe aborta la compilación (enlace roto).
if (ABS) {
  const hashes = new Map();
  // Huella (10 hex) del contenido del archivo `p` de dist/ (con caché); aborta si el archivo no existe.
  const hashOf = (p) => {
    if (!hashes.has(p)) {
      const f = path.join(DIST, p);
      if (!fs.existsSync(f)) { console.error(`✗ HTML referencia ${p}, que no existe en dist/`); process.exit(1); }
      hashes.set(p, crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex').slice(0, 10));
    }
    return hashes.get(p);
  };
  let pagesN = 0;
  // Recorre dist/ y resuelve los marcadores de versión de cada .html.
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const f = path.join(dir, e.name);
      if (e.isDirectory()) { walk(f); continue; }
      if (!e.name.endsWith('.html')) continue;
      const html = fs.readFileSync(f, 'utf8');
      if (!html.includes('@@TVV:')) continue;
      fs.writeFileSync(f, html.replace(VERSION_MARK, (_, p) => hashOf(p)));
      pagesN++;
    }
  };
  walk(DIST);
  console.log(`VERSIONES: ${hashes.size} archivos CSS/JS con huella en ${pagesN} páginas`);
  if (PHP_API) {          // [BLOG-SHELL] plantillas del blog para el servidor: api/generated/blog-shell.<idioma>.json (la carpeta api/ no sirve estos archivos: solo los lee PHP)
    const gen = path.join(DIST, 'api', 'generated');
    fs.mkdirSync(gen, { recursive: true });
    for (const lang of LANGS) {
      const sh = blog.shell[lang];
      sh.post = sh.post.replace(VERSION_MARK, (_, p) => hashOf(p));
      sh.index = splitIndex(blog.index[lang].replace(VERSION_MARK, (_, p) => hashOf(p)));
      fs.writeFileSync(path.join(gen, `blog-shell.${lang}.json`), JSON.stringify(sh));
    }
    console.log(`BLOG: plantillas del servidor en api/generated/blog-shell.{${LANGS.join(',')}}.json (${LANGS.map((l) => blog.posts[l].length).join(' + ')} entradas estáticas)`);
  }
}
console.log('dist listo:', DIST);
