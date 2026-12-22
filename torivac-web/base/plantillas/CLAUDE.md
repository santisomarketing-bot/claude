# <NOMBRE DEL PROYECTO> — contexto para Claude Code

Web estática multilingüe (es/en/fr/de) con backend pequeño sin base de datos y panel de gestión con roles.
Esta carpeta es la **base limpia**: sale de un proyecto real ya publicado, pero sin su marca, sin su catálogo y sin sus fotos. Todo lo que dice `MarcaEjemplo`, `ejemplo-marca.test` o «de ejemplo» es relleno que hay que sustituir.
**Lee primero `LEEME-BASE.md`** (qué trae, qué es de ejemplo, por dónde empezar) y después las secciones 0, 2, 4, 14 y 18 de `docs/ARCHIVO-MAESTRO.md` (el manual completo). Si un documento y el código se contradicen, manda el código.

## Primer paso de cada proyecto nuevo
1. Haz el cuestionario de arranque (Maestro, sección 18) con quien encarga la web: marca, dominio, hosting, idiomas, roles, precios, correo, Google, datos personales. **Antes de programar nada.**
2. Cambia la marca y el dominio de ejemplo con `python3 -I base/renombrar_marca.py --marca="…" --dominio=…` (sin `--dry-run`) y recompila.
3. Sustituye el catálogo de ejemplo (`data/catalog/*.json`, generado por `base/generar_muestra.py`) por el real, cumpliendo el contrato de datos de `docs/ARQUITECTURA.md`. Los datos reales salen de lo que entregue el cliente (HTML, PDF, Excel…): hay que escribir el extractor propio; las herramientas del proyecto de origen que lo hacían (WordPress + WPML + WooCommerce) **no vienen** en la base; el Archivo Maestro (sección 16.2) cuenta cómo funcionaban.
4. Sustituye logo, favicon y fotos de relleno (`site/assets/img/`, `site/assets/media/`) por los reales. El logo se usa tal cual lo entregue el cliente; no se genera.
5. Ajusta los tokens de color y tipografía (`site/assets/css/*tokens.css`) a la marca. Los de la base son de ejemplo.

## Reglas inquebrantables
1. No se toca la web original del cliente: solo GET. Pruebas en subdominio noindex. El DNS es lo último.
2. No se inventa nada. Cada dato lleva su fuente. Lo dudoso va a propuestas y no se publica sin aprobación.
3. El contenido original se copia literal en cada idioma; la web no traduce ni reformula. Los textos de interfaz nuevos viven solo en `site/lib/i18n.mjs` y se listan en `docs/TEXTOS-DE-INTERFAZ.md` (generado con `node scripts/audit_i18n.mjs`) para validarlos.
4. Salida estática, JavaScript vanilla, funciona sin JavaScript.
5. Un contrato por módulo en `docs/` antes de programar. Hay dos backends equivalentes (Worker de Cloudflare y API PHP): cada cambio se hace en los dos y los mismos guiones de navegador corren contra ambos.
6. El servidor decide rol, precio y validación, y los relee en cada petición. El navegador solo pinta.
7. Se escapa todo lo que venga de personas o del API. Formularios en texto plano. CSP sin scripts en línea.
8. Ningún secreto en el repositorio. La configuración insegura falla cerrada. Datos fiscales, bancarios y teléfonos reales de la empresa no se copian a pruebas ni a documentos.
9. Colores y tamaños solo con tokens CSS.
10. Cada archivo lleva cabecera y cada función una descripción (`python3 -I scripts/gen_code_index.py --check`).
11. Sin prueba no está hecho: cada requisito tiene su script `qa-*`.
12. Cada sesión termina con commit y documentación al día; los puntos de control se marcan [en curso].
13. Los rastreadores (Googlebot, Bing, auditorías) nunca se redirigen por idioma: solo la portada redirige a personas y siempre una vez.
14. Nada crítico se edita a mano en el servidor: los cambios de `.htaccess` y de configuración se entregan como archivo y se verifican con `verify-production.mjs`.
15. Lo que no está en git (PDF en bruto, `entrega/`) se recupera con script y huella; el empaquetado se niega si falta.
16. Las correcciones de texto, de redacción, de URL y de fotos de producto viven en `data/catalog/terminology.curated.json`, `wording.curated.json`, `semantica.curated.json`, `estructura.curated.json` (mover categorías y quitar fichas de una categoría; `site/lib/structure.mjs`) y `product-images.curated.json` (esta la escribe `scripts/set_product_photo.py`), con prueba; nunca a mano en los JSON. Las URL renombradas llevan 301. Los cuatro primeros no existen en la base: se crean cuando hagan falta (el motor ya los lee).
17. Ante una petición ambigua, decir qué se entendió antes de construir.
18. Todo cambio en producción lleva su «deshacer»: junto al actualizador se genera el inverso (`package_updater.py --from=<nuevo> --to=<publicado>`) y se entrega con él, más capturas antes/después si el cambio se ve.
19. El esquema de encabezados es parte del contrato SEO: un H1 por página, niveles sin saltos, ningún resto del maquetador ni título de interfaz hecho encabezado. Se corrige la etiqueta real y se conserva el aspecto con `data-vl`; nunca con `aria-level` (`site/lib/outline.mjs`; la prueba `test-outline.mjs` del proyecto de origen no viene: se rehace con los datos de la marca nueva).
20. Cada título y cada meta descripción van en el idioma de su página: un idioma sin texto propio se completa o no se muestra; nunca cae en silencio al castellano.
21. **Nada de la marca de origen.** La base sale de un proyecto real cuyo caso cuenta el Archivo Maestro como referencia: su nombre, dominio, teléfonos, correos e IDs de Google no pueden aparecer en nada de la web nueva. La comprobación es `python3 -I base/buscar_restos.py` (explicada en `LEEME-BASE.md`, «Comprobar que no queda nada de la marca de origen») y se pasa antes de cada entrega.

