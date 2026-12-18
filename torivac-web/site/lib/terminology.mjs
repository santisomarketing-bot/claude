// [TERMINOLOGY] Correcciones de terminología por idioma, aplicadas en memoria al compilar (los JSON de data/catalog no se tocan; se revierte borrando la regla).
// Nacen de una traducción automática que dejó «variador de tensión» como «inverter» o «variable speed drive» (un variador de tensión es un autotransformador variable,
// no un inversor ni un variador de velocidad). Cada regla dice DÓNDE se aplica (un producto, una categoría o una página, en un idioma) y QUÉ frases cambian; una frase que
// ya no aparece se avisa (`missing`) para que la regla no se pudra en silencio. Los textos (applyTerminology) y las URL (applyPathFixes, más abajo) son dos pasos distintos: las URL
// solo se cambian donde `terminology.curated.json › paths` lo dice, y siempre con 301 desde la URL anterior.
//
//   applyTerminology({ rules, products, categories, pages }) → { applied:[{rule, hits}], missing:[{rule, from}] }
//
// Regla: { scope:'product'|'category'|'page', id?, path?, lang, fields:[…], pairs:[[de, a], …], why }
//   fields (producto): name · short · description · seo.title · seo.description · (categoría): name · description · (página): '*' = toda la página
//   pairs: se sustituye TODA aparición literal (distingue mayúsculas) dentro de esos campos.
//   set (opcional, en lugar de `fields`/`pairs` o junto a ellos): { 'seo.description': 'texto', 'seo.title': 'texto' } escribe esos metadatos aunque no existieran (categorías sin descripción propia,
//   o con la del castellano sin traducir). Solo admite campos `seo.*`: el texto visible de la página se cambia con `pairs`, nunca con `set`.

/** Sustituye `de` por `a` en todas las cadenas de `v` (cadena, lista u objeto); devuelve [nuevoValor, número de sustituciones]. */
function replaceDeep(v, de, a) {
  if (typeof v === 'string') { const n = v.split(de).length - 1; return n ? [v.split(de).join(a), n] : [v, 0]; }
  if (Array.isArray(v)) { let hits = 0; const out = v.map((x) => { const [y, n] = replaceDeep(x, de, a); hits += n; return y; }); return [out, hits]; }
  if (v && typeof v === 'object') { let hits = 0; const out = {}; for (const k of Object.keys(v)) { const [y, n] = replaceDeep(v[k], de, a); hits += n; out[k] = y; } return [out, hits]; }
  return [v, 0];
}

/** Lee el campo `field` de `target` en el idioma `lang` → { get(), set(valor) } (null si no existe). */
function slot(scope, target, lang, field) {
  if (scope === 'page') return field === '*' ? { get: () => target, set: (v) => { for (const k of Object.keys(target)) delete target[k]; Object.assign(target, v); } } : null;
  if (field.startsWith('seo.')) { const k = field.slice(4); const s = target.seo?.[lang]; return s && k in s ? { get: () => s[k], set: (v) => { s[k] = v; } } : null; }
  const holder = target[field]; return holder && lang in holder && holder[lang] != null ? { get: () => holder[lang], set: (v) => { holder[lang] = v; } } : null;
}

/** Aplica las reglas sobre los datos en memoria y cuenta las sustituciones de cada una. */
export function applyTerminology({ rules = [], products = [], categories = [], pages = {} }) {
  const applied = [], missing = [];
  rules.forEach((rule, idx) => {
    const label = `${rule.scope}:${rule.id ?? rule.path}/${rule.lang}`;
    const target = rule.scope === 'product' ? products.find((p) => p.id === rule.id)
      : rule.scope === 'category' ? categories.find((c) => c.id === rule.id)
      : rule.scope === 'page' ? pages?.[rule.lang]?.[rule.path] : null;
    if (!target) { missing.push({ rule: label, from: '(destino no encontrado)' }); return; }
    const slots = (rule.fields || []).map((f) => slot(rule.scope, target, rule.lang, f)).filter(Boolean);
    let total = 0;
    for (const [field, value] of Object.entries(rule.set || {})) {
      if (rule.scope === 'page' || !field.startsWith('seo.') || typeof value !== 'string' || !value.trim()) { missing.push({ rule: label, from: `set ${field} (solo seo.* con texto)` }); continue; }
      target.seo = target.seo || {}; target.seo[rule.lang] = target.seo[rule.lang] || {};
      target.seo[rule.lang][field.slice(4)] = value; total++;
    }
    for (const [de, a] of rule.pairs || []) {
      let hits = 0;
      for (const s of slots) { const [nv, n] = replaceDeep(s.get(), de, a); if (n) { s.set(nv); hits += n; } }
      if (!hits) missing.push({ rule: label, from: de }); else total += hits;
    }
    applied.push({ rule: label, hits: total, why: rule.why || '' });
  });
  return { applied, missing };
}

//   applyPathFixes({ rules, products, categories, pages }) → { applied:[{rule, from, to}], missing:[{rule, from}], redirects:[[rutaAntigua, rutaNueva]], links }
//
// Regla de URL: { scope:'product'|'category', ids:[…], lang, pairs:[[tramoAntiguo, tramoNuevo], …], why }
//   El tramo se sustituye en `path`, `slug` y `url` del idioma. Varias reglas sobre el mismo destino se encadenan y dan UNA redirección (original → final).
//   Los enlaces internos de las páginas (`pages`) que apuntaban a la ruta antigua se reescriben a la nueva (los más largos primero, para no romper rutas hijas).

/** Cambia en memoria la URL de productos y categorías en un idioma; devuelve las redirecciones 301 (antigua → nueva) y cuántos enlaces internos se actualizaron. */
export function applyPathFixes({ rules = [], products = [], categories = [], pages = {} }) {
  const groups = new Map(), applied = [], missing = [], redirects = [];
  for (const rule of rules) for (const id of rule.ids || []) {
    const k = `${rule.scope}:${id}/${rule.lang}`;
    if (!groups.has(k)) groups.set(k, { scope: rule.scope, id, lang: rule.lang, pairs: [] });
    groups.get(k).pairs.push(...rule.pairs);
  }
  for (const [label, g] of groups) {
    const target = (g.scope === 'product' ? products : categories).find((x) => x.id === g.id);
    const orig = target?.path?.[g.lang];
    if (!orig) { missing.push({ rule: label, from: '(destino no encontrado)' }); continue; }
    let next = orig;
    for (const [de, a] of g.pairs) {
      if (!next.includes(de)) { missing.push({ rule: label, from: de }); continue; }
      next = next.split(de).join(a);
      for (const f of ['slug', 'url']) if (typeof target[f]?.[g.lang] === 'string') target[f][g.lang] = target[f][g.lang].split(de).join(a);
    }
    if (next !== orig) { target.path[g.lang] = next; redirects.push([orig, next]); applied.push({ rule: label, from: orig, to: next }); }
  }
  let links = 0;
  for (const [old, nuevo] of [...redirects].sort((x, y) => y[0].length - x[0].length)) {
    for (const lang of Object.keys(pages || {})) for (const key of Object.keys(pages[lang] || {})) {
      const [nv, n] = replaceDeep(pages[lang][key], old, nuevo);
      if (n) { pages[lang][key] = nv; links += n; }
    }
  }
  return { applied, missing, redirects, links };
}
