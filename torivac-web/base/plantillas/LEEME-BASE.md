# Base limpia · web estática multilingüe con panel de gestión

Esto es el motor, la plantilla y las pruebas de una web ya publicada (tienda-catálogo con presupuesto, blog, panel con roles, 4 idiomas, backend sin base de datos), **sin su marca, sin su catálogo, sin sus fotos y sin sus datos**. Sirve para empezar otra web parecida sin partir de cero.

Léelo entero antes de tocar nada. Después, `CLAUDE.md` (reglas) y `docs/ARCHIVO-MAESTRO.md` (el manual: secciones 0, 2, 4, 14 y 18 primero).

## Qué es y qué no es

- **Es** un punto de partida que compila, pasa sus pruebas y se ve algo desde el minuto cero (con una marca inventada, `MarcaEjemplo`, y un catálogo de ejemplo: 3 categorías, 6 productos, 2 entradas de blog y las páginas legales, todo en español, inglés, francés y alemán).
- **No es** una plantilla neutra. Salió de **una sola web real** y nunca se ha usado para una segunda. Lo que está pensado para «cualquier marca» se separó leyendo el código (Maestro, sección 16), no probándolo con otro cliente: espera tropezar con cosas.
- **No trae** extractores de datos. El catálogo real hay que construirlo a partir de lo que entregue el cliente (HTML, PDF, Excel, fotos). Las herramientas que lo hacían en el proyecto de origen suponían una web WordPress con WPML y WooCommerce; el Maestro (16.2) cuenta cómo funcionaban, pero no se incluyen.

## Qué hay (carpetas)

| Carpeta | Qué contiene | ¿Es de ejemplo? |
|---|---|---|
| `site/` | Generador estático (`build.mjs`, `templates.mjs`, `lib/`), CSS con tokens, JavaScript vanilla del navegador y del panel | No (motor); sí los **colores y fotos** |
| `data/catalog/` | Catálogo: `meta.json`, `categories.json`, `products.json`, `pages.json`… | **Sí, entero**. Lo escribe `base/generar_muestra.py` |
| `backend-php/api/` | API PHP para cPanel/Plesk (pedidos, precios, clientes, blog, paneles) | No; `generated/` sale de la compilación |
| `workers/api/` | El mismo API como Worker de Cloudflare (KV) | No; `generated/` sale de la compilación |
| `shared/` | Código común (texto plano, conversor del blog, lector de .xlsx) y sus fixtures | No |
| `scripts/` | Compilación, paquete para el hosting, actualizador, verificación en producción, auditorías y pruebas `qa-*` | No |
| `docs/` | Contratos por módulo, despliegue, seguridad, Google, blog… y `ARCHIVO-MAESTRO.md` | Las cifras de algunos documentos son del proyecto de origen: el código manda |
| `ci/` | Plantilla de integración continua | No |
| `base/` | `generar_muestra.py` (catálogo de ejemplo), `renombrar_marca.py` (cambia la marca de ejemplo por la real) y `buscar_restos.py` (rastrea restos del proyecto de origen) | Herramientas de la base |

## Qué es de ejemplo y hay que sustituir

1. **Marca y dominio:** `MarcaEjemplo`, `marcaejemplo`, `MARCAEJEMPLO`, `ejemplo-marca.test` (y `demo.ejemplo-marca.test`). Se cambian todos de una vez con `base/renombrar_marca.py`.
2. **Contacto:** dirección, teléfono y correos de `data/catalog/meta.json` (`info@ejemplo-marca.test`, «Calle Ejemplo 1»…). Los destinatarios de los pedidos están en `meta.json › order_recipients`.
3. **Catálogo:** todo `data/catalog/`. Contrato en `docs/ARQUITECTURA.md`.
4. **Imágenes:** `site/assets/img/logo.png`, `favicon.png`, `site/assets/img/original/*.jpg` (fotos del aspecto «Original») y `site/assets/media/*` son relleno hecho con Pillow. **El logo se usa tal como lo entregue el cliente; nunca se genera.**
5. **Estética:** los colores (`site/assets/css/*tokens.css`), las tipografías (`site/assets/fonts/`, con sus licencias) y la forma de la portada son las del proyecto de origen: cobre y marrón oscuro, letras anchas, ondas en la portada. Hay que rediseñarlos o aceptarlos conscientemente.
6. **IDs de Google:** `site/google.config.json` está vacío (sin GA4, sin Ads, sin Search Console): se rellena con los de la marca nueva.
7. **Textos de interfaz:** `site/lib/i18n.mjs`. Los de la base se escribieron para el proyecto de origen; revísalos con `docs/TEXTOS-DE-INTERFAZ.md` (se regenera con `node scripts/audit_i18n.mjs`).
8. **Descripción de la empresa en el código:** `data/catalog/meta.json › llms_summary` (la frase que abre `llms.txt`) y la primera línea de las instrucciones de la IA de precios (`backend-php/api/lib/Ai.php`, `workers/api/src/ai.js`: «describe aquí a qué se dedica la empresa…»). Hay que escribirlas.
9. **Crédito del pie:** el pie de cada página dice «Desarrollado por» y enlaza a Santiso Marketing (el texto sale de `meta.json › footer › lines`; el enlace está en `site/templates.mjs`). Algunos documentos de `docs/` también nombran a Santiso Marketing como el equipo que mantiene la web. Es el estudio que hizo la base: se deja si la web es suya y se cambia si no.
10. **Correo y claves:** `backend-php/api/config.sample.php` y `workers/api/wrangler.toml` traen valores de ejemplo. Ningún secreto real viaja en la base.

