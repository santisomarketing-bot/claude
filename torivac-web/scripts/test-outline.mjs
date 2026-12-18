#!/usr/bin/env node
// [TEST-OUTLINE] Esquema de encabezados y metadatos de la web (site/lib/outline.mjs y data/catalog/semantica.curated.json). Comprueba tres cosas:
//   1. headingOrder: los niveles escritos se ordenan por profundidad (sin saltos) en la etiqueta real, conservan el nivel escrito en data-vl y no cambian lo que ya estaba bien.
//   2. Restos del maquetador: «Columna izquierda» / «Columna derecha» se quitan solo cuando son un párrafo suelto.
//   3. La web compilada para producción: un solo H1 por página, ningún salto de nivel, el listado del blog con su propio H1, las entradas sin el título repetido como H2, el cajón del presupuesto y
//      el menú flotante sin etiqueta de encabezado, la errata corregida, la ficha de estabilizadores con su segunda palabra clave y las meta descripciones de las categorías con poco texto.
//   node scripts/test-outline.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { headingOrder, isBuilderLabel, dropBuilderLabels } from '../site/lib/outline.mjs';
import { applyTerminology } from '../site/lib/terminology.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CAT = path.join(ROOT, 'data', 'catalog');
/** Lee un JSON de data/catalog. */
const load = (f) => JSON.parse(fs.readFileSync(path.join(CAT, f), 'utf8'));
let pass = 0, fail = 0;
/** Anota una comprobación: correcta, o fallo con su mensaje. */
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.error('  ✗ ' + msg); } };
/** Niveles de las etiquetas de encabezado de un HTML, en orden. */
const niveles = (html) => [...html.matchAll(/<h([1-6])\b/g)].map((m) => +m[1]);

// ── 1. headingOrder
{
  /** Atajo: pasa un HTML por `headingOrder`. */
  const o = (h) => headingOrder(h);
  ok(o('<h1>A</h1><h5>B</h5><h5>C</h5><h3>D</h3>') === '<h1>A</h1><h2 data-vl="5">B</h2><h2 data-vl="5">C</h2><h2 data-vl="3">D</h2>', 'H1, H5, H5, H3 → H1, H2, H2, H2 (con el nivel escrito en data-vl y las etiquetas de cierre a juego)');
  const bien = '<h1>A</h1><h2>B</h2><h3>C</h3><h3>D</h3><h2>E</h2><h4 hidden>no</h4>';
  ok(niveles(o('<h1>A</h1><h2>B</h2><h3>C</h3><h3>D</h3><h2>E</h2>')).join('') === '12332', 'un esquema que ya estaba bien no cambia');
  ok(o('<h1>A</h1><h2>B</h2><h3>C</h3>') === '<h1>A</h1><h2>B</h2><h3>C</h3>', 'un esquema correcto sale idéntico, carácter por carácter');
  ok(niveles(o('<h1>A</h1><h2>B</h2><h4>C</h4><h4>D</h4><h3>E</h3>')).join('') === '12333', 'H1, H2, H4, H4, H3 → 1, 2, 3, 3, 3 (el H3 vuelve a colgar del H2)');
  ok(niveles(o('<h2>A</h2><h4>B</h4>')).join('') === '23', 'sin H1 en el trozo no se sube el primer encabezado a H1');
  ok(o('<h1 id="x">A</h1><h4 id="h-pc" class="c">B</h4>') === '<h1 id="x">A</h1><h2 id="h-pc" class="c" data-vl="4">B</h2>', 'conserva id y clase');
  ok(o('<h1>A</h1><h3 aria-level="2">B</h3>') === '<h1>A</h1><h2 data-vl="3">B</h2>', 'quita el aria-level que ya no hace falta');
  const una = o('<h1>A</h1><h5>B</h5><h3>C</h3>');
  ok(o(una) === una, 'es idempotente: ordenar un HTML ya ordenado no lo cambia');
  ok(o('<p>sin encabezados</p>') === '<p>sin encabezados</p>', 'sin encabezados no toca nada');
  void bien;
}

// ── 2. restos del maquetador
{
  ok(isBuilderLabel({ t: 'p', h: 'Columna izquierda' }) && isBuilderLabel({ t: 'p', h: '<b>Columna derecha</b>' }) && isBuilderLabel({ t: 'p', h: ' columna  Derecha ' }), 'reconoce las dos etiquetas (con etiquetas HTML, espacios y mayúsculas)');
  ok(!isBuilderLabel({ t: 'p', h: 'La columna izquierda del transformador' }) && !isBuilderLabel({ t: 'h', x: 'Columna izquierda' }) && !isBuilderLabel(null), 'no toca un párrafo con más texto ni un encabezado');
  const products = [{ short: { es: [{ t: 'p', h: 'Columna izquierda' }, { t: 'p', h: 'Texto bueno' }] }, description: { es: [{ t: 'p', h: 'Columna derecha' }], en: [{ t: 'p', h: 'Columna izquierda' }, { t: 'p', h: 'Keep' }] } }];
  const pages = { es: { '/x/': { sections: [{ blocks: [{ t: 'p', h: 'Columna derecha' }, { t: 'p', h: 'Otro' }] }] } } };
  const n = dropBuilderLabels({ products, categories: [], pages });
  ok(n === 4, `quita las 4 etiquetas sueltas (quitó ${n})`);
  ok(products[0].short.es.length === 1 && products[0].short.es[0].h === 'Texto bueno' && products[0].description.es.length === 0 && products[0].description.en[0].h === 'Keep', 'deja el resto del contenido');
  ok(pages.es['/x/'].sections[0].blocks.length === 1 && pages.es['/x/'].sections[0].blocks[0].h === 'Otro', 'también en las secciones de las páginas');
}

