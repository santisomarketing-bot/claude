#!/usr/bin/env node
// [QA-GALLERY-VIDEO] El vídeo de la galería de la ficha (data/catalog/product-images.curated.json › videos, que escribe scripts/set_product_photo.py --video): la ficha lo ofrece como una miniatura más
// con su reproductor oculto y SIN descargar el archivo hasta que se elige; al elegirlo se ve el reproductor y se pone en marcha; al volver a una foto se para y se ve la foto; funciona en los tres
// aspectos y en los cuatro idiomas, sin desbordes en móvil y sin fallos de accesibilidad graves; en producción lleva su VideoObject (JSON-LD); y una ficha sin vídeo no cambia.
//   node scripts/qa-gallery-video.mjs        (con AXE_PATH=/ruta/axe.min.js si se quiere la comprobación de accesibilidad)
// Compila dos variantes en una carpeta temporal (no toca dist/): el demo (con los tres aspectos) y producción con «Original». No reproduce el vídeo de verdad (el Chromium de Playwright no trae
// H.264): comprueba lo que hace la página, no el códec; el MP4 se comprueba en scripts/test-set-product-photo.py.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { serve } from './lib/static-server.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'tv-gvideo-'));
const AXE = [process.env.AXE_PATH, path.join(ROOT, 'node_modules/axe-core/axe.min.js'), '/tmp/axe-install/node_modules/axe-core/axe.min.js'].filter(Boolean).find((p) => fs.existsSync(p));
const rules = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/catalog/product-images.curated.json'), 'utf8')).products.filter((r) => (r.videos || []).length);
let fails = 0;
/** Registra una comprobación: muestra el mensaje m como acierto o error según c y, si falla, suma un fallo. */
const ok = (c, m) => { if (!c) { fails++; console.error('  ✗ ' + m); } else console.log('  ✓ ' + m); };
/** Compila una variante del sitio en TMP/<name> con las opciones `args` y devuelve su carpeta. */
const build = (name, args) => { const dir = path.join(TMP, name); execFileSync('node', [path.join(ROOT, 'site/build.mjs'), ...args, `--out=${dir}`], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); return dir; };

if (!rules.length) { console.log('(ningún producto tiene vídeo en product-images.curated.json: no hay nada que probar)'); process.exit(0); }
const R = rules[0], V = R.videos[0];
const ids = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/catalog/products.json'), 'utf8'));
const prod = ids.find((p) => p.id === R.product_id);
const slug = prod.slug.es;
const LANGS = { es: `/product/${slug}/`, en: `/en/product/${slug}/`, fr: `/fr/product/${slug}/`, de: `/de/product/${slug}/` };
const plain = ids.find((p) => !(R.product_id === p.id) && (p.images || []).length > 1 && p.slug?.es);

const demo = build('demo', []), prodDir = build('prod', ['--base=https://demo.torivac.example', '--theme=original']);
ok(fs.existsSync(path.join(demo, V.file)) && fs.statSync(path.join(demo, V.file)).size === fs.statSync(path.join(ROOT, 'site', V.file)).size, `el MP4 llega a la carpeta compilada (${V.file})`);
ok(fs.existsSync(path.join(demo, V.poster)), 'el póster llega a la carpeta compilada');