## Por dónde empezar

1. **Cuestionario de arranque** (Maestro, sección 18) con quien encarga la web. Sin respuestas no se programa.
2. `python3 -I base/renombrar_marca.py --marca="Nombre" --dominio=dominio.com --dry-run` para ver qué cambia; luego sin `--dry-run`.
3. Compilar y pasar lo rápido: `node site/build.mjs` · `python3 -I scripts/gen_code_index.py` · `bash scripts/qa-all.sh --rapido`.
4. Escribir el catálogo real (`data/catalog/`), con fuente en cada dato. Lo dudoso va a `proposals.json` (propuestas), no a la web.
5. Fotos y logo reales; colores y tipografías de la marca.
6. Rehacer las pruebas que no vienen (lista abajo) con los productos, categorías y páginas de la web nueva.
7. Legales, Google, correo, paneles y despliegue siguiendo el Maestro (secciones 8, 11, 13 y 14).

## Qué se quitó respecto al proyecto de origen (y por qué)

| Quitado | Por qué |
|---|---|
| Datos en bruto y analizados de la web original, catálogo real, fotos, dibujos técnicos y PDF | Son del cliente anterior |
| Extractores y limpiadores de ese catálogo (`harvest`, `build_catalog`, `enrich_catalog`, `link_pdfs`, `extract_drawings`…) | Atados a WordPress/WPML/WooCommerce y a sus PDF |
| Propuestas, plan 2027, presupuestos recibidos, análisis y documentos de sesión | Historia de ese cliente |
| Catálogos curados (`terminology`, `wording`, `semantica`) y la guía de encabezados de ese cliente | Reglas de su vocabulario. El **motor** (`site/lib/terminology.mjs`, `outline.mjs`) sí viene y lee esos archivos si los creas |
| Pruebas `test-terminology`, `test-wording`, `test-outline`, `test-proposals`, `test-restore-pdfs`, `qa-drawings` y la de hojas de precios del Worker (`security-sheets.test.js`, necesita 40 referencias) | Miran textos, PDF o referencias concretos del catálogo de origen |
| Pruebas de navegador `qa-quote`, `qa-art`, `qa-theme`, `qa-shop`, `qa-tarifa`, `qa-newcontent-panel`, `qa-admin-live`, `smoke-admin` | Buscan productos, categorías, páginas, propuestas o códigos de tarifa concretos del catálogo de origen. **Hay que escribir sus equivalentes** (qué cubrían: presupuesto de principio a fin, gráficos de la portada, los tres aspectos, filtros y orden de la tienda, lectura de la tarifa Excel, panel de contenido nuevo, edición y aprobación de propuestas en el panel, y humo del panel) |

## Qué se comprobó (y qué no)

**En la base tal como sale** (con el catálogo de ejemplo), `bash scripts/qa-all.sh` completo terminó en verde (39 pasos):
- API PHP: 6.789 comprobaciones y Worker: 236 pruebas, sin fallos. Texto plano, conversor del blog (JavaScript = PHP, 195.066 comparaciones iguales), actualizador, fotos de producto, contenido nuevo y escáner de secretos.
- Compilación en demo y en producción con auditoría SEO/GEO, humo del demo, idioma, galería con vídeo y paquete del hosting tal como se sube.
- Pedido, contacto, clientes y precios por categoría, propietaria y comercial, contra **los dos backends** (Worker y PHP).
- 92 páginas en escritorio y en móvil sin incidencias duras (`qa-ux`), y axe-core sin reglas serias ni críticas (WCAG 2.1 AA) en «Ficha técnica» y en «Clásico». Rendimiento en móvil, seguridad del panel, CAPTCHA y Google (la parte sin Apache).

