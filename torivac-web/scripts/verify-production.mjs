#!/usr/bin/env node
// [VERIFY-PRODUCTION] Comprobación de una web YA PUBLICADA, con la web real (no con la compilación local). Se pasa después de cada despliegue y sirve para cualquier dominio de este proyecto.
//   node scripts/verify-production.mjs --base=https://grupotorivac.com [--zip=entrega/paquete.zip] [--sample=60] [--no-browser]
//   --zip      el paquete que se subió: se comprueba que la versión de app.js publicada es la de ese paquete (por la huella ?v=, no por los bytes: el hosting puede minificar el JavaScript).
//   --sample   cuántas URL del sitemap se piden (por defecto TODAS; con 546 URL y 12 a la vez son unos 20 s).   --no-browser   sin las pruebas de idioma y de Google (no necesitan Playwright si se omiten).
// Qué comprueba, y por qué (cada punto salió de un fallo real el 1-2 dic 2026):
//   [HTTP]      la portada, /api/health, robots, sitemap y llms responden; el .php de configuración y los sondeos de WordPress están cerrados; http y www acaban en el dominio único.
//   [CABECERAS] HSTS y CSP presentes y ningún noindex heredado de las pruebas.
//   [SITEMAP]   sin URL repetidas y TODAS responden 200 (una redirección o un 404 en el sitemap es un error de SEO).
//   [IDIOMA]    Googlebot (que renderiza en inglés) se queda en cada URL en castellano; una persona con navegador en inglés salta a /en/ solo desde la portada y en una página interior solo ve el aviso.
//   [GOOGLE]    sin consentimiento (o rechazando) NO sale ninguna petición a Google; al aceptar cargan las etiquetas configuradas en el panel y no hay errores de CSP (p. ej. dominios sin comodín).
//   [REDIRECCIONES] (con --zip) las URL antiguas del `.htaccess` del paquete (las de texto literal y las de los PDF de /wp-content/uploads) responden 301 al destino que dice el `.htaccess`, y los PDF de destino existen (200).
//   [VERSIÓN]   (con --zip) la versión de app.js publicada es la del paquete subido.
// Sale con 0 si todo está bien y con 1 si algo falla. Las peticiones HTTP usan curl (respeta el proxy del entorno); el navegador es Playwright (ya en el proyecto).
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** Valor del argumento `--k=valor` de la línea de comandos (`d` si no se dio). */
const arg = (k, d = '') => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const BASE = arg('base').replace(/\/+$/, ''), ZIP = arg('zip'), SAMPLE = +arg('sample', '0'), NO_BROWSER = process.argv.includes('--no-browser');
if (!/^https:\/\/[^/]+$/.test(BASE)) { console.error('Uso: node scripts/verify-production.mjs --base=https://dominio [--zip=…] [--sample=N] [--no-browser]'); process.exit(2); }
const HOST = new URL(BASE).host;
let fallos = 0, avisos = 0;
/** Anota una comprobación: ✓, o ✗ con su mensaje (y suma un fallo). */
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fallos++; };
/** Anota algo que merece atención pero no es un fallo. */
const nota = (m) => { console.log('  ⚠ ' + m); avisos++; };