## Requisitos de calidad
- Seguridad: cabeceras y CSP en `.htaccess`, sesiones firmadas, contraseñas ≥ 12, bloqueo por fuerza bruta, registro de actividad, copias, paquete con lista blanca. Maestro, sección 8.
- Accesibilidad: WCAG 2.1 AA, un H1 y niveles de encabezado sin saltos, foco visible, enlace de salto, formularios con `aria-invalid`, movimiento reducido. axe sin reglas serious ni critical con cada aspecto.
- Traducciones: sin huecos por clave y por idioma; detección una sola vez y nunca dentro del panel (`?embed=1`).
- Adaptabilidad: sin desborde horizontal de 390 a 1440 px en todos los aspectos; tablas largas como tarjetas en móvil.
- SEO/GEO: `seo_check.py` sin errores; JSON-LD sin precios inventados; sitemap, `llms.txt` y `robots`; noindex en pruebas.
- Rendimiento: LCP ≤ 2,5 s en móvil y CLS < 0,1 (este último, a mano).
- Medición: Consent Mode v2 básico; sin consentimiento no sale nada a Google; los IDs de Google de la marca nueva van en `site/google.config.json` (hoy vacío).
- Paneles: roles decididos por el servidor; cada vista escapa todo y se prueba con cada rol; una prueba por rol y por backend.

## Comandos
```
bash scripts/qa-all.sh              todo lo que aplica a la base (con --rapido, sin qa-ux, qa-a11y ni perf)
node site/build.mjs [--base=https://…] [--php-api] [--staging] [--theme=…]
python3 -I scripts/build_prices.py --demo        precios de demostración (solo para el demo)
python3 -I scripts/package_cpanel.py --base=https://… [--staging]
python3 -I scripts/secret_scan.py
python3 -I scripts/gen_code_index.py [--check]
python3 -I scripts/set_product_photo.py --producto=<id|slug|sku> --foto=<archivo>      cambiar la foto de un producto
python3 -I scripts/package_updater.py --from=<publicado>.zip --to=<nuevo>.zip           actualizador: solo lo que cambia
node scripts/verify-production.mjs --base=https://… [--zip=<paquete>.zip]               después de cada subida
node scripts/compare-styles.mjs <antes> <despues> <urls.txt>                            el aspecto no cambió: estilo calculado de cada encabezado
python3 -I base/renombrar_marca.py --marca="…" --dominio=…                              cambiar la marca de ejemplo por la real
python3 -I base/buscar_restos.py [--detalle] [--palabras=…]                              restos de la marca y del sector de origen (debe salir sin marca)
python3 -I base/generar_muestra.py --out=.                                              volver a escribir el catálogo de ejemplo (borra el catálogo actual)
```

## Proceso
Fase 0: cuestionario de arranque. Después: análisis → catálogo → función principal → estética → QA → backend → paneles → legales → control de UX → idioma → accesibilidad → entrega → documentación → revisión final → despliegue.

## Antes de dar algo por terminado
Todas las pruebas de `bash scripts/qa-all.sh` en verde con `AXE_PATH` definido (y sin pasos «se omite»), más la revisión manual de foco, zoom 200 %, lector de pantalla y objetivos táctiles. Después de subir, `verify-production.mjs` en verde y un envío real de formulario. Decir con claridad qué se probó y qué no.