**En una copia con la marca cambiada** (`renombrar_marca.py --marca="Mi Marca" --dominio=mimarca.com`): API PHP, Worker, compilación en producción e índice de código, sin fallos y sin restos de la marca de ejemplo.

**No se pudo comprobar aquí:**
- Los pasos que necesitan Apache real: `qa-apache`, `qa-blog-apache`, `qa-blog-panel` y las partes 2 a 4 de `qa-google`. En `qa-all.sh` salen en verde con el aviso «se omite: falta Apache»; no cuentan como comprobados. Se pasan en cuanto haya Apache (Maestro 14).
- El envío real de un formulario (no se puede simular: se hace a mano) y la prueba de foco, zoom 200 %, lector de pantalla y objetivos táctiles (manual).
- El aspecto «Original»: se compila, pero la prueba que lo recorre (`qa-theme`) no viene en la base.
- Una segunda web real: nadie ha usado esta base todavía para entregar otra.

## Limitaciones conocidas de la base

- **La portada tiene forma fija:** siete secciones (portada, fabricación, fábrica con carrusel, servicios, catálogo, presentación y contacto) más la lista `services`. El menú tiene siete ítems en orden fijo (inicio, empresa, productos, proyectos, catálogo en PDF, blog, contacto). Otra estructura exige tocar `homeBody` en `site/templates.mjs` y `NAVKEYS` en `site/build.mjs`.
- **Tres aspectos visuales** («Ficha técnica», «Clásico», «Original»). «Original» reproduce la web anterior del cliente de origen; probablemente convenga quitarlo (Maestro 16.4 cuenta cómo se añade o se retira un aspecto).
- **Piezas pensadas para el sector del proyecto de origen** (transformadores y variadores de tensión). Están en el código y el catálogo de ejemplo no las activa; quítalas o reutilízalas:
  - el bobinado toroidal decorativo y las ondas de la portada (`site/templates.mjs`, `site/assets/css/art.css`, `original.css`, `site/assets/js/app.js`);
  - el «laboratorio» del osciloscopio de la categoría de variadores (`site/assets/js/lab.js`, `lab_*` en `site/lib/i18n.mjs`);
  - el filtro de la tienda por tensión y las etiquetas de voltaje (`voltage-tags.json`, vacío en la base);
  - ejemplos con palabras del sector en las pruebas y en los textos de ayuda de los paneles («sube un 3 % las resistencias», «toroidales»…).
  `python3 -I base/buscar_restos.py --detalle` las lista todas (nivel SECTOR). No es un fallo: es la lista de lo que hay que revisar.
- **Prefijo `tv`** en clases, variables y nombres de archivo (`TV.prices`, `tv-consent`, `tv-prod-dist`…): es una abreviatura del proyecto de origen. No es visible para el visitante y se puede dejar.
- **El modelo de datos tiene forma de WordPress** (`elementor_id`, `wp_id`, `source_url`, secciones con `form`/`bg`…). Funciona con datos que no vengan de WordPress, pero esos campos habrá que rellenarlos o ignorarlos.
- **Cifras y ejemplos de los documentos** (páginas, productos, propuestas) son del proyecto de origen.

## Comprobar que no queda nada de la marca de origen

Antes de cada entrega, desde la raíz del proyecto:

```
python3 -I base/buscar_restos.py            # resumen
python3 -I base/buscar_restos.py --detalle  # con las líneas
python3 -I base/buscar_restos.py --palabras="palabra1,palabra2"   # además, palabras propias del sector que hay que sacar
```

Tiene tres niveles. **MARCA** (nombre y dominio del proyecto de origen): no debe salir nada; si sale, el programa termina con error y no se entrega. **GOOGLE** (identificadores con forma de Analytics, Ads, Tag Manager o Search Console): hay que mirarlos uno a uno; los de ejemplo de las pruebas no importan, uno real de otra marca sí. **SECTOR** (palabras del negocio de origen): es la lista de piezas por revisar de arriba. El Archivo Maestro y este documento nombran la marca de origen a propósito, como caso de referencia, y la herramienta no los lee.

La herramienta **no** encuentra teléfonos, correos ni datos fiscales de otra empresa: eso se mira a mano (`python3 -I scripts/secret_scan.py` ayuda con los secretos, no con los teléfonos).