/** Una petición con curl → { code, redirect, type, body, headers }; `follow` sigue redirecciones; `head` pide solo cabeceras; `ua` fija el user-agent. */
function curl(url, { follow = false, head = false, ua = '' } = {}) {
  const a = ['-sS', '-m', '40', '-o', '-', '-D', '-', '-w', '\n@@%{http_code}|%{redirect_url}|%{content_type}', ...(follow ? ['-L'] : []), ...(head ? ['-I'] : []), ...(ua ? ['-A', ua] : []), url];
  const r = spawnSync('curl', a, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const out = r.stdout || '', i = out.lastIndexOf('\n@@'), [code, redirect, type] = (i >= 0 ? out.slice(i + 3) : '000||').split('|');
  const raw = i >= 0 ? out.slice(0, i) : out, cut = raw.lastIndexOf('\r\n\r\n'), headers = cut >= 0 ? raw.slice(0, cut) : raw, body = cut >= 0 ? raw.slice(cut + 4) : '';
  return { code: +code, redirect, type: type || '', body, headers };
}
/** Valor de una cabecera (en minúsculas) de la respuesta; '' si no está. */
const header = (r, name) => { const m = new RegExp(`^${name}:\\s*(.*)$`, 'im').exec(r.headers.split(/\r\n\r\n/).pop()); return m ? m[1].trim() : ''; };

// ───────────────────────────────────────── [HTTP]
console.log(`\n[HTTP] ${BASE}`);
const home = curl(BASE + '/');
ok(home.code === 200, `portada → ${home.code}`);
for (const [p, esp] of [['/api/health', [200]], ['/robots.txt', [200]], ['/sitemap.xml', [200]], ['/llms.txt', [200]]]) { const r = curl(BASE + p); ok(esp.includes(r.code), `${p} → ${r.code}`); }
for (const p of ['/api/config.php', '/wp-login.php', '/wp-admin/']) { const r = curl(BASE + p); ok([401, 403, 404, 410].includes(r.code), `${p} cerrado → ${r.code}`); }
ok(curl('http://' + HOST + '/').redirect === BASE + '/', 'http:// redirige a https:// del dominio único');
const www = curl('https://www.' + HOST.replace(/^www\./, '') + '/'); if (!HOST.startsWith('www.')) ok(www.redirect === BASE + '/' || www.code === 301, `www redirige al dominio único (${www.code} → ${www.redirect})`);

// ───────────────────────────────────────── [CABECERAS]
console.log('\n[CABECERAS]');
const hh = curl(BASE + '/', { head: true });
ok(/max-age=\d{6,}/.test(header(hh, 'strict-transport-security')), 'HSTS de larga duración');
ok(/default-src 'self'/.test(header(hh, 'content-security-policy')), 'CSP presente');
ok(!/noindex/i.test(header(hh, 'x-robots-tag')) && !/noindex/i.test(home.body.slice(0, 20000).match(/<meta[^>]+robots[^>]*>/i)?.[0] || ''), 'sin noindex (cabecera ni meta): es producción');
const canon = /<link rel="canonical" href="([^"]+)"/.exec(home.body)?.[1] || ''; ok(canon.replace(/\/$/, '') === BASE, `canonical de la portada = el dominio (${canon || 'falta'})`);

