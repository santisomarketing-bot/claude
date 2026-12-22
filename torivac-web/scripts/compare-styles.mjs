// [COMPARE-STYLES] Compara, entre dos compilaciones (antes y después), el estilo calculado de cada encabezado de <main> en un navegador real, a 1280 y a 390 px.
// Sirve para demostrar que un cambio estructural global (etiquetas de encabezado, clases, CSS) **no cambió el aspecto**: lo que se ve igual da 0 diferencias.
//
//   node scripts/compare-styles.mjs <carpeta-antes> <carpeta-despues> <urls.txt> [--extra="selector1;selector2"]
//
//   · <carpeta-antes> y <carpeta-despues>: dos compilaciones (`node site/build.mjs --out=…`; la de «antes» sale de un `git worktree` del commit anterior).
//   · <urls.txt>: una ruta por línea (por ejemplo `/blog/`); las redirecciones y las que fallan se cuentan como omitidas.
//   · --extra: otros elementos que también deben verse igual (en Torivac: `.quote-drawer header h2, .quote-drawer header .qd-title;.torivac-cat-sidebar-title`).
// Cada encabezado de «antes» se empareja por su texto con uno de «después»; un texto que ya no está se lista aparte (es un cambio de contenido, no de estilo).
// Salida informativa (no falla): páginas, encabezados comparados y diferencias agrupadas con un ejemplo. Necesita Playwright (npm i --no-save playwright).
// Primera pasada de Torivac (18 dic 2026): 1.408 diferencias → tras ajustar el CSS, 8 (todas el texto del H1 del blog, que cambió a propósito).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { serve } from './lib/static-server.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2);
/** Selectores de --extra (separados por «;»): otros elementos que también deben verse igual. */
const extra = (args.find((a) => a.startsWith('--extra=')) || '').slice(8).split(';').map((s) => s.trim()).filter(Boolean);
const [BASE, NEW, LIST] = args.filter((a) => !a.startsWith('--'));
if (!BASE || !NEW || !LIST) { console.error('Uso: node scripts/compare-styles.mjs <antes> <despues> <urls.txt> [--extra="sel1;sel2"]'); process.exit(2); }
const urls = fs.readFileSync(LIST, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);
const A = await serve(BASE), B = await serve(NEW);
const browser = await chromium.launch();
const PROPS = ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'textTransform', 'color', 'marginTop', 'marginBottom', 'marginLeft', 'marginRight', 'paddingTop', 'paddingBottom', 'paddingLeft', 'borderBottomWidth', 'borderTopWidth', 'textAlign', 'fontStyle', 'display', 'textDecorationLine', 'hyphens', 'wordBreak', 'overflowWrap', 'maxWidth', 'width'];
/** Lee en la página los encabezados de <main> y los elementos de --extra con sus estilos calculados. */
const grab = (page) => page.evaluate(([PROPS, EXTRA]) => {
  /** Estilos calculados de un elemento (solo las propiedades de PROPS). */
  const st = (el) => { const c = getComputedStyle(el); const o = {}; for (const p of PROPS) o[p] = c[p]; return o; };
  const out = [];
  document.querySelectorAll('main h1,main h2,main h3,main h4,main h5,main h6').forEach((h) => out.push({ t: h.textContent.replace(/\s+/g, ' ').trim(), tag: h.tagName, s: st(h) }));
  EXTRA.forEach((sel, i) => { const el = document.querySelector(sel); if (el) out.push({ t: `«extra ${i + 1}»`, tag: el.tagName, s: st(el) }); });
  return out;
}, [PROPS, extra]);
let pages = 0, heads = 0, diffs = 0, skipped = 0; const resumen = new Map();
for (const vp of [{ width: 1280, height: 900 }, { width: 390, height: 800 }]) {
  const ctx = await browser.newContext({ viewport: vp }); const pa = await ctx.newPage(); const pb = await ctx.newPage();
  for (const u of urls) {
    let ha, hb;
    try { await pa.goto(A.base + u, { waitUntil: 'load' }); await pb.goto(B.base + u, { waitUntil: 'load' }); await pa.waitForTimeout(30); await pb.waitForTimeout(30); [ha, hb] = [await grab(pa), await grab(pb)]; } catch { skipped++; continue; }
    pages++;
    const used = new Set();
    for (const x of ha) {
      const j = hb.findIndex((y, i) => !used.has(i) && y.t === x.t); if (j < 0) { resumen.set(`${x.tag} «${x.t.slice(0, 40)}» no está en la versión nueva (${u})`, 1); continue; }
      used.add(j); heads++;
      const y = hb[j]; const bad = PROPS.filter((p) => x.s[p] !== y.s[p]);
      if (bad.length) { diffs++; const k = `${x.tag}→${y.tag} ${vp.width}px: ${bad.map((p) => `${p} ${x.s[p]} → ${y.s[p]}`).join(' | ')}`; if (!resumen.has(k)) resumen.set(k, []); resumen.get(k).push(u + ' «' + x.t.slice(0, 30) + '»'); }
    }
  }
  await ctx.close();
}
await browser.close(); A.server.close(); B.server.close();
console.log(`omitidas (redirecciones o con error) ${skipped} · páginas ${pages} · encabezados comparados ${heads} · con diferencias de estilo ${diffs}`);
for (const [k, v] of resumen) console.log(' ·', k.slice(0, 700), Array.isArray(v) ? `  [${v.length}] ej: ${v[0]}` : '');
