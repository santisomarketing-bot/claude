// [PRUEBAS-GOOGLE] Ajustes de Google del panel (src/google.js): validación de IDs y etiquetas (mismas reglas que el servidor PHP y que site/lib/google.mjs), lectura pública que solo enseña IDs y etiquetas
// completas de las conversiones activadas, y las rutas GET /api/google (público), GET y PUT /api/settings/google (solo managers). Sin red: KV en memoria.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkEnv, MASTER } from './helpers.js';
import { call, signIn } from './kit.js';
import { validate, publicView, loadSettings, blank, KEY } from '../src/google.js';

/** Cuerpo válido de ejemplo del PUT (se puede sobrescribir cualquier parte). */
const body = (over = {}) => ({ ga4: 'G-TEST123456', ads: 'AW-123456789', conversions: { quote: { label: 'AW-123456789/AbCdEfGhIj12', on: true }, contact: { label: 'AbCdEfGhIj34', on: true } }, ...over });
/** La vista pública que ve un visitante. */
const pub = async (env) => (await (await call(env, '/api/google')).json()).google;

test('Google · sin nada guardado todo está vacío, también para el visitante sin sesión', async () => {
  const env = mkEnv(), s = await loadSettings(env);
  assert.deepEqual(s, blank());
  assert.deepEqual(await pub(env), { ga4: '', ads: '', conv: { quote: '', contact: '' }, li: { partner: '', conv: { quote: '', contact: '' } } });
});

test('Google · la validación acepta lo bueno, completa etiquetas con el ID de Ads y toma el ID de Ads de las etiquetas completas', () => {
  const v = validate(body());
  assert.ok(v.settings); assert.equal(v.settings.conversions.contact.label, 'AbCdEfGhIj34', 'la etiqueta suelta se guarda como se escribió');
  assert.equal(validate({ conversions: { quote: { label: 'AW-555555555/ZzZzZzZz99' } } }).settings.ads, 'AW-555555555', 'sin ID de Ads, sale de la etiqueta completa');
  const vacio = validate({}).settings; assert.equal(vacio.ga4, ''); assert.equal(vacio.conversions.quote.on, true, 'vacío = apagado, conversiones «on» por defecto');
  assert.equal(validate({ ga4: 'GT-ABCDEFGH', conversions: { quote: { on: false } } }).settings.conversions.quote.on, false, 'GT-… vale y «on:false» se respeta');
});

test('Google · la validación rechaza lo mal escrito diciendo el campo', () => {
  const casos = [
    [{ ga4: 'G-1' }, 'ga4'], [{ ga4: 'g-abcdefghij' }, 'ga4'], [{ ga4: 'G-ABCDEFGHIJ<script>' }, 'ga4'], [{ ads: '123456789' }, 'ads'], [{ ads: 'AW-12' }, 'ads'],
    [{ conversions: { quote: { label: 'AbCdEfGhIj12' } } }, 'conversions.quote'],                                                  // solo la etiqueta, sin ID de Ads
    [{ ads: 'AW-111111111', conversions: { contact: { label: 'AW-222222222/AbCdEfGhIj12' } } }, 'conversions.contact'],             // etiqueta de otra cuenta
    [{ ads: 'AW-111111111', conversions: { quote: { label: 'corta' } } }, 'conversions.quote'],
    [{ ads: 'AW-111111111', conversions: { quote: { label: 'AbCdEfGh IjK' } } }, 'conversions.quote'],
    [{ ads: 'AW-111111111', conversions: { quote: { label: 'AbCdEfGhIj12', on: 'si' } } }, 'conversions.quote'],
    [{ ads: 'AW-111111111', conversions: { quote: { label: ['x'] } } }, 'conversions.quote'],
    [{ ga4: ['G-ABCDEFGHIJ'] }, 'ga4'],
    [{ conversions: { quote: { label: 'AW-111111111/AbCdEfGhIj12' }, contact: { label: 'AW-222222222/AbCdEfGhIj12' } } }, 'conversions.contact'],   // dos etiquetas completas de cuentas distintas sin ID de Ads
  ];
  for (const [b, field] of casos) { const v = validate(b); assert.ok(v.error && v.field === field, `${JSON.stringify(b)} → ${v.field ?? 'aceptado'}`); }
  assert.ok(validate('texto').error && validate([1, 2]).error && validate(null).error, 'lo que no es un objeto, fuera');
});

test('Google · la vista pública solo trae etiquetas completas de conversiones activadas y con ID de Ads, y no enseña quién ni cuándo guardó', () => {
  const s = { ...validate(body()).settings, updated: null };
  assert.deepEqual(publicView(s), { ga4: 'G-TEST123456', ads: 'AW-123456789', conv: { quote: 'AW-123456789/AbCdEfGhIj12', contact: 'AW-123456789/AbCdEfGhIj34' }, li: { partner: '', conv: { quote: '', contact: '' } } });
  s.conversions.contact.on = false; assert.equal(publicView(s).conv.contact, '', 'conversión apagada: la web no la recibe');
  s.ads = ''; assert.equal(publicView(s).conv.quote, '', 'sin ID de Ads no hay conversiones');
  assert.deepEqual(Object.keys(publicView(s)).sort(), ['ads', 'conv', 'ga4', 'li']);
});