// ── 3. reglas curadas (semantica.curated.json) con el catálogo real
const semantica = load('semantica.curated.json');
{
  const products = load('products.json'), categories = load('categories.json'), pages = load('pages.json');
  const rep = applyTerminology({ rules: semantica.rules, products, categories, pages });
  ok(rep.missing.length === 0, `todas las reglas encuentran su destino y su frase (sin efecto: ${rep.missing.map((m) => m.rule + ' «' + m.from + '»').join(', ') || 'ninguna'})`);
  const sets = semantica.rules.filter((r) => r.set);
  ok(sets.length >= 12, `hay reglas de metadatos de categorías (${sets.length})`);
  for (const r of sets) for (const [k, v] of Object.entries(r.set)) {
    ok(k.startsWith('seo.') && typeof v === 'string' && v.trim().length >= 60 && v.length <= 158, `${r.scope}:${r.id}/${r.lang} ${k}: entre 60 y 158 caracteres (${v.length})`);
    if (r.lang === 'de') ok(!/\b(para|los|las|del|nuestros|que)\b/i.test(v), `${r.scope}:${r.id}/${r.lang}: descripción alemana sin palabras en castellano`);
    if (r.lang === 'en') ok(!/\b(para|los|las|del|nuestros|que)\b/i.test(v), `${r.scope}:${r.id}/${r.lang}: descripción inglesa sin palabras en castellano`);
  }
  const c101 = categories.find((c) => c.id === 101);
  ok(c101.seo.es.description.startsWith('Fabricamos') && !/distribu/i.test(Object.values(c101.seo).map((s) => s.description).join(' ')), 'categoría 101: su descripción no dice «distribuimos»');
  const p895 = products.find((p) => p.id === 895);
  ok(p895.name.es === 'Estabilizadores y variadores de tensión' && p895.name.en === 'Voltage stabilizers and variators' && p895.name.fr === 'Stabilisateurs et variateurs de tension' && p895.name.de === 'Spannungsstabilisatoren und -variatoren', 'ficha 895: nombre con las dos palabras clave en los 4 idiomas');
  ok(p895.slug.es === 'estabilizadores-de-tension', 'ficha 895: la URL no cambia');
  ok(categories.find((c) => c.id === 60).name.es === 'Estabilizadores de tensión', 'la categoría 60 mantiene su nombre');
}