// ───────────────────────────────────────── [SITEMAP]
console.log('\n[SITEMAP]');
const sm = curl(BASE + '/sitemap.xml').body, urlsAll = [...sm.matchAll(/<url>\s*<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
ok(urlsAll.length > 0, `${urlsAll.length} URL en el sitemap`);
ok(new Set(urlsAll).size === urlsAll.length, `sin URL repetidas (${urlsAll.length - new Set(urlsAll).size} repetidas)`);
ok(urlsAll.every((u) => new URL(u).host === HOST), 'todas del dominio de producción');
const muestra = SAMPLE > 0 ? urlsAll.filter((_, i) => i % Math.ceil(urlsAll.length / SAMPLE) === 0) : urlsAll;
/** Pide `urls` de 12 en 12 con curl y devuelve [[url, código]]. */
async function pedir(urls) {
  const out = []; let i = 0;
  await Promise.all(Array.from({ length: 12 }, async () => { while (i < urls.length) { const u = urls[i++]; out.push([u, await new Promise((res) => { const c = spawnSync('curl', ['-sS', '-m', '40', '-o', '/dev/null', '-w', '%{http_code}', u], { encoding: 'utf8' }); res(c.stdout.trim()); })]); } }));
  return out;
}
const codes = await pedir(muestra), malos = codes.filter(([, c]) => c !== '200');
ok(!malos.length, `${muestra.length} URL del sitemap responden 200${malos.length ? ' — fallan: ' + malos.slice(0, 5).map(([u, c]) => `${c} ${u.replace(BASE, '')}`).join(' · ') : ''}`);

// ───────────────────────────────────────── [REDIRECCIONES]
/** Lee del paquete el texto del `.htaccess` ('' si no se puede). */
const htaccessDe = (zip) => spawnSync('python3', ['-I', '-c', 'import zipfile,sys; sys.stdout.write(zipfile.ZipFile(sys.argv[1]).read(".htaccess").decode())', zip], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).stdout || '';
/** Pide `urls` con curl, 12 a la vez y SIN seguir redirecciones, y devuelve Map(url → { code, redirect }). */
async function pedirSinSeguir(urls, head = false) {
  const res = new Map(); let i = 0;
  await Promise.all(Array.from({ length: 12 }, async () => { while (i < urls.length) { const u = urls[i++]; res.set(u, await new Promise((ok2) => { const c = spawn('curl', ['-sS', '-m', '40', '-o', '/dev/null', ...(head ? ['-I'] : []), '-w', '%{http_code}|%{redirect_url}', u]); let o = ''; c.stdout.on('data', (d) => { o += d; }); c.on('close', () => { const [code, redirect] = o.split('|'); ok2({ code: +code, redirect: redirect || '' }); }); })); } }));
  return res;
}
if (ZIP) {
  console.log('\n[REDIRECCIONES]');
  const ht = htaccessDe(ZIP), lines = ht.split('\n').map((l) => l.trim()).filter((l) => l.startsWith('RedirectMatch 301 '));
  const literales = [], pdfs = [];
  for (const l of lines) {
    const m = /^RedirectMatch 301 \^(\S+?)(\/\?)?\$ (\S+)$/.exec(l); if (!m) continue;
    const [, patron, , destino] = m, pdf = /^\/wp-content\/uploads\/\.\+\/(.+)\\\.pdf$/.exec(patron);
    if (pdf) pdfs.push([`/wp-content/uploads/2025/02/${pdf[1].replace(/\\(.)/g, '$1')}.pdf`, destino]);
    else if (!/[\\()[\]*+?|{}.]/.test(patron)) literales.push([patron, destino]);
  }
  ok(lines.length > 0, `${lines.length} redirecciones 301 en el .htaccess del paquete (${literales.length} de URL y ${pdfs.length} de PDF antiguos)`);
  const r1 = await pedirSinSeguir([...literales, ...pdfs].map(([o]) => BASE + o)), mal = [];
  for (const [o, d] of [...literales, ...pdfs]) { const r = r1.get(BASE + o); if (r.code !== 301 || r.redirect !== BASE + d) mal.push(`${o} → ${r.code} ${r.redirect.replace(BASE, '')} (esperado ${d})`); }
  ok(!mal.length, `${literales.length + pdfs.length} URL antiguas redirigen 301 al destino del .htaccess${mal.length ? ' — fallan: ' + mal.slice(0, 4).join(' · ') : ''}`);
  const r2 = await pedirSinSeguir(pdfs.map(([, d]) => BASE + d), true), sinPdf = pdfs.filter(([, d]) => r2.get(BASE + d).code !== 200).map(([, d]) => d);
  ok(!sinPdf.length, `${pdfs.length} PDF de destino en /assets/pdf/ responden 200${sinPdf.length ? ' — faltan: ' + sinPdf.slice(0, 4).join(' · ') : ''}`);
}

// ───────────────────────────────────────── [VERSIÓN]
if (ZIP) {
  console.log('\n[VERSIÓN]');
  const py = spawnSync('python3', ['-I', '-c', 'import zipfile,re,sys; t=zipfile.ZipFile(sys.argv[1]).read("index.html").decode(); m=re.search(r"assets/js/app\\.js\\?v=([0-9a-f]+)",t); print(m.group(1) if m else "")', ZIP], { encoding: 'utf8' });
  const want = py.stdout.trim(), got = /app\.js(?:\?v=|,qv=)([0-9a-f]+)/.exec(home.body)?.[1] || '';
  ok(!!want && want === got, `versión de app.js: paquete ${want || '?'} · publicada ${got || '?'}`);
}

if (NO_BROWSER) { console.log(`\n${fallos ? '✗ ' + fallos + ' fallo(s)' : '✓ todo en orden'} (sin pruebas de navegador)`); process.exit(fallos ? 1 : 0); }

// ───────────────────────────────────────── [IDIOMA] y [GOOGLE] (navegador real)
const { chromium } = createRequire(path.join(ROOT, 'package.json'))('playwright');
const GB = 'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
const browser = await chromium.launch();
/** Abre `url` con el idioma de navegador `locale` (y el user-agent de Googlebot si `bot`) y devuelve { path, lang, banner, reqs, errs, page, ctx } tras dejar actuar al JavaScript. */
async function visita(url, { locale = 'en-US', bot = false, accept = null } = {}) {
  const ctx = await browser.newContext({ locale, ...(bot ? { userAgent: GB } : {}), viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(([l]) => { Object.defineProperty(navigator, 'languages', { get: () => [l, l.slice(0, 2)] }); Object.defineProperty(navigator, 'language', { get: () => l }); }, [locale]);
  const page = await ctx.newPage(), reqs = [], errs = [];
  page.on('request', (r) => { if (/googletagmanager|google-analytics|analytics\.google|doubleclick|googleadservices|googlesyndication|google\.[a-z]+\/(pagead|ccm|rmkt)/.test(r.url())) reqs.push(r.url()); });
  page.on('console', (m) => { if (m.type() === 'error' && /Content Security Policy|Refused to/i.test(m.text())) errs.push(m.text().slice(0, 140)); });
  await page.goto(url, { waitUntil: 'networkidle', timeout: 45000 }); await page.waitForTimeout(1200);
  if (accept) { await page.locator(`#tv-cookies [data-cookie="${accept}"]`).click(); await page.waitForTimeout(4000); }
  const r = await page.evaluate(() => { const b = document.querySelector('#lang-banner'); return { path: location.pathname, lang: document.documentElement.lang, banner: !!b && !b.hidden && getComputedStyle(b).display !== 'none' }; });
  return { ...r, reqs, errs, page, ctx };
}
console.log('\n[IDIOMA] Googlebot (renderiza en inglés) no debe salir de las URL en castellano');
const interiores = urlsAll.map((u) => new URL(u).pathname).filter((p) => p !== '/' && !/^\/(en|fr|de)\//.test(p)).filter((_, i, a) => i % Math.max(1, Math.floor(a.length / 3)) === 0).slice(0, 3);
for (const p of ['/', ...interiores]) { const v = await visita(BASE + p, { bot: true }); ok(v.path === p && v.lang === 'es' && !v.banner, `Googlebot con navegador en inglés: ${p} se queda (${v.path}, html lang=${v.lang})`); await v.ctx.close(); }
const enHome = /<link rel="alternate" hreflang="en" href="[^"]*?(\/en\/)"/.exec(home.body)?.[1];
if (enHome) {
  let v = await visita(BASE + '/'); ok(v.path === enHome, `persona con navegador en inglés: la portada pasa a ${enHome} (${v.path})`); await v.ctx.close();
  if (interiores[0]) { v = await visita(BASE + interiores[0]); ok(v.path === interiores[0] && v.banner, `…pero una página interior se queda y ofrece el aviso (${v.path}, aviso: ${v.banner})`); await v.ctx.close(); }
} else nota('no hay versión /en/ en la portada: se omite la prueba de persona con navegador en inglés');

console.log('\n[GOOGLE] consentimiento y etiquetas');
const g = JSON.parse(curl(BASE + '/api/google').body || '{}').google || {};
if (!g.ga4 && !g.ads) nota('la web no tiene IDs de Google en el panel: no hay nada que comprobar');
else {
  let v = await visita(BASE + '/', { locale: 'es-ES' }); ok(v.reqs.length === 0, `sin decidir: ${v.reqs.length} peticiones a Google`); await v.ctx.close();
  v = await visita(BASE + '/', { locale: 'es-ES', accept: 'reject' }); ok(v.reqs.length === 0, `rechazando: ${v.reqs.length} peticiones a Google`); await v.ctx.close();
  v = await visita(BASE + '/', { locale: 'es-ES', accept: 'accept' });
  ok(v.reqs.some((u) => /gtag\/js\?id=/.test(u)), `aceptando: carga gtag.js (${v.reqs.length} peticiones; ${[g.ga4 && 'GA4 ' + g.ga4, g.ads && 'Ads ' + g.ads].filter(Boolean).join(' · ')})`);
  ok(v.errs.length === 0, 'aceptando: ningún error de CSP' + (v.errs.length ? ' — ' + v.errs[0] : '')); await v.ctx.close();
}
await browser.close();
console.log(`\n${fallos ? '✗ ' + fallos + ' fallo(s)' : '✓ todo en orden'}${avisos ? ` · ${avisos} aviso(s)` : ''}`);
process.exit(fallos ? 1 : 0);