test('Google · lo dañado o manipulado en KV no se cuela: loadSettings solo devuelve valores que cumplen las reglas', async () => {
  const env = mkEnv();
  await env.KV.put(KEY, JSON.stringify({ ga4: '<img src=x>', ads: 'AW-123456789', conversions: { quote: { label: '"><script>', on: false }, contact: 'no es un objeto' }, updated: { at: 5, by: 'x' } }));
  const s = await loadSettings(env);
  assert.equal(s.ga4, '', 'ID de Analytics roto → vacío'); assert.equal(s.ads, 'AW-123456789');
  assert.deepEqual(s.conversions.quote, { label: '', on: false }, 'etiqueta rota → vacía, «on» se conserva'); assert.deepEqual(s.conversions.contact, { label: '', on: true });
  assert.equal(s.updated, null, 'fecha mal formada → sin datos de quién guardó');
  await env.KV.put(KEY, 'basura {'); assert.deepEqual(await loadSettings(env), blank(), 'JSON roto → vacío');
});

test('Google · rutas: la lectura pública no pide sesión; ver y guardar es solo de managers (propietario 403, sin sesión 401); guardar deja quién y cuándo y un rechazo no toca lo guardado', async () => {
  const env = mkEnv(), mgr = await signIn(env, 'jefa@torivac.test', 'manager'), own = await signIn(env, 'duena@torivac.test', 'client');
  const r0 = await call(env, '/api/google'); assert.equal(r0.status, 200); assert.equal(r0.headers.get('Cache-Control'), 'public, max-age=60', 'caché corta pública');
  assert.equal((await call(env, '/api/settings/google')).status, 401, 'ver sin sesión');
  assert.equal((await call(env, '/api/settings/google', { method: 'PUT', body: body() })).status, 401, 'guardar sin sesión');
  assert.equal((await call(env, '/api/settings/google', { token: own.token })).status, 403, 'propietario no ve los ajustes');
  assert.equal((await call(env, '/api/settings/google', { method: 'PUT', body: body(), token: own.token })).status, 403, 'propietario no guarda');
  assert.equal((await pub(env)).ga4, '', 'el intento del propietario no cambió nada');

  const r = await call(env, '/api/settings/google', { method: 'PUT', body: body(), token: mgr.token }), j = await r.json();
  assert.equal(r.status, 200); assert.equal(j.settings.ga4, 'G-TEST123456'); assert.equal(j.settings.updated.by, 'jefa@torivac.test', 'queda quién guardó'); assert.match(j.settings.updated.at, /^\d{4}-\d\d-\d\dT/);
  assert.equal((await pub(env)).conv.contact, 'AW-123456789/AbCdEfGhIj34', 'la web recibe la etiqueta completa');
  assert.equal((await call(env, '/api/settings/google', { token: mgr.token })).status, 200, 'el manager lo ve');

  const bad = await call(env, '/api/settings/google', { method: 'PUT', body: { ga4: 'nope' }, token: mgr.token }), bj = await bad.json();
  assert.equal(bad.status, 400); assert.equal(bj.field, 'ga4');
  assert.equal((await pub(env)).ga4, 'G-TEST123456', 'un guardado rechazado no toca lo guardado');
  assert.equal((await call(env, '/api/settings/google', { method: 'PUT', body: { ga4: '', ads: '', conversions: {} }, token: mgr.token })).status, 200, 'vaciar apaga todo');
  assert.deepEqual(await pub(env), { ga4: '', ads: '', conv: { quote: '', contact: '' }, li: { partner: '', conv: { quote: '', contact: '' } } });
  const m = await call(env, '/api/settings/google', { method: 'PUT', body: body(), token: MASTER }); assert.equal((await m.json()).settings.updated.by, 'maestro', 'el token maestro cuenta como «maestro»');
  const raro = await call(env, '/api/settings/google', { method: 'PUT', body: '"texto"', headers: {}, token: mgr.token }); assert.equal(raro.status, 400, 'un cuerpo que no es un objeto → 400');
});

// ───────────────────────────────────────── LinkedIn (Insight Tag): ID de socio e ID de cada conversión
/** Bloque `linkedin` válido de ejemplo del PUT. */
const li = (over = {}) => ({ partner: '1234567', conversions: { quote: { id: '12345678', on: true }, contact: { id: '23456789', on: true } }, ...over });