// ── 4. la web compilada para producción
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tv-outline-'));
  execFileSync('node', [path.join(ROOT, 'site/build.mjs'), '--base=https://grupotorivac.com', '--php-api', '--theme=original', `--out=${tmp}`], { cwd: ROOT, stdio: 'ignore' });
  /** Todas las páginas de la compilación (carpeta → HTML), sin las de redirección. */
  const paginas = [];
  /** Recorre la carpeta compilada y anota cada `index.html` en `paginas`. */
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) { if (!/^(admin|api|assets)$/.test(e.name) || d !== tmp) walk(f); } else if (e.name === 'index.html') paginas.push(f); } };
  walk(tmp);
  const html = new Map(); let sinMain = 0;
  for (const f of paginas) { const h = fs.readFileSync(f, 'utf8'); const m = /<main[\s\S]*<\/main>/.exec(h); if (!m) { sinMain++; continue; } { const rel = path.relative(tmp, path.dirname(f)).replace(/\\/g, '/'); html.set(rel ? `/${rel}/` : '/', { all: h, main: m[0] }); } }
  ok(html.size > 500, `se revisan más de 500 páginas con contenido (${html.size}; ${sinMain} de redirección)`);
  let sinH1 = 0, saltos = [], colum = 0, erratas = 0, repetido = [], cajon = 0;
  for (const [u, { all, main }] of html) {
    const lv = niveles(main);
    if (lv.filter((n) => n === 1).length !== 1) sinH1++;
    for (let i = 1; i < lv.length; i++) if (lv[i] > lv[i - 1] + 1) { saltos.push(`${u} H${lv[i - 1]}→H${lv[i]}`); break; }
    if (/Columna (izquierda|derecha)/.test(all)) colum++;
    if (all.includes('encontrareis')) erratas++;
    if (/<aside class="quote-drawer[\s\S]*?<header><h[1-6]/.test(all)) cajon++;
    const hs = [...main.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/g)].map((m) => [+m[1], m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()]);
    if (/class="post-meta"/.test(main) && hs.some(([n, t], i) => i > 0 && n === 2 && t === hs[0][1])) repetido.push(u);
  }
  ok(sinH1 === 0, `todas las páginas tienen un único H1 en <main> (${sinH1} no)`);
  ok(saltos.length === 0, `ninguna página salta de nivel de encabezado (${saltos.slice(0, 3).join('; ')}${saltos.length > 3 ? '…' : ''})`);
  ok(colum === 0, `ninguna página muestra «Columna izquierda/derecha» (${colum})`);
  ok(erratas === 0, `ninguna página lleva la errata «encontrareis» (${erratas})`);
  ok(cajon === 0, 'el cajón del presupuesto no lleva etiqueta de encabezado');
  const ficha = html.get('/product/estabilizadores-de-tension/')?.all || '';
  ok(ficha.includes('<p class="torivac-cat-sidebar-title">') && !/<h[1-6][^>]*torivac-cat-sidebar-title/.test(ficha), 'el menú flotante de las fichas lleva su título sin etiqueta de encabezado');
  ok(repetido.length === 0, `ninguna entrada repite su título como H2 (${repetido.slice(0, 3).join(', ')})`);

  // blog: su propio H1 en los cuatro idiomas y las tarjetas como H2
  const H1 = { es: 'Aplicaciones de transformadores y variadores de tensión', en: 'Applications of transformers and voltage variators', fr: 'Applications des transformateurs et variateurs de tension', de: 'Anwendungen von Transformatoren und Spannungsvariatoren' };
  for (const [lang, h1] of Object.entries(H1)) {
    const u = lang === 'es' ? '/blog/' : `/${lang}/blog/`; const p = html.get(u);
    ok(!!p && new RegExp(`<h1[^>]*>${h1}</h1>`).test(p.main), `${u}: el H1 es «${h1}»`);
    ok(!!p && (p.main.match(/<h2[^>]*>/g) || []).length >= 21 && !/<h3[^>]*>/.test(p.main), `${u}: las 21 tarjetas son H2 y no queda ningún H3`);
    ok(!!p && /"name":\s*"Blog"/.test(p.all) && !/"name":\s*"Normativas/.test(p.all), `${u}: la miga se llama Blog (y no lleva el titular de la primera entrada)`);
  }
  // entrada: el primer encabezado del texto ya no repite el H1 y las secciones cuelgan directamente de él
  const art = html.get('/eficiencia-de-los-transformadores-clave-en-europa/')?.main || '';
  ok(niveles(art).slice(0, 3).join('') === '122', 'artículo de ejemplo: H1 y luego secciones H2 (sin el H2 repetido)');
  // estabilizadores y categorías
  const nombres = { '/product/estabilizadores-de-tension/': 'Estabilizadores y variadores de tensión', '/en/product/estabilizadores-de-tension/': 'Voltage stabilizers and variators', '/fr/product/estabilizadores-de-tension/': 'Stabilisateurs et variateurs de tension', '/de/product/estabilizadores-de-tension/': 'Spannungsstabilisatoren und -variatoren' };
  for (const [u, n] of Object.entries(nombres)) { const p = html.get(u); ok(!!p && p.main.includes(`>${n}</h1>`) && p.all.includes(`<title>${n} - Torivac</title>`), `${u}: H1 y <title> «${n}»`); }
  const cat = html.get('/categoria-producto/estabilizadores-de-tension/');
  ok(!!cat && cat.main.includes('>Estabilizadores de tensión</h1>'), 'la categoría sigue llamándose «Estabilizadores de tensión» (distinta de la ficha)');
  /** Meta descripción de la página `u` de la compilación (vacía si no existe). */
  const meta = (u) => /<meta name="description" content="([^"]*)"/.exec(html.get(u)?.all || '')?.[1] || '';
  // cada regla de metadatos de categoría llega a su página: se busca la página por la ruta de la categoría y se compara la descripción palabra por palabra
  const cats = load('categories.json'); let hallazgos = 0;
  for (const r of semantica.rules.filter((x) => x.scope === 'category' && x.set)) {
    const ruta = cats.find((c) => c.id === r.id)?.path?.[r.lang]; const pg = ruta && html.get(ruta);
    if (!pg) continue;                                              // esa categoría no tiene página propia en ese idioma (se fusionó con otra)
    hallazgos++;
    ok(meta(ruta).replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&') === r.set['seo.description'], `${ruta}: la meta descripción es la de la regla`);
  }
  ok(hallazgos >= 10, `las reglas de metadatos llegan a páginas reales (${hallazgos})`);
  const sinTraducir = [...html.keys()].filter((u) => /^\/(en|fr|de)\/categoria-producto\//.test(u)).filter((u) => /^(Fabricamos|Optimizamos|Los variadores|En Torivac)/.test(meta(u)));
  ok(sinTraducir.length === 0, `ninguna categoría en en/fr/de lleva su meta descripción en castellano (${sinTraducir.slice(0, 3).join(', ')})`);
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(`\n${fail ? '✗' : '✓'} esquema de encabezados y metadatos: ${pass} comprobaciones correctas, ${fail} con fallo`);
process.exit(fail ? 1 : 0);
