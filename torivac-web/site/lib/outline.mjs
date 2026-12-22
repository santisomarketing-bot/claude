// [OUTLINE] Esquema de encabezados y limpieza de restos del maquetador de la web original. Todo se aplica en memoria al compilar; los JSON de data/catalog no se tocan.
//
//   headingOrder(html)         → html con los niveles de encabezado sin saltos (H1→H2→H3…), en la ETIQUETA real y con el mismo aspecto
//   dropBuilderLabels(datos)   → quita los párrafos «Columna izquierda» / «Columna derecha» (etiquetas que dejó Elementor) de productos, categorías y páginas
//
// Por qué: el contenido original salta de nivel (H1→H4, o H1→H5 una vez que la ficha lo baja un nivel). Antes solo se corregía con `aria-level` (lectores de pantalla), pero Google y los modelos de
// IA leen la etiqueta. Ahora el nivel nuevo es la PROFUNDIDAD del encabezado en el árbol que dibujan los niveles escritos: H1, H5, H5, H3 → H1, H2, H2, H2.
// Para que el diseño no cambie, el encabezado cuyo nivel cambia lleva `data-vl="nivel escrito"` y las hojas de estilo le dan el aspecto que tenía (ver «data-vl» en original.css y components.css).

/** Etiquetas que el maquetador de la web original dejó como párrafo («Columna izquierda», «Columna derecha»): no son contenido. */
const BUILDER_LABEL = /^\s*columna\s+(izquierda|derecha)\s*$/i;

/** Renumera los encabezados de `html` por profundidad en el árbol de niveles (nunca salta de nivel). Idempotente: un HTML ya ordenado no cambia. */
export function headingOrder(html) {
  const tree = [1];                       // niveles escritos de los encabezados «abiertos»; arranca con un H1 virtual, así una página sin H1 en este trozo no sube su primer encabezado a H1
  let open = null;                        // encabezado cuya etiqueta de cierre falta por ver: { from, to }
  return String(html).replace(/<(\/?)h([1-6])((?:\s[^>]*)?)>/g, (m, close, lv, attrs = '') => {
    if (close) { const o = open; open = null; return o && o.to !== o.from ? `</h${o.to}>` : m; }
    const level = +lv;
    while (tree.length && tree[tree.length - 1] >= level) tree.pop();
    tree.push(level);
    const to = tree.length;
    open = { from: level, to };
    if (to === level) return m;
    const vl = /\sdata-vl=/.test(attrs) ? '' : ` data-vl="${level}"`;
    return `<h${to}${attrs.replace(/\saria-level="\d"/, '')}${vl}>`;
  });
}

/** ¿Este bloque es un párrafo con solo una etiqueta sobrante del maquetador? */
export function isBuilderLabel(b) {
  return !!b && b.t === 'p' && typeof b.h === 'string' && BUILDER_LABEL.test(b.h.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' '));
}

/** Quita, en `v` (cualquier estructura de datos), los bloques que son solo etiquetas del maquetador; devuelve [nuevoValor, cuántos]. */
function cleanDeep(v) {
  if (Array.isArray(v)) {
    let n = 0; const out = [];
    for (const x of v) { if (isBuilderLabel(x)) { n++; continue; } const [y, k] = cleanDeep(x); n += k; out.push(y); }
    return [out, n];
  }
  if (v && typeof v === 'object') {
    let n = 0; const out = {};
    for (const k of Object.keys(v)) { const [y, c] = cleanDeep(v[k]); n += c; out[k] = y; }
    return [out, n];
  }
  return [v, 0];
}

/** Limpia en memoria productos (cada uno), categorías (cada una) y páginas (por idioma y ruta) de las etiquetas del maquetador; devuelve cuántas quitó. */
export function dropBuilderLabels({ products = [], categories = [], pages = {} }) {
  let total = 0;
  /** Limpia `holder[key]` y suma al total los bloques quitados. */
  const fix = (holder, key) => { const [nv, n] = cleanDeep(holder[key]); if (n) { holder[key] = nv; total += n; } };
  for (const p of products) for (const k of ['short', 'description']) if (p[k]) fix(p, k);
  for (const c of categories) if (c.description) fix(c, 'description');
  for (const lang of Object.keys(pages || {})) for (const key of Object.keys(pages[lang] || {})) fix(pages[lang], key);
  return total;
}