test('LinkedIn · la validación acepta cifras, una conversión exige el ID de socio y lo raro se rechaza diciendo el campo', () => {
  const v = validate(body({ linkedin: li() }));
  assert.deepEqual(v.settings.linkedin, { partner: '1234567', conversions: { quote: { id: '12345678', on: true }, contact: { id: '23456789', on: true } } });
  assert.equal(validate(body()).settings.linkedin, undefined, 'sin bloque linkedin (panel antiguo) no sale en el resultado: el guardado conserva lo que había');
  assert.deepEqual(validate({ linkedin: {} }).settings.linkedin, { partner: '', conversions: { quote: { id: '', on: true }, contact: { id: '', on: true } } }, 'bloque vacío = apagado');
  const casos = [
    [{ partner: '12' }, 'li_partner'], [{ partner: 'abc123' }, 'li_partner'], [{ partner: '1234567890123' }, 'li_partner'], [{ partner: '12 345' }, 'li_partner'], [{ partner: ['1234567'] }, 'li_partner'],
    [{ partner: '1234567', conversions: { quote: { id: '12ab' } } }, 'li_quote'], [{ partner: '1234567', conversions: { contact: { id: '<script>' } } }, 'li_contact'],
    [{ partner: '', conversions: { quote: { id: '12345678' } } }, 'li_quote'],                                                  // conversión sin ID de socio
    [{ partner: '1234567', conversions: { contact: { id: '12345678', on: 'si' } } }, 'li_contact'], [{ partner: '1234567', conversions: { quote: { id: 12345678 } } }, 'li_quote'],
  ];
  for (const [l, field] of casos) { const r = validate(body({ linkedin: l })); assert.ok(r.error && r.field === field, `${JSON.stringify(l)} → ${r.field ?? 'aceptado'}`); }
  assert.ok(validate(body({ linkedin: 'texto' })).error && validate(body({ linkedin: [1] })).error && validate(body({ linkedin: null })).error, 'lo que no es un objeto, fuera');
});

test('LinkedIn · la vista pública solo trae el ID de cada conversión si está activada y hay ID de socio', () => {
  const s = { ...validate(body({ linkedin: li() })).settings, updated: null };
  assert.deepEqual(publicView(s).li, { partner: '1234567', conv: { quote: '12345678', contact: '23456789' } });
  s.linkedin.conversions.contact.on = false; assert.equal(publicView(s).li.conv.contact, '', 'conversión apagada: la web no la recibe');
  s.linkedin.partner = ''; assert.deepEqual(publicView(s).li, { partner: '', conv: { quote: '', contact: '' } }, 'sin ID de socio no hay nada');
  assert.deepEqual(publicView({ ga4: '', ads: '', conversions: { quote: { label: '', on: true }, contact: { label: '', on: true } } }).li, { partner: '', conv: { quote: '', contact: '' } }, 'ajustes viejos sin bloque linkedin: vacío, no revienta');
});

test('LinkedIn · lo dañado en KV no se cuela', async () => {
  const env = mkEnv();
  await env.KV.put(KEY, JSON.stringify({ ga4: 'G-TEST123456', linkedin: { partner: '<img>', conversions: { quote: { id: 'x1', on: false }, contact: 'no es un objeto' } } }));
  const s = await loadSettings(env);
  assert.equal(s.linkedin.partner, ''); assert.deepEqual(s.linkedin.conversions.quote, { id: '', on: false }, 'ID roto → vacío, «on» se conserva'); assert.deepEqual(s.linkedin.conversions.contact, { id: '', on: true });
  await env.KV.put(KEY, JSON.stringify({ ga4: 'G-TEST123456' })); assert.deepEqual((await loadSettings(env)).linkedin, blank().linkedin, 'guardado de antes de LinkedIn → vacío');
});

test('LinkedIn · rutas: el manager lo guarda y la web lo recibe; un panel antiguo (sin linkedin) no lo borra; un rechazo no toca nada; vaciar lo apaga', async () => {
  const env = mkEnv(), mgr = await signIn(env, 'jefa@torivac.test', 'manager');
  /** Guarda los ajustes de Google como el manager (PUT /api/settings/google) y devuelve la respuesta. */
  const put = (b) => call(env, '/api/settings/google', { method: 'PUT', body: b, token: mgr.token });
  const r = await put(body({ linkedin: li() })), j = await r.json();
  assert.equal(r.status, 200); assert.equal(j.settings.linkedin.partner, '1234567');
  assert.deepEqual((await pub(env)).li, { partner: '1234567', conv: { quote: '12345678', contact: '23456789' } }, 'la web recibe el ID de socio y las conversiones');
  assert.equal((await put(body({ ga4: 'G-TEST999999' }))).status, 200, 'panel antiguo: guarda sin el bloque linkedin');
  assert.equal((await pub(env)).li.partner, '1234567', 'y LinkedIn se conserva');
  const bad = await put(body({ linkedin: li({ partner: 'zz' }) })), bj = await bad.json(); assert.equal(bad.status, 400); assert.equal(bj.field, 'li_partner');
  assert.equal((await pub(env)).li.partner, '1234567', 'un guardado rechazado no toca lo guardado');
  assert.equal((await put(body({ linkedin: {} }))).status, 200, 'bloque vacío');
  assert.deepEqual((await pub(env)).li, { partner: '', conv: { quote: '', contact: '' } }, 'vaciar lo apaga');
});