const S = await serve(demo), P = await serve(prodDir);
const br = await chromium.launch();
try {
  for (const theme of ['original', 'ficha', 'clasico']) {
    console.log(`── aspecto ${theme}`);
    const ctx = await br.newContext({ viewport: { width: 1200, height: 900 } });
    await ctx.addInitScript(() => { window.__plays = 0; HTMLMediaElement.prototype.play = function () { window.__plays++; return Promise.resolve(); }; });
    const page = await ctx.newPage(); const reqs = [];
    page.on('request', (r) => reqs.push(r.url()));
    await page.goto(S.base + LANGS.es); await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme); await page.waitForTimeout(250);
    const v0 = await page.evaluate(() => { const v = document.querySelector('video[data-video]'); return v && { hidden: v.hidden, src: v.getAttribute('src'), preload: v.getAttribute('preload'), poster: v.getAttribute('poster'), label: v.getAttribute('aria-label'), controls: v.controls }; });
    ok(v0 && v0.hidden && !v0.src && v0.preload === 'none' && v0.controls, 'el reproductor existe, oculto, con controles, sin archivo cargado y con preload=none');
    ok(!reqs.some((u) => /\.mp4/.test(u)), 'cargar la ficha NO descarga el MP4');
    ok(v0 && (await page.request.get(S.base + '/' + new URL(v0.poster, S.base + LANGS.es).pathname.replace(/^\//, '')).then((r) => r.ok()).catch(() => false)), 'el póster del reproductor se sirve');
    const th = await page.evaluate(() => { const b = document.querySelector('[data-vthumb]'); return b && { label: b.getAttribute('aria-label'), cur: b.getAttribute('aria-current'), img: !!b.querySelector('img'), play: !!b.querySelector('.play'), w: b.getBoundingClientRect().width }; });
    ok(th && th.label && th.cur === 'false' && th.img && th.play && th.w > 40, `la miniatura de vídeo tiene título («${th && th.label}»), imagen e icono de play`);
    ok((await page.$$('[data-thumb]')).length === R.images.length, `siguen las ${R.images.length} miniaturas de foto`);

    await page.click('[data-vthumb]'); await page.waitForTimeout(150);
    const on = await page.evaluate(() => {
      const v = document.querySelector('video[data-video]'), m = document.querySelector('[data-main]'), z = document.querySelector('[data-zoom]'), box = document.querySelector('.gallery .main').getBoundingClientRect(), vb = v.getBoundingClientRect();
      return { vHidden: v.hidden, vShown: vb.width > 100 && vb.height > 60, inside: vb.left >= box.left - 1 && vb.right <= box.right + 1 && vb.top >= box.top - 1 && vb.bottom <= box.bottom + 1, mHidden: m.hidden || getComputedStyle(m).display === 'none', zHidden: !z || z.hidden || getComputedStyle(z).display === 'none',
        src: v.getAttribute('src'), cur: document.querySelector('[data-vthumb]').getAttribute('aria-current'), photoCur: [...document.querySelectorAll('[data-thumb]')].filter((b) => b.getAttribute('aria-current') === 'true').length, plays: window.__plays };
    });
    ok(!on.vHidden && on.vShown && on.inside, 'al elegir el vídeo se ve el reproductor, dentro del marco de la galería');
    ok(on.mHidden && on.zHidden, 'la foto grande (y la lupa) se ocultan');
    ok(/\.mp4$/.test(on.src || '') && on.plays === 1, 'el reproductor recibe el MP4 y se le da al play una vez');
    ok(on.cur === 'true' && on.photoCur === 0, 'solo la miniatura de vídeo queda marcada como actual');

    if (AXE && theme === 'original') {
      await page.addScriptTag({ path: AXE });
      const v = await page.evaluate(() => axe.run({ runOnly: ['wcag2a', 'wcag2aa'] }).then((r) => r.violations.filter((x) => ['serious', 'critical'].includes(x.impact)).map((x) => x.id + ' ×' + x.nodes.length)));
      ok(v.length === 0, 'axe: sin fallos graves con el vídeo a la vista' + (v.length ? ' (' + v.join(', ') + ')' : ''));
    }

    const firstPhoto = (await page.$$('[data-thumb]'))[1];
    await firstPhoto.click(); await page.waitForTimeout(150);
    const off = await page.evaluate(() => { const v = document.querySelector('video[data-video]'), m = document.querySelector('[data-main]'), b = document.querySelectorAll('[data-thumb]')[1]; return { vHidden: v.hidden, paused: v.paused, mShown: !m.hidden && getComputedStyle(m).display !== 'none' && m.getBoundingClientRect().width > 100, same: m.getAttribute('src') === b.getAttribute('data-thumb'), vCur: document.querySelector('[data-vthumb]').getAttribute('aria-current'), bCur: b.getAttribute('aria-current') }; });
    ok(off.vHidden && off.paused && off.mShown && off.same, 'al volver a una foto, el vídeo se oculta y se para, y se ve la foto elegida');
    ok(off.vCur === 'false' && off.bCur === 'true', 'la miniatura marcada vuelve a ser la de la foto');
    await ctx.close();
  }

  console.log('── idiomas, móvil y producción');
  for (const [l, u] of Object.entries(LANGS)) {
    const ctx = await br.newContext({ viewport: { width: 390, height: 800 } }); const page = await ctx.newPage();
    await page.goto(S.base + u); await page.waitForTimeout(200);
    const d = await page.evaluate(() => ({ title: document.querySelector('[data-vthumb]')?.getAttribute('aria-label'), over: document.documentElement.scrollWidth > window.innerWidth + 1 }));
    ok(d.title && d.title === (V.alt[l] || V.alt.es) && !d.over, `${l}: título del vídeo «${d.title}» y sin desborde horizontal a 390 px`);
    await ctx.close();
  }
  {
    const html = await (await fetch(P.base + LANGS.es)).text();
    const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
    const nodes = ld.flatMap((g) => g['@graph'] || [g]);
    const vo = nodes.find((n) => n['@type'] === 'VideoObject');
    ok(vo && vo.contentUrl === 'https://demo.torivac.example/' + V.file && vo.thumbnailUrl === 'https://demo.torivac.example/' + V.poster, 'producción: VideoObject con contentUrl y thumbnailUrl absolutos');
    ok(vo && vo.name && vo.description && /^\d{4}-\d{2}-\d{2}/.test(vo.uploadDate) && /^PT(\d+M)?(\d+S)?$/.test(vo.duration || ''), `producción: VideoObject con nombre, descripción, uploadDate y duración (${vo && vo.duration})`);
    ok(fs.existsSync(path.join(prodDir, V.file)), 'producción: el MP4 está en el paquete');
  }
  if (plain) {
    const ctx = await br.newContext(); const page = await ctx.newPage();
    await page.goto(S.base + `/product/${plain.slug.es}/`);
    ok((await page.$$('video, [data-vthumb]')).length === 0 && (await page.$$('[data-thumb]')).length > 1, `una ficha sin vídeo (${plain.slug.es}) no cambia: sin reproductor ni miniatura de vídeo`);
    await ctx.close();
  }
} finally { await br.close(); S.server.close(); P.server.close(); fs.rmSync(TMP, { recursive: true, force: true }); }

console.log(fails ? `\n✗ ${fails} fallo(s) en el vídeo de la galería` : '\n✓ Todo bien: el vídeo de la galería');
process.exit(fails ? 1 : 0);
