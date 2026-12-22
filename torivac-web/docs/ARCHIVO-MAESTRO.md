# Archivo maestro · Webs estáticas multilingües con panel de gestión

**Cómo construir una web como la de Torivac: segura, accesible, traducida, adaptable y con paneles internos de gestión.**

Basado en `torivac-web`. **Primera versión:** 10 de noviembre de 2026 (commit `bbb3046`). **Revisada y ampliada el 2 de diciembre de 2026** (commit `a371ff6` y siguientes; el código que describe es el de `0bb9505` más las correcciones de la revisión), después de publicar `grupotorivac.com` en un cPanel real sustituyendo un WordPress: cifras comprobadas contra el código, y secciones nuevas sobre puesta en producción, actualizador, verificación en producción, terminología y Google en la práctica. Escrito para una persona y para Claude Code.

**Actualizada el 18 de diciembre de 2026** (commit `1f05ac6` y siguientes), con lo aprendido **después** del lanzamiento: cambiar fotos y vídeo de productos, quitar una palabra de toda la web en cuatro idiomas, entregar cada cambio con su «deshacer», y la auditoría del **esquema de encabezados** (H1 a H4) y de los metadatos por idioma de las 546 páginas. Lo nuevo está en las reglas 18 a 20, en las secciones 6.1, 7, 13.7, 14.3 y 19, en las lecciones 29 a 35 y en el cuestionario (19 a 22).

## 0. Cómo usar este archivo

Este documento es el manual de oficio que salió de construir la web de Torivac. Tiene cinco usos:

1. **Leerlo antes de planificar** un proyecto nuevo: las secciones 1 a 5 dicen qué se construye, con qué reglas y en qué orden.
2. **Copiar la sección 20 («Prompt maestro»)** como `CLAUDE.md` del repositorio nuevo, para que cada sesión de Claude Code arranque con las reglas.
3. **Usar las secciones 14 (checklist de «terminado») y 18 (cuestionario de arranque)** en cada proyecto: la primera para no entregar a medias, la segunda para no repetir los errores de Torivac.
4. **Seguir la sección 13.6 (puesta en producción sobre un WordPress existente) y la 14.4 (verificación en producción)** el día del lanzamiento: salieron de un lanzamiento real y de sus fallos.

5. **Si hay una «base limpia» (sección 16.5), empezar por ella** y no por el Maestro solo: el Maestro es el manual; la base es el código sin la marca ni los datos, con este manual dentro y un `CLAUDE.md` listo.

Convenciones de lectura:

- Las tablas de requisitos siguen el esquema **Requisito → cómo se implementa → cómo se verifica**. Un requisito sin verificación no cuenta como hecho.
- Las rutas son relativas a `torivac-web/`.
- **«(no verificado)»** marca lo que se leyó en el código o en la documentación pero no se comprobó ejecutándolo.
- Si un documento y el código se contradicen, **manda el código** (el apéndice A lista las discrepancias conocidas).
- Esto **no es una plantilla para clonar sin tocar nada**. El generador, el backend y los paneles se reutilizan casi tal cual; el catálogo, la marca y los textos no (sección 16).

## 1. Qué se construye

Una web **estática** (HTML, CSS y JavaScript sin framework) generada a partir de datos, en varios idiomas, con un **backend pequeño sin base de datos** para formularios, pedidos, precios y acceso, y un **panel `/admin/`** con roles. Se despliega en un hosting compartido con Apache y PHP (cPanel o Plesk); existe un Worker de Cloudflare equivalente como alternativa.

Cifras de la web de Torivac, para dar escala:

| Concepto | Valor |
|---|---|
| Páginas generadas | 783 HTML en el demo y 785 en el paquete de producción; **546 URL indexables** en el sitemap (las demás son redirecciones, 404 y paneles) |
| Idiomas | 4: castellano en la raíz, `/en/`, `/fr/`, `/de/` |
| Aspectos visuales | 3 (`ficha`, `clasico`, `original`) con un solo selector |
| Catálogo | 80 productos en 91 categorías; 44 dibujos técnicos de 27 productos; 56 enlaces a PDF técnicos = 54 archivos distintos, de los que **53 viajan dentro del paquete** (los de hasta 14 MB; el catálogo en alemán, de 33 MB, sigue en su URL original) |
| Precios | 336 referencias en el demo, con tramos por cantidad y 4 categorías de cliente |
| Backends | 2 con un mismo contrato: PHP (6.789 comprobaciones en la última pasada) y Worker (252 pruebas) |
| Paneles | 4 roles (`manager`, `client` = Propietario, `customer` = Cliente, `reviewer` = Comercial · Revisor) con 13, 7, 3 y 3 vistas |
| Pruebas de punta a punta | `scripts/qa-all.sh`: 55 pasos (46 con `--rapido`) |
| Medición | Analytics 4 y Google Ads con Consent Mode v2 desde el panel, verificación de Search Console en la compilación |
| Código documentado | 266 de 266 archivos con cabecera; 2.616 de 2.616 funciones descritas |

## 2. Reglas inquebrantables

Estas veinte reglas son lo que más trabajo ahorró (las doce primeras desde el arranque; las ocho últimas salieron del lanzamiento real y de los cambios posteriores). Se copian al `CLAUDE.md` del proyecto nuevo (sección 20).

1. **No se toca la web original.** Solo lecturas (`GET`). Las pruebas van a un subdominio con `noindex`. El cambio de DNS es el último paso.
2. **No se inventa nada.** Todo dato sale de una fuente con su archivo y página. Lo dudoso va a **propuestas** y no se publica hasta que una persona lo aprueba.
3. **Fidelidad de textos.** La web no traduce ni reformula el contenido original. Los textos de interfaz nuevos se escriben en un único archivo y se listan para que una persona nativa los valide.
4. **Salida estática y progresiva.** JavaScript vanilla; la web funciona sin JavaScript.
5. **Un contrato, dos implementaciones.** Si hay dos backends (PHP y Worker), primero se escribe el contrato en `docs/` y los mismos guiones de navegador se ejecutan contra los dos. Cualquier cambio de ruta, mensaje o regla se hace en ambos.
6. **El servidor decide.** Rol, precio, categoría y validación se calculan en el servidor y se releen en cada petición. El navegador solo pinta.
7. **Se escapa todo.** Cualquier dato que venga de una persona o del API se escapa al pintarlo. Los formularios aceptan solo texto plano. La CSP no permite scripts en línea.
8. **Los secretos no entran en el repositorio** y la configuración insegura **falla cerrada** (si falta un secreto, nadie entra).
9. **Colores y tamaños solo con tokens CSS.** Nunca valores sueltos en los componentes.
10. **Código documentado.** Cada archivo lleva cabecera y cada función una descripción; el índice se genera y la prueba falla si falta una.
11. **Sin prueba, no está hecho.** Cada requisito tiene un «criterio de hecho» y un script que lo comprueba.
12. **Cada sesión termina con un commit** y la documentación al día. Los puntos de control se marcan `[en curso]`.
13. **Los rastreadores no se redirigen por idioma.** Googlebot (que renderiza en inglés), Bing y las auditorías ven cada URL tal como está; solo la portada redirige a personas, y una sola vez (sección 6).
14. **Nada crítico se edita a mano en el servidor.** Los cambios de `.htaccess` y de configuración se entregan como archivo y se comprueban con `verify-production.mjs`: una línea mal pegada tumbó tres sitios (sección 17, lección 20).
15. **Lo que no está en git se recupera con script y huella.** `data/raw/pdf` y `entrega/` no se versionan: `restore_pdfs.py` los recupera comprobando el sha256 y el empaquetado se niega si faltan (sección 13.3).
16. **Las correcciones de texto, de redacción, de URL, de estructura y de fotos de producto viven en catálogos curados** (`terminology.curated.json`, `wording.curated.json`, `semantica.curated.json`, `estructura.curated.json`, `product-images.curated.json`), aplicados en memoria al compilar y con prueba; nunca a mano en los JSON (sección 6.1). Las URL renombradas llevan 301.
17. **Ante una petición ambigua, decir qué se entendió antes de construir.** Preguntar lo que no se puede deducir; deducir lo que sí (sección 17, lecciones 25 y 27).
18. **Todo cambio en producción lleva su «deshacer».** Junto al actualizador se genera el inverso (`package_updater.py --from=<nuevo> --to=<publicado>`) y se entrega con él; si el cambio se ve, también capturas «antes / después» (13.7 y lección 31).
19. **El esquema de encabezados es parte del contrato de SEO.** Un H1 por página, niveles que bajan de uno en uno, ningún resto del maquetador (etiquetas sueltas, títulos de widgets) hecho encabezado. Se corrige cambiando la **etiqueta real** y conservando el aspecto con `data-vl`, nunca con `aria-level` (7 y lección 29).
20. **Cada título y cada meta descripción van en el idioma de su página.** Un idioma sin texto propio no cae en silencio al castellano: se completa o no se muestra (7 y lección 32).

## 3. Arquitectura de referencia

```
data/catalog/*.json     contenido de origen en los 4 idiomas, ajustes SEO, menús, propuestas, dibujos y correcciones curadas (terminology.curated.json, product-images.curated.json)
site/build.mjs          generador: datos → dist/ (HTML, sitemap, llms.txt, robots, .htaccess)
site/lib/               i18n, render, seo, hosting, themes, cookies, google, terminology (correcciones de texto y de URL), newcontent, proposals-apply, blog-shell
site/templates.mjs      plantillas (layout, SEO, héroe, fichas, genérica)
site/assets/{css,js}    tokens, capas por aspecto, app.js, presupuesto, paneles admin-*.js
shared/                 código común JavaScript ↔ PHP con casos compartidos (fixtures)
backend-php/api/        API PHP 7.4+ sin base de datos (lib/*.php, tools/*.php, tests/)
workers/api/            Worker de Cloudflare con el mismo contrato (almacén KV)
scripts/                cosecha y limpieza de datos, pruebas qa-*.mjs, empaquetado y actualizador (package_cpanel.py, package_updater.py), verify-production.mjs, restore_pdfs.py
docs/                   contratos, guías de despliegue, índice de código
ci/                     plantillas de CI y de despliegue (a copiar a .github/workflows/)
```

**Flujo de datos.** Origen (web antigua, PDF, hojas) → `harvest.mjs` → `prepare.py` → `build_catalog.py` → `data/catalog/*.json` → `site/build.mjs` (aplica en memoria las correcciones curadas) → `dist/` → `package_cpanel.py` → `.zip` verificado → `package_updater.py` (el actualizador, si ya hay una versión publicada) → `verify-production.mjs` (después de subir).

**Lo que NO está en git y hay que poder recuperar.** `data/raw/pdf` (los PDF técnicos de la web original: 56 enlaces, 54 archivos distintos) y `entrega/` (los `.zip`). Al cambiar de equipo o de contenedor desaparecen: `scripts/restore_pdfs.py` rehace los PDF comprobando el `sha256` de `data/raw/manifest.json`, y el empaquetado de producción **se niega** a generar un `.zip` si faltan (sección 13.3).

**Backend.** Un `Router` único. El almacén es JSON en una carpeta **fuera de la web** (PHP) o KV (Worker). El mismo contrato se implementa dos veces porque el hosting final no estaba decidido; si se decide antes, conviene **un solo backend** (lección 6 de la sección 17).

**Panel.** Aplicación de una página en JavaScript vanilla con enrutado por `#vista/argumento`. La sesión es un token firmado que va como `Bearer` y vive en `sessionStorage`. El rol **no** va en el token: se lee del registro del usuario en cada petición.

**Aspectos visuales.** Todo el CSS va en una hoja con `@layer classic, ficha, original;`. El atributo `<html data-theme>` elige el aspecto; la capa posterior gana a la anterior sin importar la especificidad. El panel `/admin/` usa su propio CSS, sin capas.

## 4. Proceso de trabajo, por fases

Cada fase lleva un **criterio de hecho** y el script que lo comprueba. El orden importa: lo caro de corregir (roles, política de precios, hosting) se decide al principio.

| Fase | Qué se hace | Criterio de hecho |
|---|---|---|
| F0 Desbloqueo | Confirmar marca, dominio, hosting y accesos. Resolver el cuestionario de la sección 18. | Marca y dominio confirmados por escrito |
| F1 Análisis (solo lectura) | Cosechar la web original, inventariar, redactar `HALLAZGOS.md`, extraer tokens de diseño. Auditar la fiabilidad de cada fuente. | Inventario y hallazgos; ninguna escritura en el origen |
| F2 Catálogo limpio | Datos en JSON con diccionario de datos; lo dudoso a propuestas. | Validación del catálogo sin errores |
| F3 Esquema y función principal | Generador y la función clave del negocio (aquí, el presupuesto). | Prueba de la función con cálculo independiente |
| F4 Estética y UX | Tokens, aspectos, componentes. | `qa-theme` en verde |
| F5 QA de punta a punta | Recorrido completo con navegador real. | `smoke` y `qa-*` base |
| F6 Backend y datos dinámicos | API, almacén, correo. | Contrato escrito y pruebas del servidor |
| F7 Paneles con roles | Panel, roles y vistas. | `qa-admin-live` con cada rol |
| F8 Contacto y legales | Formularios, páginas legales. | `qa-live`; legales tal cual el original |
| F9 Control de UX y contenido | Recorrer todas las páginas frente al original. | `qa-ux` sin incidencias duras; `qa_content.py` |
| F10 Idioma | Detección y selector. | `qa-lang` |
| F11 Gráficos y accesibilidad | Piezas gráficas, axe. | `qa-art`, `qa-a11y` |
| F12 QA final y entrega | Demo y paquete. | `bash scripts/qa-all.sh` en verde |
| F13 Documentación | Índice de código y guías. | `gen_code_index.py --check` |
| F14 Revisión final | SEO/GEO (con el esquema de encabezados y las metas por idioma), rendimiento, accesibilidad. | `seo_check.py`, `test-outline`, `perf`, `qa-a11y` |
| F15 Despliegue | Paquete, `.htaccess`, `noindex` en pruebas, CI. | `package_cpanel.py` verifica y `qa-apache` en verde |
| Extensiones | Seguridad, blog, correo, Google, roles y precios, cada una con su contrato y su prueba. | Su propio `qa-*` |

## 5. Trabajo con agentes y control de versiones

- **Reparto.** El hilo principal escribe el **contrato**, la web, el panel y la prueba de navegador, y deja un commit `[en curso]`. Otros agentes implementan cada servidor por separado (en Torivac: Worker y PHP en paralelo). La integración final alinea diferencias, añade la sección de «Decisiones de implementación» al contrato y mete la prueba en `qa-all.sh`.
- **Revisión independiente.** Dos revisiones de seguridad sin contexto previo encontraron fallos reales (relé de correo, IP falsificable, sesiones sin revocar). Se planifican al cerrar cada bloque.
- **Límites de uso.** Los análisis largos con agentes se cortaron por límite de uso y se sustituyeron por **scripts deterministas** (`link_pdfs`, `contrast_pdfs`, `web_vs_pdf`, `enrich_catalog`). Conviene trabajos pequeños y commits frecuentes.
- **Commits.** Una rama de trabajo. Cada sesión termina con commit y push. Mensaje en castellano que diga qué se hizo y por qué (las primeras sesiones llevaban el prefijo `torivac:`; luego se dejó), con viñetas y los trailers de coautoría. `dist/` y `data/raw` no se versionan. `ci/ci.yml` y `ci/deploy.yml` son plantillas que se copian a `.github/workflows/` de la raíz.
- **Empaquetado.** `package_cpanel.py` se niega a empaquetar producción con cambios sin commitear (`--allow-dirty` lo fuerza) y escribe la versión (commit) en `api/generated/build.json`.

## 6. Traducciones

**Modelo.** Español en la raíz y `/en/`, `/fr/`, `/de/`. Hay **dos fuentes distintas** y no se mezclan:

- **Contenido** (fichas, categorías, páginas, entradas, menús, pie): se copia **literal** de la web original en los cuatro idiomas a `data/catalog/*.json`, con claves por idioma. Nadie lo traduce: lo trae `harvest.mjs → prepare.py → build_catalog.py`.
- **Interfaz nueva** (botones, filtros, formularios, avisos): **un solo archivo**, `site/lib/i18n.mjs`, con `T = { clave: {es, en, fr, de} }` (164 claves) y la función `t(clave, lang)` (cae al castellano). Ningún texto de interfaz vive fuera de ese archivo.

| Requisito | Cómo se implementa | Cómo se verifica |
|---|---|---|
| Sin huecos de idioma | 164 claves × 4 idiomas en `i18n.mjs` | `node scripts/audit_i18n.mjs --check` (paso de `qa-all.sh`): falla si alguna clave no trae texto en los cuatro idiomas |
| Fidelidad de textos | Los títulos y descripciones de respaldo usan **las palabras de la web original** de cada idioma, no textos propios | Revisión contra el original; `seo-overrides.json` |
| Textos nuevos a validar | `docs/TEXTOS-DE-INTERFAZ.md`, **generado**: por idioma, las claves cuyo texto no aparece literalmente en el corpus original; con glosario y tres pasos de validación | `audit_i18n.mjs --check` falla si el documento está desfasado |
| Rutas traducidas | Los *slugs* de páginas, productos y categorías son los de la web original; las páginas nuevas llevan slug propio por idioma (`/presupuesto/`, `/en/quote/`, `/fr/devis/`, `/de/angebot/`) | `seo_check.py` (hreflang recíproco, enlaces rotos) |
| Detección y selector | Manda la **elección manual**. Sin ella, en la primera visita y **solo desde la portada en español**, una única redirección a la portada del idioma del navegador. En cualquier otra página (fichas, artículos…) y en `/en/`, `/fr/`, `/de/` solo un aviso con enlace a la página equivalente (cambiar o mantener). **Los rastreadores (Googlebot, Bing, auditorías) nunca se redirigen ni ven el aviso** (`IS_BOT` en `app.js`). `?nolang` lo desactiva. **Nunca dentro del panel** (`?embed=1`) | `scripts/qa-lang.mjs` (bloques 1 a 7 y 4b, el de Googlebot), `scripts/qa-customers.mjs` bloque 5b y, en producción, `verify-production.mjs` [IDIOMA] |
| Lo no traducido | `translation_status{lang}`; una ficha sin descripción en un idioma muestra el texto en español con un aviso, nunca una traducción automática | Panel *Contenido* (cobertura); propuestas `missing_translation` |
| Qué más se traduce | PDF del presupuesto (en el idioma del pedido), correo copia al solicitante, avisos de formulario, aviso de cookies y política de cookies, páginas 404 | `scripts/qa-quote.mjs` (4 idiomas, cálculo independiente, texto del PDF con `pdftotext`) |
| Lo que NO se traduce | El **panel** y los **errores del API** están solo en castellano; el correo al equipo va en castellano | Decisión documentada; la guía para clientes incluye un glosario |

**Cómo se añade un idioma:** `LANGS`, cada clave de `T`, `meta.json` y `build_catalog.py`.

### 6.1 Correcciones de terminología, de URL y de fotos (los catálogos curados)

La traducción automática de la web original dejó errores de oficio: «variador de tensión» (un autotransformador variable) salía en inglés como *inverter* o *variable speed drive* (un inversor o un accionamiento, que son otra cosa), incluso dentro de las URL. La regla 3 prohíbe reformular el contenido, así que las correcciones **no se hacen a mano en los JSON**: viven en un archivo curado que se aplica en memoria al compilar.

| Requisito | Cómo se implementa | Cómo se verifica |
|---|---|---|
| Correcciones de texto por idioma | `data/catalog/terminology.curated.json › rules`: `{scope: product|category|page, id|path, lang, fields, pairs:[[de, a]], why}`. Sustitución literal, que distingue mayúsculas, solo en el idioma, el destino y los campos que dice la regla; una frase que ya no aparece se avisa (`missing`) para que la regla no se pudra en silencio. `site/lib/terminology.mjs::applyTerminology` | `scripts/test-terminology.mjs` (748 comprobaciones): una regla solo toca su idioma, su destino y sus frases; con el catálogo real, todas surten efecto y los inversores de verdad (fotovoltaicos, de frecuencia) no se tocan |
| URL renombradas con redirección | `terminology.curated.json › paths`: `{scope, ids, lang, pairs:[[tramo antiguo, nuevo]]}`. `applyPathFixes` cambia `path`, `slug` y `url` del idioma; varias reglas sobre el mismo destino dan **una** redirección original → final; los enlaces internos de las páginas pasan a la ruta nueva (los más largos primero). La antigua sale como 301 en el `.htaccess` y como página con `canonical` | Mismas pruebas, más `verify-production.mjs --zip=<paquete>` (`[REDIRECCIONES]`: cada URL antigua del `.htaccess` del paquete responde 301 a su destino) y `[SITEMAP]` (la nueva responde 200) |
| Reversible | Borrar la regla: el build deja de renombrar y de redirigir | — |
| Correcciones de redacción (los cuatro idiomas) | `data/catalog/wording.curated.json › rules`, mismo formato y mismo motor (`applyTerminology`) que la terminología, pero en su propio archivo porque la terminología es solo del inglés y su prueba lo exige. `build.mjs` la aplica justo después (`[REDACCIÓN]`). Hoy hay una decisión: **Torivac fabrica, no distribuye** (29 reglas, 93 sustituciones: «fabricamos y distribuimos» → «fabricamos», «fabricantes y distribuidores» → «fabricantes», «Somos distribuidores…» → «Somos fabricantes…»; en inglés, francés y alemán lo equivalente). No toca nombres, URL ni el verbo «distribuir» en otro sentido. La descripción de la categoría 101 no tiene versión propia en en/fr/de (la web usa la de castellano): el cambio llega a los cuatro, pero **sigue sin traducir**. Detalle: `docs/TERMINOLOGIA.md` | `scripts/test-wording.mjs` (468: todas las frases existen, en ningún idioma queda la palabra, nada más cambia) |
| Esquema semántico y metadatos (18 dic 2026) | `data/catalog/semantica.curated.json › rules`, mismo motor y formato que la redacción, más `set: {"seo.description": «texto»}` para escribir metadatos que faltaban (solo `seo.*`, no en páginas). `build.mjs` la aplica tras la redacción (`[SEMÁNTICA]`). Hoy: la errata «encontrareis» → «encontraréis» (portada y contacto), la errata «tansformadores» (categoría 56), la ficha 895 «Estabilizadores y variadores de tensión» en 4 idiomas (la categoría 60 conserva «Estabilizadores de tensión»; así no compiten por la misma consulta) y la **meta descripción propia en cada idioma** de las categorías que no la tenían, la tenían en castellano o en otro idioma (la alemana de Portaleds estaba en neerlandés). **Solo metadatos: el texto visible de esas categorías no cambia.** Las etiquetas «Columna izquierda/derecha» (56 bloques en 12 páginas) se quitan en `[LIMPIEZA]` (`site/lib/outline.mjs::dropBuilderLabels`), no con reglas. **Reóstatos y potenciómetros bobinados:** las URL `…-2` y `…-6` comparten H1 y título con la principal a propósito; se dividirán en breve y por ahora **no se tocan**. Detalle de la estructura: `docs/ESQUEMA-DE-ENCABEZADOS.md` | `scripts/test-outline.mjs` (159: cada regla surte efecto, la meta de cada categoría coincide con la regla y ninguna categoría en en/fr/de queda en castellano) |
| Estructura del catálogo (21-22 dic 2026) | `data/catalog/estructura.curated.json`: `moves` `[{category, parent, why}]` cambia el padre de una categoría (0 = principal), `unassign` `[{product, categories, why}]` quita una categoría de una ficha, `images` `[{category, image:{file,thumb,w,h}}]` cambia la foto de la tarjeta de una categoría y `heroes` `[{category, hero:{file,w,h}}]` la foto grande de su página (`applyCategoryImages` y `applyHeroes`: los archivos tienen que existir ya en `site/`; si no, el build para), `layout` `[{list: shop|panel, insert, after, move?}, {list: sub, parent, remove}]` coloca la categoría (con `move: true` cambia de sitio una que ya estaba en la lista) en el orden del aspecto «Original» (tarjetas de Productos, menú flotante y subcategorías; `applyLayout`: sin esto la categoría nueva **existe pero no se ve**, porque «Original» solo enseña las que están en `original-layout.json`), y `texts` y `paths` reutilizan el motor de textos y el de URL renombradas (nombres nuevos; ruta nueva con su 301 y los enlaces internos al día). `site/lib/structure.mjs::applyStructure` rechaza (y para el build) una categoría o un padre que no existe, un ciclo y una ficha que se quedaría sin categoría, y avisa de lo que ya no tiene efecto. `build.mjs` aplica los textos tras `[SEMÁNTICA]` y la estructura **después de las URL y antes de construir el árbol**: así menú, migas, listados, sitemap y datos estructurados salen ya con la estructura nueva. Caso de Torivac: «Resistencias \| Bancos de carga» se separó en **tres categorías principales**: **Resistencias** (5 fichas: helicoidales, cementadas, en caja, arranque y frenado), **Resistencias de puesta a tierra** (la resistencia en neutro, 1 ficha, la 966) y **Bancos de carga** (1 ficha), con URL nuevas en los cuatro idiomas y 26 redirecciones 301. Fotos según el documento del cliente: la tarjeta de puesta a tierra lleva la foto nueva (la de la ficha 966, `4Z0A4414`), Bancos de carga conserva la suya, y Resistencias lleva la de «Resistencia en caja» (recortada al producto: `categoria-88-<huella>.webp`) también como foto grande de su página (`assets/img/original/resistencias-generales.jpg`; la antigua mostraba un banco de carga y la caja de puesta a tierra). Las subcategorías llevan la palabra «Resistencia» en el título (Resistencias cementadas, Resistencia en caja, Resistencias helicoidales). | `scripts/test-estructura.mjs` (123 comprobaciones; paso de `qa-all.sh` y de la CI): reglas con datos sintéticos y, con el catálogo real, nombres, URL, una redirección por cada ruta vieja, ninguna ruta repetida, cada ficha en su sitio y la miga de la ficha 964 sin «Resistencias», las fotos de tarjeta y de página y los títulos de las subcategorías. |
| Reversible | Borrar la regla (el archivo entero si se quiere): el build vuelve a la estructura original; los datos no se tocaron | — |
| Fotos de producto | `data/catalog/product-images.curated.json › products`: `{product_id, mode: main|gallery|add|first, images:[{file, thumb, w, h, alt:{es,en,fr,de}, pdf_thumb}], why, date}`. **No se escribe a mano:** lo escribe `scripts/set_product_photo.py` (`--buscar`, `--producto=<id|slug|sku|ref> --foto=…`, `--deshacer`, `--lista`), que convierte la foto a WebP de 1200 px, miniatura de 480 px y miniatura de 96 px para el PDF, con la huella en el nombre (`foto-<id>-<huella>.webp`, así la misma foto da los mismos archivos). `site/lib/product-images.mjs::applyProductImages` la aplica en `build.mjs` **antes** de filtrar las imágenes y de elegir la foto de cada categoría, de modo que ficha, listados, categorías, JSON-LD, sitemap de imágenes y presupuesto usan la nueva. Producto inexistente, archivo ausente, alt sin castellano, modo desconocido o dos reglas del mismo producto **paran la compilación** (una foto rota en producción es peor que no compilar). Una regla `main` quita también la foto sustituida si estaba repetida en la galería (en el catálogo real hay productos con la misma foto dos veces). **Vídeo en la galería:** la misma regla admite `videos:[{file, poster, poster_thumb, w, h, duration, alt:{es,en,fr,de}}]` (`set_product_photo.py --video=…`, con ffmpeg: 1280 px, H.264 `faststart`, portada del segundo 3). `p.videos` va aparte de `p.images`, así que tarjetas, categorías, sitemap de imágenes y JSON-LD de imagen no cambian; la ficha pinta una miniatura con «play» y un `<video preload="none" hidden>` que `shop.js` muestra al elegirla (no baja el MP4 hasta darle al play), y el JSON-LD añade un `VideoObject`. La ficha necesita al menos una foto. Guía para el equipo: `docs/FOTOS-DE-PRODUCTOS.md` | `scripts/test-product-images.mjs` (78: cada modo, cada defecto, `thumbs`, vídeos, catálogo real) y `scripts/test-set-product-photo.py` (77: búsqueda, tamaños, EXIF, transparencia, fotos rechazadas, sustituir y deshacer sin dejar archivos, vídeo con ffmpeg —se salta si no hay—, y que la biblioteca de Node acepta lo que escribe el script) y, para la página, `scripts/qa-gallery-video.mjs` |

**Alcance real.** En Torivac se corrigieron solo los textos y siete URL **en inglés**; el castellano es la fuente y **francés y alemán tienen el mismo error** (`onduleur`, `Wechselrichter`) y quedan para cuando una persona nativa los valide (`docs/TERMINOLOGIA.md` lleva la tabla). Las pruebas que leen el catálogo en bruto (por ejemplo `qa-drawings.mjs`) tienen que aplicar las mismas reglas, o buscarán el nombre y la ruta antiguos.

## 7. SEO y GEO

Solo se generan con `--base` (producción). En el demo no hay *canonical* ni sitemap.

| Requisito | Cómo se implementa | Cómo se verifica |
|---|---|---|
| Un `<title>` útil | `fitTitle` (≤ 65 caracteres, «Nombre · Marca»); las fichas usan el `seo.title` original | `seo_check.py`: error si está vacío; aviso fuera de 10–65 |
| `meta description` | `metaDescription()`: válida si tiene ≥ 50 caracteres, recorte a 158 sin partir palabras; si no, el primer párrafo ≥ 60; si no, la descripción de la portada | `seo_check.py`: error si falta o es basura |
| Un solo H1 y jerarquía | La plantilla pone el H1; los H1 del contenido bajan de nivel. Los saltos se corrigen cambiando la etiqueta real (`headingOrder`, `site/lib/outline.mjs`); el nivel escrito queda en `data-vl` y el CSS lo usa para que el aspecto no cambie | `seo_check.py` (H1 único = error; salto = aviso) |
| Sin restos del maquetador en el esquema | La web original (WordPress con constructor visual) deja etiquetas sueltas («Columna izquierda», «Columna derecha») como párrafos, y títulos de piezas de la interfaz (cajón del presupuesto, menú flotante) como H2 o H3. `dropBuilderLabels` los quita al compilar (`[LIMPIEZA]`) y los títulos de interfaz se pintan con `<p class="…">` y el mismo aspecto. En un artículo, el primer encabezado que repite el título del H1 se quita y los apartados suben un nivel | `scripts/test-outline.mjs` |
| Ningún encabezado se queda con un nivel saltado, y el aspecto no cambia | `headingOrder` calcula el nivel por **profundidad en el árbol** de los niveles escritos (H2 → H4 pasa a H3), cambia la etiqueta de apertura y la de cierre y deja el nivel escrito en `data-vl="4"`; el CSS de cada aspecto duplica sus reglas de `h4` para `[data-vl="4"]` (con `:where()` donde añadir una clase subiría la especificidad). **No se usa `aria-level`:** un rastreador y las auditorías SEO miran la etiqueta | `test-outline` (cada página: un H1, sin saltos) y `compare-styles.mjs` (estilo calculado de cada encabezado antes y después, 3 aspectos, 1280 y 390 px) |
| H1 del listado del blog fijo y tarjetas H2 | El H1 del listado no depende de la última entrada (antes era su título y cambiaba con cada publicación); las tarjetas son H2 | `test-outline` |
| Cada título y cada meta descripción en su idioma | Un idioma sin descripción propia cae al castellano (o, si la web original traía otro idioma, a ese: la alemana de una categoría estaba en neerlandés). `data/catalog/semantica.curated.json › rules › set: {"seo.description": …}` la completa (solo metadatos, no cambia el texto visible) | `test-outline`: ninguna categoría en inglés, francés o alemán queda con la meta en castellano, y cada meta coincide con su regla |
| Una página, una consulta | Dos páginas con el mismo nombre compiten por la misma búsqueda: la categoría y la ficha «Estabilizadores de tensión» (la ficha pasó a «Estabilizadores y variadores de tensión», con una segunda palabra clave); lo mismo con tres URL de «Reóstatos y potenciómetros bobinados» (se dividirán, pendiente) | Revisión manual de H1 y `title` repetidos entre páginas |
| `canonical` y `hreflang` | Canónica propia; hreflang solo de los idiomas con traducción de esa página, más `x-default` | `seo_check.py` (recíproco, propio, destino) |
| Open Graph y Twitter | `og:title/description/image/url/locale`; imagen o logotipo de respaldo | `seo_check.py` |
| Datos estructurados | Un `@graph` JSON-LD por página: Organization, WebSite, WebPage/CollectionPage/ContactPage, BreadcrumbList, Product (**sin `offers`**), ItemList, BlogPosting. Solo datos que existen en el origen: sin precios inventados, reseñas ni valoraciones | `seo_check.py` (un bloque, tipos requeridos, `@id` únicos) |
| Sitemap | Todas las páginas indexables, con `xhtml:link` hreflang y `x-default` e `image:image` con *caption* | `seo_check.py` (faltas y sobras) |
| `llms.txt` y `llms-full.txt` | Cabecera de marca y, por idioma, páginas clave, productos y entradas; el completo trae el texto íntegro | `seo_check.py` (empieza por `#`) |
| `robots.txt` | Producción: `Allow /`, `Disallow /admin/ /api/`, `Sitemap:`. Pruebas: `Disallow: /` | `package_cpanel.py` y `qa-apache` |
| Entorno de pruebas fuera del índice | Presupuesto, 404, `/admin/` y todo `--staging`: `<meta robots noindex,nofollow>`, cabecera `X-Robots-Tag: noindex, nofollow, noarchive`, cinta visible, sin sitemap ni Google | `package_cpanel.py::verify`, `qa-apache` |
| Servidor | `.htaccess` generado: HTTPS, host único, 301 de URLs antiguas, URLs limpias, 410 a los sondeos de WordPress | `qa-apache.mjs` con Apache real |
| Sitemap sin repetidas | Cada página se anota **una sola vez** en el registro: una página que se vuelve a generar (la política de cookies propia sustituye a la de WordPress) sustituye la entrada anterior. Antes salían 4 URL repetidas | `verify-production.mjs` [SITEMAP]: 0 repetidas y **todas** responden 200 |
| Los rastreadores ven lo mismo que una persona | La detección de idioma no redirige a rastreadores (6, `IS_BOT`). Googlebot **renderiza en inglés**: con una redirección por JavaScript veía el contenido inglés bajo la URL en castellano | `qa-lang` 4b; `verify-production.mjs` [IDIOMA] (Googlebot con navegador en inglés se queda en cada URL) |
| Search Console | La verificación de la propiedad (archivo `googleXXXX.html` o etiqueta meta) va **en la compilación**, `site/google.config.json › searchConsole`; no se puede cambiar desde el panel. El paquete la crea en cada versión | `qa-google.mjs` (el archivo sale con el contenido exacto que exige Google) |

**Search Console en la práctica (lecciones del lanzamiento).** (1) La web que se sustituye ya tiene la propiedad verificada, normalmente con un archivo en la raíz: hay que **conservarlo** al apartar el WordPress y llevarlo a la compilación (de lo contrario depende de que sobreviva en el servidor). (2) Los sitemaps del plugin viejo (`/sitemap_index.xml`, `/page-sitemap.xml`, `/en/sitemap_index.xml`…) dejan de existir: se **eliminan** en Search Console y se envía el nuevo `/sitemap.xml`; los errores que salen mientras tanto vienen de lecturas anteriores al cambio y no afectan al posicionamiento. (3) «Fragmentos de productos» marca como **error** (`Debe especificarse "offers", "review" o "aggregateRating"`) cada ficha con `Product` sin precio ni reseñas: es de elegibilidad, no penaliza, y no se puede cumplir sin publicar precios o reseñas reales (decisión del proyecto: no inventarlos). (4) Una caché del servidor puede seguir sirviendo unas horas un sitemap viejo con una URL exacta.

**Qué se audita en el esquema antes del lanzamiento** (la auditoría de Torivac recorrió las 546 páginas y salió con esta lista; detalle de lo que se decidió en `docs/ESQUEMA-DE-ENCABEZADOS.md`): H1 único por página; H1 repetidos entre páginas; el H1 del listado del blog; H2 que repiten el H1; saltos de nivel (cuántos en fichas, categorías, blog); texto de relleno visible («Columna izquierda»); títulos de piezas de interfaz contados como encabezados (el cajón y el menú, en **todas** las páginas); párrafos en negrita que hacen de título (en Torivac: 24 fichas, **no se convirtieron** por decisión del cliente); encabezados muy largos; categorías con poco texto; llamadas a la acción con H2 repetido (103 páginas, con una errata); falta de datos de preguntas frecuentes. Lo que no se toca se **anota** (qué, por qué y quién lo decidió), para no volver a descubrirlo.

**Preguntas frecuentes (propuesta, sin construir).** Una hoja de cálculo con dos pestañas: «Preguntas» (id, pregunta y respuesta en cada idioma) y «Asignaciones» (a todos los productos, a una categoría con sus subcategorías, a productos concretos por referencia o URL, o por una regla automática según palabras del nombre o de la descripción), con prioridad, un máximo por ficha y variables (`{producto}`, `{categoria}`). Se aplica **al compilar**, como las fotos de producto, con un informe (qué preguntas tiene cada producto, cuáles se quedan sin asignar). Sale como sección con desplegables sin JavaScript, `FAQPage` en el JSON-LD y en `llms-full.txt`; si falta la traducción de una pregunta no se muestra en ese idioma. **Aviso:** desde 2023 Google solo enseña el desplegable de preguntas en el buscador para webs de gobierno y salud: el beneficio es para las respuestas de buscadores con IA y para el contenido de la ficha. Las respuestas con datos de la empresa (plazos, envíos, certificaciones, garantía) las aporta la empresa; no se inventan.

`scripts/seo_check.py <dist> --base=…` sale con código 1 si hay errores. **Errores:** idioma distinto de la ruta, H1 ≠ 1, `title` vacío, descripción ausente o basura, canónica distinta de la URL, hreflang roto, falta algún `og:*`, `<img>` sin `alt`, JSON-LD incompleto, enlace interno roto, sitemap con faltas o sobras. **Avisos:** `title` fuera de 10–65, descripción > 160, salto de nivel, más de 3 imágenes con `alt` vacío, sin migas, `title` duplicado.

## 8. Seguridad

La seguridad se diseñó en capas y se revisó con **dos auditorías independientes**. Estos son los controles que existen hoy, dónde viven y cómo se comprueban.

### 8.1 Navegador y servidor web

| Requisito | Cómo se implementa | Cómo se verifica |
|---|---|---|
| Cabeceras de seguridad | `nosniff`, `X-Frame-Options SAMEORIGIN`, `Referrer-Policy strict-origin-when-cross-origin`, `Permissions-Policy` sin cámara, micrófono, geolocalización ni pago, y `no-cache` en el HTML. Solo Apache (`mod_headers`), generado por `site/lib/hosting.mjs` | `scripts/qa-apache.mjs` con Apache real y PHP-FPM |
| CSP sin scripts en línea | `default-src 'self'`; `script-src 'self'` más `https://challenges.cloudflare.com` (CAPTCHA Turnstile, siempre presente) y, **solo si la compilación lleva el selector de aspecto** (por defecto en pruebas, no en producción), el *hash* de su único script en línea; `frame-ancestors 'self'`; `object-src 'none'`. Los identificadores de Google van en `<script type="application/json">`. **Ojo:** `style-src` sí lleva `'unsafe-inline'`. Con Google en el panel (modo *runtime*) y **solo en producción** (en las compilaciones `--staging` no abre nada) la CSP abre **siempre** los dominios de Analytics y de Ads (`site/lib/google.mjs::cspHosts`) para que nada activado después quede bloqueado; **un comodín `https://*.analytics.google.com` cubre los subdominios pero NO `analytics.google.com` a secas, que es donde GA4 envía los eventos**: hay que listar los dos (fallo real del 2 dic 2026, visto solo con un navegador real y el aviso aceptado) | `package_cpanel.py::check_csp` y `qa-package.mjs` (sin incumplimientos en consola) |
| HTTPS y host único | Redirección 301 a HTTPS, `www` ↔ sin `www` único, `Strict-Transport-Security` de 1 año en producción (300 s en pruebas), sin `includeSubDomains` ni `preload` | `qa-apache.mjs` (sin bucle tras un proxy) |
| CORS por lista | Mismo origen, sin `Origin` o `allowed_origins`; nunca `*`. Un origen ajeno recibe 403. Métodos `GET,POST,PUT,DELETE,OPTIONS` | Pruebas de PHP y del Worker; `qa-package.mjs` |
| Rutas sensibles cerradas | `api/.htaccess` solo deja pasar `index.php` y `page.php`; ocultos, `*.md`, `*.py`, `*.log` denegados; `Options -Indexes` | `qa-apache.mjs` (config, storage, copias → 401/403/404) |
| Sondeos de WordPress | `RedirectMatch 410` a `wp-login.php`, `xmlrpc.php`, `wp-admin/…`, `wp-content/plugins/…` sin llegar a PHP | `package_cpanel.py::check_wp_probes` (9 rutas cortadas, 11 legítimas intactas) |
| Caché sin versiones viejas | CSS y JS con `?v=<huella SHA-256 de 10 caracteres>`; el HTML `no-cache`; fuentes e imágenes 1 año | `package_cpanel.py::check_versions`, `scripts/qa-update.mjs` |
| Cookies y medición | Consent Mode v2 «básico»: todo `denied` por defecto, nada de Google se descarga hasta aceptar; «Rechazar» y «Aceptar» con el mismo peso; sin aviso en `?embed=1` | `scripts/qa-google.mjs` (con `--real` contra Google), `check_google` |

### 8.2 Acceso y sesiones

| Requisito | Cómo se implementa | Cómo se verifica |
|---|---|---|
| Sesión firmada y revocable | Token `base64url(payload).base64url(HMAC-SHA256)` con `sub`, `iat`, `exp` (24 h) y `sid`. El **rol no va en el token**; `sid` ata la sesión al registro (borrar y recrear no la resucita); *logout* invalida todos los tokens anteriores; comparación en tiempo constante | Pruebas `test_d4_*` (PHP) y «D4 · …» (Worker) |
| Secretos que fallan cerrados | `session_secret` ≥ 32 caracteres y sin «CAMBIA-ESTO» (si no, el acceso da 500 «Configuración insegura»); `admin_token` ≥ 32 y `cron_token` ≥ 24 (si no, quedan desactivados). `/api/health` solo lista **nombres** de claves con problemas | `test_d3_secret_minimum_lengths_fail_closed`; `qa-apache` |
| Contraseñas | PHP `password_hash` con *rehash* y un hash señuelo para igualar tiempos con usuarios inexistentes; Worker PBKDF2-SHA256 de 100.000 iteraciones. Política en altas y cambios: ≥ 12 y ≤ 1000 caracteres, sin la parte local del correo, sin empezar por palabras triviales, ≥ 5 caracteres distintos | `test_d3_password_policy_for_new_users` |
| Fuerza bruta | 5 fallos (visitante + cuenta) → bloqueo de **1 hora**; 15/h por visitante y 30/h por cuenta; mismo 429 exista o no el correo; una ráfaga paralela cuenta como un único bloqueo | `test_d3_login_limits_per_ip_and_per_account`; `qa-apache` («5 fallos → bloqueo de 1 hora») |
| Segundo factor por correo (solo PHP, solo managers) | Código de 6 cifras, 10 minutos, un uso, solo se guarda su HMAC; 5 intentos por código; dispositivo recordado 30 días con cookie `HttpOnly; SameSite=Strict` firmada; cuentas de confianza opcionales | `SecurityStepTest`; `scripts/qa-security-panel.mjs` (Chromium + Apache real) |
| Ataques repetidos | 3 bloqueos en 24 h → **un** correo al día y «protección reforzada» 7 días; desbloqueo desde el panel o con `tools/unlock.php` | `test_step_repeated_attacks_alert_once_and_require_a_code` |
| Registro de actividad | Un fichero por día, 2 MB, 180 días; nunca contraseñas ni códigos; el CSV neutraliza `= + - @`; solo managers | `test_step_audit_*`; `qa-security-panel` |
| Copias de seguridad | Semanal automática, 8 últimas, descarga con enlace firmado de 120 s; excluye límites, códigos, `config.php` y actividad; restaurar solo por línea de comandos | `test_step_backup_*`; `qa-apache` |
| IP real | `REMOTE_ADDR`; `X-Forwarded-For` solo si conecta un proxy de confianza; tras Cloudflare manda `CF-Connecting-IP`; IPv6 agrupada por /64 | `HostingTest::test_client_ip_behind_proxies`; `shared/ip-key.fixtures.json` |

### 8.3 Entrada y salida de datos

| Requisito | Cómo se implementa | Cómo se verifica |
|---|---|---|
| Formularios en texto plano | Contacto y pedido rechazan etiquetas, entidades, `javascript:`, plantillas, SQL, shell, rutas, ratio de símbolos > 0,2 y más de 2 enlaces. Límites: mensaje 1000, notas 500, empresa 120, nombre 80, teléfono 40, correo 254. **Una sola lógica** en `shared/plain-text.mjs`, portada a PHP | `scripts/test-plain-text.mjs`, `PlainTextTest` |
| Antispam | Campo señuelo `hp` y tiempo mínimo de relleno (1200 ms); con sesión no se exigen; CAPTCHA Turnstile opcional que falla cerrado | `SecurityOrdersTest`; `scripts/qa-captcha.mjs` |
| El servidor revalida todo | Precio recalculado con la hoja del servidor (ignora `price`, `unit` y `tier` del cuerpo salvo el equipo); referencias solo del catálogo; cantidad entera 1..1.000.000; ≤ 200 líneas; privacidad `true` | `test_order_flow_server_side_pricing`, `test_d7_prototype_names_are_not_valid_references` |
| Escapado de salida | Cada `admin-*.js` define `esc()`; el texto de personas va con `textContent`; solo el conversor del blog emite HTML, con lista cerrada de etiquetas y enlaces `https`/`http`/`mailto`/`tel` | `BlogMarkdownTest`, `scripts/test-blog-markdown.mjs` (20.000 entradas hostiles) |
| PDF adjunto | Base64 estricto, empieza por `%PDF-`, ≤ 4 MB; solo se valida la firma, no la estructura | `test_a1_pdf_is_validated_and_normalized` |
| Correo | La copia al cliente es texto fijo del servidor (4 idiomas), sin adjunto; topes por destinatario y por día; SMTP con certificado verificado y órdenes con saltos de línea rechazadas; los errores se tachan de claves | `test_a1_copy_to_customer_has_only_server_text_and_no_attachment`, `SmtpTest` |
| Errores y límites de entrada | Un 500 devuelve `{"ok":false,"error":"Error interno","id":"…"}` y el detalle va al registro; cuerpo máximo 6 MB; JSON ≤ 32 niveles; `.xlsx` ≤ 20 MB | `test_d6_*`; Worker «D6 · fuzz determinista: 800 peticiones» |
| Datos personales | Pedidos y mensajes caducan a **400 días**, actividad 180, histórico de precios 90; carpeta de datos fuera de la web; ficheros 0660 | `test_d10_*`, `qa-apache` |
| Secretos fuera del repo | `config.php` y `api/storage/` en `.gitignore`; `TORIVAC_<RUTA>` como variable de entorno; `wrangler secret put` en el Worker; escáner de 8 patrones | `python3 -I scripts/secret_scan.py` (primer paso de `qa-all.sh`) |
| Paquete con lista blanca | Dentro de `api/` solo entran `index.php`, `page.php`, `.htaccess`, `cron.php`, `config.sample.php`, `lib/*.php`, `tools/*.php` y JSON generados. Se prohíben `config.php`, pruebas, `storage`, precios y panel demo | `package_cpanel.py::verify`, `scripts/qa-package.mjs` |

### 8.4 Límites de uso

| Qué | Límite |
|---|---|
| Pedido por visitante | 8 cada 10 minutos; global 120 por hora |
| Contacto por visitante | 5 cada 10 minutos |
| Cliente con cuenta | 3 pedidos por ventana móvil de 24 horas |
| Copia de confirmación al cliente | 2 por destinatario y día; 150 al día en total |
| Reenviar un presupuesto (1 a 3 destinatarios) | 20 por hora y persona; 150 al día |
| Correo de prueba / IA de precios | 10 por hora / 15 cada 10 minutos, por usuario |
| Blog (solo PHP) | 600 guardados y 120 subidas por usuario y hora |

### 8.5 Límites conocidos de seguridad

- Las cabeceras y la CSP solo se generan como `.htaccess` (Apache/LiteSpeed). Con Cloudflare Pages o Worker no hay CSP (no verificado).
- `style-src 'unsafe-inline'`; HSTS sin `includeSubDomains`; sin COOP/CORP.
- El token de sesión vive en `sessionStorage`, no en una cookie `HttpOnly` (mitigado con CSP y escapado).
- El segundo factor es el correo (no TOTP ni *passkeys*); el bloqueo de una cuenta se puede provocar desde fuera (se arregla con «Desbloquear»).
- Las copias de seguridad están en el mismo servidor y llevan *hashes* de contraseñas y datos personales.
- `secret_scan.py` solo cubre 8 patrones y ficheros versionados (no Brevo, Turnstile ni contraseñas SMTP).
- Los topes por IP no frenan un ataque con muchas IP: conviene una regla de *Rate Limiting* de Cloudflare delante.
- **cPanel real sí está probado de principio a fin** (`grupotorivac.com`, 1 y 2 de diciembre de 2026, sección 13.6); Plesk real y el Worker en Cloudflare, no.
- **El `.htaccess` es frágil:** una sola línea mal pegada (una comilla de más) tumba toda la web con un 500, y también cualquier subdominio que viva dentro de `public_html` (hereda ese `.htaccess`). No se edita a mano en el servidor (sección 13.6).

## 9. Accesibilidad

**Objetivo: WCAG 2.1 nivel AA.** `scripts/qa-a11y.mjs` ejecuta axe-core con las etiquetas `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` y `best-practice`. No se cubre WCAG 2.2.

| Requisito | Cómo se implementa | Cómo se verifica |
|---|---|---|
| Contraste AA | Tokens con valores medidos: tinta `#100404` sobre fondo (16,5:1), cobre de texto `#8f4a0d` (4,8 a 6,0:1), gris `#5a524d` (5,5 a 6,9:1), cobre sobre oscuro `#f0a259` (9,6:1) | axe `color-contrast`: 0 reglas serious o critical |
| Foco visible | Anillo doble de 3 px en el aspecto principal; invertido sobre fondos oscuros | Solo `qa-shop` (tarjeta enfocada con Tab). **No hay prueba general de foco** |
| Enlace para saltar | `<a class="skip" href="#content">` el primero del `<body>`; `<main id="content" tabindex="-1">`; en 4 idiomas | Sin prueba específica (no verificado) |
| Marcas de región | `header`, `nav[aria-label]`, `main`, `footer`; cajón del presupuesto con `role=dialog aria-modal`; avisos como `role=region` con `aria-label` | axe (`region`, `landmark-*`) |
| Encabezados | Un solo `<h1>`; `headingOrder()` reordena los niveles por profundidad (sin saltos) y conserva el aspecto con `data-vl`; el cajón del presupuesto y el menú flotante ya no son encabezados; las tarjetas del blog son H2; el H1 del blog es fijo; los artículos no repiten su título como H2 | `seo_check.py` |
| Imágenes | Decorativas con `alt=""`; iconos ≤ 160 px con `alt=""`; logotipo con `alt` | `seo_check.py` (todo `<img>` con `alt`); aviso `noname` de `qa-ux` |
| Formularios | `<label>` envolvente o `label[for]`; `autocomplete`; validación propia con `aria-invalid` y `aria-describedby` que enfoca el primer campo inválido; resultado en `role=status` con foco | `qa-a11y` analiza contacto y presupuesto **en estado de error**, en 4 idiomas y a 1440 y 390 px |
| Teclado | Escape cierra cajón, filtros y panel Original; cajón del presupuesto con trampa de foco, retorno del foco y, **cerrado, `visibility:hidden` (no basta `aria-hidden` ni `transform`: un cajón fuera de pantalla sigue siendo tabulable)**; botones de árbol con `aria-expanded` | `qa-theme`, `qa-shop`, `qa-lang`, `qa-art`, `qa-google` |
| Anuncios | `role=status` y `aria-live=polite` en toasts, contador de la tienda y resultado del envío | Indirecto (axe); sin prueba del texto anunciado |
| Movimiento reducido | Global en `base.css`: animaciones y transiciones casi nulas con `prefers-reduced-motion` | `scripts/qa-art.mjs` con `reducedMotion:'reduce'` |
| Idioma | `<html lang>` = idioma de la ruta; enlaces del selector con `lang`, `hreflang` y `aria-current` | `seo_check.py` (`html-lang` es error), `qa-lang` |
| Zonas con desplazamiento | `.tbl-wrap` con `tabindex=0 role=region aria-label` | axe (`scrollable-region-focusable`) |
| Sin JavaScript | Los controles solo-JS nacen `hidden`; la tienda lista todas las tarjetas con enlace | `qa-theme` y `qa-shop` con JavaScript desactivado |
| Zoom | `width=device-width,initial-scale=1` sin `maximum-scale`; tamaños en `rem` | Ninguna prueba: revisar a mano |

**Límites reales de accesibilidad** (leídos en el código, sin prueba que los cubra):

- El foco del aspecto Clásico es ámbar sobre claro: ≈ 1,6:1, por debajo del 3:1 de SC 1.4.11. axe no mide indicadores de foco.
- El cajón de filtros móvil no mueve el foco, no tiene `aria-expanded` ni trampa de foco; cerrado sigue siendo tabulable.
- El menú móvil lleva `aria-expanded`, pero Escape no lo cierra.
- El botón «subir» ignora `prefers-reduced-motion`.
- `aria-label="breadcrumb"` está fijo en inglés en los cuatro idiomas.
- Los fragmentos en español dentro de páginas traducidas no llevan `lang`.
- Los objetivos táctiles de `.btn.sm`, `.qty button`, `.icon-btn` y `.lang a` miden entre 30 y 38 px, menos de 44.
- El panel `/admin/` está **excluido** de `qa-a11y`; solo tiene axe en blog, seguridad, captcha y cookies.

**Revisión manual obligatoria** (ninguna prueba la cubre): foco visible con Tab en cada aspecto, zoom del 200 % y reflujo a 320 px, un lector de pantalla recorriendo el enlace de salto, el menú, el cajón y un formulario con error, objetivos táctiles en un móvil real, y el contraste de cualquier color nuevo.

## 10. Adaptabilidad y rendimiento

### 10.1 Adaptabilidad (responsive)

El enfoque es **desktop-first con `max-width`** (no *mobile-first*). Los componentes son fluidos: rejillas `repeat(auto-fill,minmax(236px|250px|300px,1fr))`, `clamp()` en títulos y `.container{width:min(100% - 2*s-5, 1240px)}`.

| Rango (px) | Qué cambia |
|---|---|
| ≤ 1340 | El menú pasa a botón «☰ Menú» (1341 a 1440, menú compacto) |
| ≤ 980 | Cajón de filtros, tiles de 2 columnas, presupuesto en 1 columna |
| ≤ 900 / ≤ 860 | Ficha de producto en 1 columna; paneles de contenido en 1 columna |
| ≤ 760 | La tabla de modelos pasa a **tarjetas** (`td::before{content:attr(data-label)}`), con `role` explícitos |
| ≤ 640 | Botón flotante del presupuesto solo icono más contador |
| ≤ 520 / ≤ 400 | Tiles pequeños; cabecera compacta |
| Panel | ≤ 860 shell de 1 columna; ≤ 1100 editor del blog |

- **Menú móvil:** el selector de idioma se queda siempre en la barra. El cajón del presupuesto mide `min(100vw,440px)`.
- **Tablas largas:** `.tbl-wrap{overflow-x:auto}`; en ≥ 761 px la primera y la última columna quedan fijas.
- **Imágenes:** 612 archivos `.webp`, `loading=lazy`, `decoding=async`, `width` y `height`. **No hay `srcset`** (una sola resolución más miniatura): mejora pendiente.
- **Palabras largas (alemán):** `hyphens:auto` y `overflow-wrap`.

| Qué se prueba | Dónde |
|---|---|
| 15 páginas × 5 anchos (390, 768, 1024, 1240, 1440) × 3 aspectos, sin desborde horizontal | `scripts/qa-theme.mjs` |
| Todas las páginas a 1440 y 390 px: sin peticiones externas, sin desborde, sin imágenes rotas ni deformadas, sin restos de código, sin errores de consola, sin identificadores duplicados | `scripts/qa-ux.mjs` (escritorio y `--mobile`) |
| Menú en 1241, 1300, 1341, 1366, 1400 y 1440 × 4 idiomas × 3 aspectos | `scripts/qa-shop.mjs` |
| Panel a 390 px en usuarios, actividad y ajustes | `scripts/qa-security-panel.mjs` |

### 10.2 Rendimiento

| Requisito | Cómo se implementa | Cómo se verifica |
|---|---|---|
| LCP | Precarga de la foto de la portada (`fetchpriority=high`), un único `.webp`; el segundo aspecto no la vuelve a pedir | `scripts/perf.mjs`: falla si el LCP > 2500 ms en móvil (390 px, CPU ×4, 1,6 Mbps, 150 ms) |
| Fuentes | Autoalojadas (woff2 con licencia OFL), `font-display:swap`, `unicode-range`, precarga de las de la primera pantalla; sin servicios externos | `qa-theme` (fuentes, foto única) |
| CSS | Una hoja con `@layer`; en producción se minifica y solo lleva las capas del aspecto elegido | `qa-theme` |
| JavaScript | Vanilla, sin framework. jsPDF y SheetJS solo se cargan en `/presupuesto/` | `perf.mjs` |
| Caché | Huella de contenido en CSS y JS; `.htaccess` con compresión y caché | `qa-update.mjs`, `qa-apache.mjs` |

**Resultado guardado (6 de noviembre, 8 páginas):** LCP de 1084 a 2072 ms, 266 a 465 KB y 12 a 22 peticiones. **Límites:** el CLS llega a 0,10 en la portada inglesa y 0,14 en `/presupuesto/` y **ninguna prueba lo vigila**; `catalog.js` pesa 376 KB y se carga en todas las páginas; los *scripts* son síncronos al final del `<body>`.
## 11. Paneles internos de gestión

El panel vive en `/admin/` (siempre `noindex`). `admin-live.js` es el panel con servidor; `admin.js` es solo la demo y no se publica en producción.

### 11.1 Roles

Los roles los decide **solo el servidor**, que los relee en cada petición. El JavaScript del navegador solo elige qué menús pintar.

| Rol (API) | Etiqueta | Quién es | Qué hace |
|---|---|---|---|
| `manager` | Manager | Equipo técnico | Todo: resumen, presupuestos recibidos, clientes, mensajes, precios (hoja, Excel, IA, categorías), propuestas, contenido, blog, usuarios, actividad, estadísticas y ajustes |
| `client` | **Propietario** | El dueño de la web | Nuevo presupuesto; todos los presupuestos recibidos (ver, editar, reenviar, PDF, sin IP ni error de correo); clientes; **precios: categorías, precio de cada producto, subir el Excel y «Actualizar ahora»**; lista de precios; estadísticas. Sin ajustes, Google, usuarios del equipo, copias ni IA de precios |
| `customer` | Cliente | Comprador con cuenta | Solo lectura: nuevo presupuesto (3 al día), sus presupuestos en versión reducida, y la lista con **su** categoría de precio. Nunca ve el nombre de su categoría |
| `reviewer` | **Comercial · Revisor** | La persona que es a la vez comercial y traductora (una sola cuenta, creada desde *Usuarios*) | **Presupuestos recibidos** y **Mensajes** (solo lectura, sin IP) y «Contenido nuevo»: ve los borradores, propone cambios, acepta o descarta propuestas y **aprueba** (castellano como «comercial», idiomas como «traductor»). No edita ni reenvía presupuestos ni borra mensajes; el servidor le niega precios, clientes, usuarios y ajustes (403). «Contenido nuevo» solo existe en el servidor PHP; el Worker crea la cuenta y responde 501 a esa sección |
| (sin sesión) | Visitante | Cualquiera | Precios «Consultar», aproximados (≈) o de la categoría Normal, según un ajuste |

**Lección de nombres:** `client` se entendió al principio como «comprador» y era el dueño. Hoy se llama «Propietario» en la interfaz y se mantiene `client` en el API. Definir los roles y qué ve cada uno antes de construir.

### 11.2 Vistas

Vistas del `manager` (13): `resumen`, `recibidos`, `clientes`, `mensajes`, `precios`, `propuestas`, `contenido`, `nuevo`, `blog`, `usuarios`, `actividad`, `estadisticas` y `ajustes`. El Propietario (7): `presupuestador`, `recibidos`, `clientes`, `mensajes`, `precios`, `lista`, `estadisticas`. El Revisor (3): `recibidos`, `mensajes`, `nuevo`. El Cliente (3): `presupuestador`, `recibidos` (los suyos), `lista`. Detalle de las del `manager` (13):

`resumen` · `recibidos` (lista, búsqueda, filtros, detalle, edición con control de revisión, PDF en el idioma del pedido, reenvío a 3 destinatarios) · `clientes` (alta, categoría, contraseña, baja) · `mensajes` · `precios` (estado, «Actualizar ahora», subida de Excel o CSV con vista previa, instrucción a la IA, porcentajes de categorías, precio a visitantes, editor por producto) · `propuestas` (editar, probar en la página real, aplicar) · `contenido` (cobertura de traducción) · `nuevo` (Contenido nuevo: borradores, propuestas, aprobar) · `blog` (editor con vista previa, SEO, imágenes, programar, traducciones) · `usuarios` · `actividad` · `estadisticas` (solo estructura, sin cifras inventadas) · `ajustes` (cuenta, copias, correo, Google, diagnóstico).

Las otras dos vistas no son del `manager`: `lista` (precios de solo lectura, del Propietario y del Cliente) y `presupuestador` (la página del presupuesto incrustada con `?embed=1`, del Propietario y del Cliente).

### 11.3 Contrato de módulos y cómo añadir una vista

El patrón real, paso a paso:

1. Crear `site/assets/js/admin-<x>.js` como IIFE con `'use strict'` y cabecera `/** [ADMIN-X] … */`, que exponga `window.TV.AdminX = { view(ctx, arg) → Promise<string>, bind(root, ctx) }`.
2. El HTML lleva una raíz marcada `data-xx-root` y **todo** pasa por `esc()`.
3. `bind` engancha eventos delegados en `root` y **una sola vez** (patrón `bound === root`).
4. En `admin-live.js`: entrada en `NAV` por rol, `V.<id> = (s, arg) => TV.AdminX.view(PCTX, arg || '')` y, en `bind()`, la llamada a `TV.AdminX.bind`.
5. Añadir el `<script>` a la lista de `admin/index.html` en `site/build.mjs`.
6. Añadir las rutas en **los dos** backends (`Router.php` y `workers/api/src/index.js`) con la comprobación de rol en el servidor.
7. Pruebas: PHP, Worker y una sección en `scripts/qa-admin-live.mjs` (y con `--php`).
8. Documento de contrato y `gen_code_index.py`.

El contexto `ctx = { http(method, path, body), toast(msg), when(iso) }` más, según el módulo, `adminData()`, `session()`, `render()` y `relogin(msg)`. `http` **nunca rechaza**: devuelve `{ok:false, …}`, y un 401 cierra la sesión. El enrutador descarta las respuestas de vistas ya abandonadas (`renderSeq`).

### 11.4 Reglas de seguridad de los paneles

1. **Solo el servidor decide el rol** y lo relee en cada petición; borrar un usuario anula su sesión; un rol que llama a lo ajeno recibe 403 o 404.
2. **Escapar todo** lo que viene del API o de personas.
3. El servidor **revalida todo** (reprecia los pedidos, valida texto plano, ignora `price` y `tier` del cliente).
4. Los datos internos (propuestas, cobertura) solo llegan a managers, por `GET /api/admin/data`. Los **mensajes** de contacto van aparte, por `GET /api/messages`: el `manager` los ve completos; el Propietario y el Comercial (Revisor) los ven **en solo lectura y sin IP** (borrar, solo `manager` y Propietario).
5. Los secretos jamás llegan al navegador; viven en `api/config.php`.
6. El token solo se manda dentro del iframe del panel (`?embed=1`); **fuera del panel la web pública nunca manda el token**.
7. **Dentro del panel no se cambia de idioma ni se guarda nada de idioma.** Fallo real de Torivac: un cliente con el navegador en inglés veía dentro del panel la web completa y perdía la sesión, porque la detección de idioma redirigía el iframe. Se corrigió y tiene prueba (`qa-customers.mjs`, bloque 5b).

### 11.5 Lo que NO está hecho

La sesión 21 (ajustes de correo, precios, IA y secretos cifrados desde el panel; métricas de Search Console y GA4; un comando de publicación) está **planificada, no implementada**. Solo se hizo la configuración de Google desde el panel. Blog, contenido nuevo, código por correo, actividad y copias existen **solo en el API PHP**. En el Worker, `/api/blog` y `/api/newcontent` responden **501** con un mensaje claro y el resto (código por correo, actividad, copias, desbloqueo, cambio de contraseña) simplemente no existen (404). El `/api/health` del PHP publica `features` (`blog`, `activity`, `backups`, `newcontent`, `two_step`, `turnstile`), pero **hoy solo el CAPTCHA (`captcha.js`) las lee**: el panel no oculta vistas según `features` (mejora pendiente).

## 12. Backend: contrato, paridad y configuración

### 12.1 Un contrato, dos implementaciones

- **Contratos escritos** en `docs/`: `PRECIOS-Y-CLIENTES.md`, `PRESUPUESTOS-RECIBIDOS.md` y `GOOGLE.md §11`. Cada uno lista rutas, errores, orden de comprobaciones y pruebas obligatorias; los dos primeros cierran con una sección de **«Decisiones de implementación (iguales en PHP y Worker)»** (`GOOGLE.md` no la tiene).
- **Paridad:** (a) código común en `shared/` con casos compartidos que cargan las dos implementaciones (`plain-text`, `price-sheet`, `xlsx`, `blog-markdown`, `ip-key`); (b) los **mismos guiones de navegador** contra los dos servidores, con `scripts/lib/backends.mjs` (Worker en memoria o `--php` con `php -S`); (c) pruebas que comparan JavaScript con PHP.
- **Divergencias reales:** el Worker no tiene código por correo, actividad, copias, `POST /auth/password` ni desbloqueo (404), y el blog y el contenido nuevo responden 501; el número de pedido es `TV-AAAAMMDD-NNNN-XXX` en el Worker y `TV-AAAAMMDD-NNNN` en PHP.
- **Almacén:** PHP guarda JSON en `<datos>/kv/` con escritura atómica y bloqueo; el Worker usa KV (no atómico, así que los topes son de mejor esfuerzo).

**Añadir una ruta nueva:** (1) contrato en `docs/`; (2) lógica reutilizable a `shared/` con casos; (3) Worker: módulo y rama en `route()` tras `identify()` y `requireRole`; (4) PHP: clase en `lib/` y rama en `Router::route()` en el mismo orden; (5) si la hace un manager y debe quedar anotada, `Audit::describe()` y `Audit::LABELS`; (6) pruebas con **matriz de roles** (anónimo 401, cliente 403) y límites; (7) `qa-*.mjs` con y sin `--php`; (8) cabecera, descripciones y `qa-all.sh`; (9) si es solo PHP, anunciarlo en `features` de `/api/health` (y, si se quiere que el panel oculte la vista en el Worker, hacer que el panel lea `features`: hoy no lo hace).

### 12.2 Precios y categorías de cliente (el módulo que más cambió)

- El precio de la hoja es el **VIP** (base). Las categorías VIP +5, VIP +10 y Normal suman un porcentaje **global** (de fábrica 5, 10 y 15; editable).
- `GET /api/prices` **varía según quien llama**: el equipo ve el VIP con marcas; el cliente, su categoría; el visitante, «Consultar», aproximado o Normal.
- Un precio editado a mano queda marcado **manual** y la hoja no lo pisa; «Volver a la hoja» lo suelta.
- La hoja nueva se rechaza si retira más de la mitad de las referencias, salvo confirmación expresa.
- **Permisos de la hoja:** subir el Excel (con vista previa) y «Actualizar ahora» los pueden usar `manager` y `client`; la IA de precios, solo el `manager`.
- **Política de precios:** se construyó pública y el cliente pidió no enseñar precios exactos. Preguntarlo al principio (sección 18).

### 12.3 Claves de configuración

PHP: `backend-php/api/config.php` (copia de `config.sample.php`, permisos 640). Cualquier clave puede darse como variable de entorno `TORIVAC_<RUTA_CON_GUIONES_BAJOS>`. Worker: `wrangler.toml` y `wrangler secret put`.

| Clave | Para qué | Defecto | Secreto |
|---|---|---|---|
| `storage_dir` | Carpeta de datos (fuera de la web) | `~/torivac-datos` o `api/storage` | no |
| `session_secret` | Firma sesiones, códigos y enlaces (≥ 32) | ejemplo «CAMBIA-ESTO» (nadie entra) | **sí** |
| `admin_token` | Token maestro = manager (≥ 32); vaciar tras crear el primero | vacío (apagado) | **sí** |
| `allowed_origins` | Orígenes CORS extra | vacío | no |
| `trusted_proxies` | Proxies cuyo `X-Forwarded-For` se acepta | vacío | no |
| `order_to`, `order_from` | Destinatarios de pedidos y mensajes; remitente | de la marca | no |
| `mail.driver` | `smtp`, `brevo`, `resend`, `mail`, `file` o `none` | `none` | no |
| `mail.smtp.*`, `mail.brevo_api_key`, `mail.resend_api_key` | Credenciales de correo | vacío | **sí** |
| `form_min_fill_ms` | Tiempo mínimo de relleno | 1200 (0 = apagado) | no |
| `prices.*` | Origen de la hoja de Drive, decimales | rango `Precios!A:O`, 4 decimales | cuenta de servicio **sí** |
| `ai.anthropic_api_key`, `ai.model` | IA que propone cambios de precio | apagada | clave **sí** |
| `two_step.*` | Código por correo (solo PHP) | activado, 30 días | no |
| `backup.*` | Copia semanal (solo PHP) | activada | no |
| `turnstile_sitekey`, `turnstile_secret` | CAPTCHA (las dos o ninguna) | apagado | secreto **sí** |
| `cron_token` | Habilita `GET /api/cron?token=` (≥ 24) | vacío | **sí** |
| `order_copy`, `order_copy_daily_max` | Copia al cliente | `capped`, 150 | no |
| `orders_per_hour_max`, `customer_orders_per_day`, `order_send_daily_max` | Topes de la sección 8.4 | 120, 3, 150 | no |

## 13. Despliegue y entrega

### 13.1 Pasos comunes (cPanel y Plesk)

1. Subdominio con HTTPS.
2. PHP ≥ 8.1 (probado 8.3; mínimo 7.4) con `curl`, `mbstring`, `openssl`, `json`, `zlib`; `post_max_size` ≥ 8 MB.
3. `python3 -I scripts/package_cpanel.py --base=https://… [--staging] [--theme=…]` genera el `.zip` verificado. **El `--base` es el host que ya usa la web actual, con o sin `www`** (el `.htaccess` fija ese host como único y redirige el otro: en Torivac, sin `www`). En un equipo o contenedor nuevo, antes: `python3 -I scripts/restore_pdfs.py --from=<URL o carpeta con los PDF>` (`data/raw/pdf` no está en git; la fuente puede ser el `assets/pdf/` del subdominio de pruebas publicado o un `wp-content/uploads` copiado; comprueba el sha256 de cada PDF y solo exige los de hasta 14 MB).
4. Subir y extraer **encima** (nunca vaciar la carpeta).
5. Carpeta de datos **fuera de la web**.
6. Crear `api/config.php` (permisos 640).
7. Primer manager: con terminal, `php api/tools/create-user.php correo "Nombre" manager "contraseña"`; sin terminal, `admin_token` en `config.php`, una llamada `POST /api/users` y **vaciar el `admin_token`**. Después marcar la cuenta del dueño como «de confianza».
8. Correo: SMTP del buzón recomendado; probar en *Ajustes → Correo → Enviar correo de prueba*. SPF y DKIM son obligatorios para no ir a spam.
9. Cron diario de precios y limpieza (`php api/cron.php` a las 03:00).
10. Comprobar: `/api/health`, *Ajustes → Diagnóstico*, las cabeceras con `curl -sI` y un pedido de prueba.

### 13.2 Particularidades de cada hosting

- **Plesk:** *Run PHP as = FPM application served by Apache* y desmarcar *Serve static files directly by nginx*; si no, el `.htaccess` (CSP, `noindex`, caché) **no se aplica**. No usar *Password-Protected Directories*. Si ModSecurity devuelve 403 o 406 en pedidos con PDF, pasar a *Detection only* o poner una excepción para `/api/`.
- **cPanel:** AutoSSL, MultiPHP Manager, datos en `/home/CUENTA/torivac-datos` (**ojo: algunos cPanel usan `/home2/CUENTA/`**; copiar la ruta que enseña el Administrador de archivos), *Trabajos de Cron*, *Entregabilidad de correo* para SPF y DKIM. Lo que se vio en el cPanel real de Torivac (no está en la documentación del hosting):
  - **nginx delante de Apache** (Engintron, cabecera `x-server-powered-by`). Un cambio de cabeceras en el `.htaccess` puede tardar **varios minutos** en verse, y el hosting corta por su cuenta algunas rutas (`/xmlrpc.php` responde 301 a `127.0.0.1`, antes de que llegue la regla del `.htaccess`).
  - **`mod_pagespeed`** minifica el JavaScript y lo renombra (`app.js,qv=<huella>.pagespeed.jm.<hash>.js`): para saber qué versión corre, comparar la **huella `?v=`/`qv=`**, no los bytes del archivo.
  - **Los subdominios cuya carpeta está dentro de `public_html` heredan el `.htaccess` del dominio principal** (CSP, HSTS, reglas de WordPress). Un WordPress en un subdominio así se rompe con una CSP estricta: sacar su carpeta de `public_html` y cambiar su *Document Root* en *Dominios*.
  - **Certificado de un subdominio nuevo:** puede servirse el del servidor (error de nombre en el navegador) aunque en cPanel figure instalado el correcto; es del hosting (nginx), no de la web, y se arregla con una incidencia a soporte con el dominio y el resultado de un análisis SSL.
  - **El Administrador de archivos oculta los ficheros que empiezan por punto** (`.htaccess`, `.well-known`): activar *Mostrar archivos ocultos* antes de mover o borrar nada.
- **Cloudflare (Worker):** `wrangler kv namespace create`, `wrangler secret put …`, `wrangler deploy`, compilar la web con `TORIVAC_API=https://<worker>`, `workers_dev=false` con dominio propio y una regla de *Rate Limiting* sobre `/api/auth/login` y `/api/order`. No hay CSP en este despliegue.

### 13.3 Qué verifica el paquete antes de crear el `.zip`

Si algo falla, **no hay `.zip`**: 31 ficheros obligatorios presentes; nada fuera de la lista blanca ni prohibido; patrones de claves sobre todo el texto; `prices.js` sin precios ni modo demo; el catálogo apunta al API propio; sin `127.0.0.1` ni `localhost` en producción; `robots` y `noindex` coherentes con `--staging`; `/api` reescrito; huella `?v=` de CSS y JS; CSP; Google coherente con el modo; sondeos de WordPress cortados; `build.json` coincide con base, modo, aspecto y versión; **los PDF técnicos de hasta 14 MB que lista `data/raw/manifest.json` están dentro de `assets/pdf/`** (error en producción, aviso en pruebas: sin ellos las fichas enlazan a las URL del WordPress que se retira y dan 404) y se **avisa** de los que pesan más de 14 MB y siguen en su URL original; `php -l` de cada PHP; en producción, además, `seo_check.py`. El zip es determinista (fechas fijas) y se acompaña de su SHA-256.

### 13.4 Actualizar sin romper

Pruebas en verde → paquete de pruebas → subir y extraer encima → lista corta de comprobación → **copia de seguridad** (*Crear copia ahora* o `php api/tools/backup.php`) y guardar `config.php` y el `.zip` anterior → paquete de producción **del mismo commit** → extraer → comprobar. **Vuelta atrás = extraer el `.zip` anterior.** No se tocan `api/config.php`, la carpeta de datos ni `.well-known/`; el `.htaccess` se regenera entero (se pierde cualquier `Require ip` manual). **Sobre un WordPress existente no se extrae sin más ni se borra nada:** seguir la sección 13.6. Si el `.htaccess` del servidor tiene retoques, o simplemente se quiere tocar lo mínimo, usar el **actualizador** (13.7), que compara paquete con paquete, no con el servidor.

### 13.5 Carpeta de entrega

`entrega/` reúne el demo (`torivac-demo.zip`, doble clic), el paquete verificado, las guías (`DESPLIEGUE-*`, `ACTUALIZAR-SIN-ROMPER`, `SEGURIDAD`, `CORREO`, `GOOGLE`, `TEXTOS-DE-INTERFAZ`), un `config.php` de ejemplo, capturas, comparativas y **los instructivos en PDF** (clientes en inglés y español; propietarios en español). `ENTREGA-DEMO.md` lleva la tabla **real frente a simulado**, «qué se hizo distinto» y «decisiones pendientes».

### 13.6 Puesta en producción sobre un WordPress existente (runbook real, 1 y 2 de diciembre de 2026)

Escenario: cPanel; la web actual es un WordPress (con WPML y WooCommerce) en la raíz del dominio; hay una web de pruebas en un subdominio con el **mismo paquete**, y los datos y el correo ya están probados. Es el orden que funcionó, con lo que falló y cómo se evita.

**A. Antes del día**

1. Pruebas en el subdominio (`--staging`) y el paquete de producción listo, **del mismo commit**. La carpeta de datos es fuera de la web y, con `storage_dir` vacío, **la misma** para pruebas y producción de la misma cuenta: usuarios, precios y ajustes de Google se comparten, y `api/config.php` se copia tal cual (`allowed_origins` y `storage_dir` van vacíos). **Eso incluye lo que se probó:** pedidos y mensajes de prueba, entradas del blog y usuarios de prueba aparecen en producción. Se decide antes: o `storage_dir` distinto en cada `config.php` (los datos de pruebas no pasan), o se revisan y se borran desde el panel el día del lanzamiento (y las entradas de blog de pruebas, o se dejan si son las definitivas).
2. Inventario de lo que hace el WordPress y no se puede perder:
   - **Medición.** El contenedor de Tag Manager es público (`https://www.googletagmanager.com/gtm.js?id=GTM-…` trae etiquetas, disparadores y variables): de ahí salen los IDs de Analytics y de Ads y qué eventos manda. En Google Ads, capturas de *Objetivos → Conversiones* (¿importadas de GA4 o por etiqueta? ¿cuál es la principal?) y de *Herramientas → Datos y vinculación* (propiedad de GA4 vinculada).
   - **Search Console:** el archivo o la etiqueta de verificación.
   - **URL:** el sitemap y lo indexado (la web nueva conserva las rutas).
   - **`wp-content/uploads`:** PDF y fotos que otros enlazan.
   - **La tienda WooCommerce:** la web nueva pide presupuesto y no cobra; decidir **antes** adónde va la tienda (un subdominio o se descarta).
   - **El `.htaccess` y las reglas del hosting** (bots, redirecciones) y `.well-known/` (certificados).

**B. El día**

1. **Copia de seguridad completa** del hosting, con la base de datos. Es la vuelta atrás.
2. **Apartar el WordPress sin borrarlo.** Crear una carpeta **fuera** de `public_html` y *mover* (no borrar) todo menos `cgi-bin`, `.well-known`, el archivo de verificación de Search Console y las carpetas de subdominios, con los ocultos visibles. El `.htaccess` viejo y sus copias `.bak` se mueven también (el paquete trae el suyo). El dominio queda sin web hasta el paso 3: hacerlo seguido.
3. Subir el paquete de producción a `public_html`, *Extract*, borrar el `.zip`. Debe quedar `index.html`, `.htaccess` y `api/` **sin carpeta intermedia**.
4. `api/config.php`: copiar el del subdominio de pruebas (permisos 640). `/api/health` tiene que responder.
5. Cron de precios con la ruta de producción. Una sola tarea: comparten datos.
6. Restaurar **solo `wp-content/uploads`** (copiar, no mover) a `public_html/wp-content/uploads`: el paquete no lleva los PDF de más de 14 MB (en Torivac, el catálogo en alemán: 33 MB, enlazado desde 189 páginas) ni las fotos antiguas. El `.htaccess` de la web nueva cierra plugins, temas y `wp-admin` y deja pasar `uploads`; en esa carpeta, un `.htaccess` que prohíba ejecutar PHP (`<FilesMatch "\.(php|phtml|phar)$">` con `Require all denied`).
7. **Verificar** (14.4).

**C. Después**

1. Search Console: enviar `sitemap.xml`, eliminar los sitemaps del WordPress, inspeccionar en directo la portada y dos fichas y pedir indexar.
2. Medición, en el panel: el ID de Analytics **del flujo que alimenta a Ads** y el de Ads. El flujo se deduce de los datos: el evento que figura «Activo» en Ads lo mandaba la etiqueta del contenedor antiguo a ese ID. Si las conversiones de Ads son **importadas de GA4** (en Torivac, `generate_lead` como principal), **las etiquetas de conversión del panel se dejan vacías**: rellenarlas contaría cada envío dos veces. Comprobar con navegador real (sin consentimiento no sale nada; al aceptar cargan las etiquetas y no hay errores de CSP) y con un envío real de prueba mirando *Tiempo real* de Analytics.
3. Subdominios dentro de `public_html`: sacar sus carpetas y cambiar su *Document Root* (13.2).
4. Guardar la copia del WordPress unas semanas y después archivarla.

**D. Vuelta atrás.** Devolver los archivos de la carpeta apartada a `public_html`, con su `.htaccess`: la web nueva deja de estar. La copia completa del paso B1 es la segunda red.

**Lo que falló, y cómo se evita**

| Fallo | Causa | Cómo se evita |
|---|---|---|
| Todas las fichas técnicas dieron 404 | El paquete salió con 0 PDF: `data/raw/pdf` no está en git y se perdió con el contenedor; pesaba 19,6 MB frente a unos 41 MB del anterior | Guardia en `package_cpanel.py`, `restore_pdfs.py` y comparar el tamaño con el paquete anterior |
| Google veía en inglés las URL en castellano | Redirección de idioma por JavaScript para todos, también rastreadores | Secciones 6 y 7: `IS_BOT` y solo la portada |
| GA4 perdía eventos | La CSP no cubría `analytics.google.com` a secas | `cspHosts`; verificar con navegador real y el aviso aceptado |
| La web entera dio 500 (dos veces el mismo día) | Se pidió pegar una línea larga en el editor del `.htaccess` y quedó mal o en la directiva equivocada | **No pedir editar a mano ficheros críticos: entregar el archivo** (`package_updater.py --to=<paquete>.zip --only=.htaccess --out=restaurar-htaccess.zip`) y verificar |
| Un cambio correcto «no llegaba» | nginx delante de Apache, o se editó otra directiva | Esperar unos minutos y comparar la cabecera real con la esperada |
| Sitemap con 4 URL repetidas | Una página generada dos veces | Una entrada por ruta en el registro |
| Errores en Search Console | Sitemaps viejos del plugin de WordPress | Eliminarlos y enviar el nuevo |

### 13.7 El actualizador (un paquete con solo lo que cambia)

Extraer el paquete completo encima no pisa `config.php`, los datos ni `.well-known/`, pero sustituye cientos de ficheros y **el `.htaccess` entero** (se pierde cualquier retoque hecho en el servidor). Cuando se quiere tocar lo mínimo:

```
python3 -I scripts/package_updater.py --from=entrega/<publicado>.zip --to=entrega/<nuevo>.zip
```

**Antes de compilar el nuevo, copiar el publicado con otro nombre**: el nombre del paquete lleva solo la fecha y uno compilado el mismo día lo pisa (le pasó a Torivac). Y **compilar con las mismas opciones que el publicado** (`--theme=` incluido; mirar su `build.json`). Genera, junto al paquete nuevo, `actualizador-<últimos 8 caracteres del nombre del publicado>-a-<…del nuevo>.zip` (por ejemplo `…-20261201-a-20261202.zip`; `--out=` lo cambia) con solo los ficheros nuevos o distintos (en Torivac, 563 de 1575, 4,4 MB). **No incluye `.htaccess` ni `robots.txt` si son idénticos**; si cambiaron, entran y el script lo avisa (`--sin-htaccess` los excluye y avisa de que la versión queda incompleta). Se niega a llevar `api/config.php`, `.well-known/`, `wp-content/`, `api/storage/` o ficheros ocultos, **y a mezclar dos paquetes de webs distintas**: si el dominio, el modo (pruebas/producción) o el **aspecto** (`theme` de `api/generated/build.json`) no coinciden, no genera nada (`--permitir-cambio-de-build` lo autoriza cuando el cambio es a propósito), y **simula la actualización** (publicado + actualizador = paquete nuevo, byte a byte: 0 distintos) antes de dar el `.zip` por bueno; los **sobrantes** (ficheros del paquete publicado que el nuevo ya no lleva) no se borran y el script los avisa. Se sube y se extrae encima como el paquete completo. **El «deshacer» (regla 18):** el mismo comando con los paquetes al revés (`--from=<nuevo> --to=<publicado>`) da un zip del mismo tamaño que devuelve cada fichero a lo que había; se genera **a la vez** que el actualizador, se llama `DESHACER-…` y se entrega con él (con las mismas opciones, el simulador comprueba que publicado + deshacer = el anterior). Entregar también capturas «antes / después» de las páginas representativas (`entrega/` no se versiona) y decir **qué lleva** el zip (cuántas páginas, hojas de estilo, JavaScript, ficheros de datos) antes de que el cliente lo suba. Después de subir: `verify-production.mjs --zip=<paquete nuevo>`. `--to=<paquete> --only=<fichero>` crea un zip con solo ese fichero del paquete (por ejemplo `--only=.htaccess` para restaurarlo; `--only` exige `--to`). **Ojo:** el actualizador compara **un paquete con otro, no con lo que hay en el servidor**: si el `.htaccess` cambió entre los dos paquetes, entra y sobrescribe cualquier retoque hecho en el servidor; con `--sin-htaccess` no lo toca. Prueba: `scripts/test-package-updater.py`, un paso de `qa-all.sh`. Las huellas de versión van en `?v=` y no en el nombre, así que no quedan ficheros huérfanos por esa causa.

## 14. QA y definición de «terminado»

### 14.1 Catálogo de pruebas (`bash scripts/qa-all.sh`)

55 pasos (46 con `--rapido`). Cada paso tiene un límite de 20 minutos. El script termina con un resumen y con salida distinta de cero si algo falla.

| Paso | Qué demuestra |
|---|---|
| Escáner de secretos, índice de código | Ningún secreto versionado; cabecera por archivo y descripción por función |
| Pruebas del Worker y de PHP | Pedidos, precios, hojas, sesiones, IA, `.xlsx`; el mismo contrato en los dos |
| Texto plano, conversor del blog, propuestas, terminología, actualizador, recuperar PDF, contenido nuevo, textos de interfaz | Validador común, JavaScript = PHP, propuestas aprobadas, correcciones de texto y de URL (748), el actualizador (20), la recuperación de PDF con sha256 (9), solo lo aprobado, `TEXTOS-DE-INTERFAZ.md` al día y sin huecos de idioma |
| `test-outline` | Esquema de encabezados y metadatos (159 comprobaciones; compila la web de producción): un H1 por página y ningún salto de nivel en todas las páginas generadas (más de 500), sin «Columna izquierda/derecha», cajón y menú sin encabezado, H1 y tarjetas del blog, artículos sin H2 repetido, ficha 895 y categorías con su meta descripción en su idioma |
| `qa-drawings` | Los 44 dibujos técnicos salen de los PDF y están en cada ficha, en 4 idiomas y 3 aspectos. **Compara byte a byte con lo que renderiza `pdftocairo`**: otra versión de poppler suaviza distinto los bordes (1–2 % de píxeles, 22/255 como mucho) y falla la comprobación 1 sin que el dibujo publicado esté mal |
| Compilar demo y producción + `seo_check.py` | Se genera sin errores; auditoría SEO y GEO |
| `smoke`, `smoke-admin` | Demo y panel por `file://` sin errores de consola |
| `qa-quote`, `qa-lang`, `qa-art`, `qa-theme`, `qa-shop` | Presupuesto en 4 idiomas con cálculo independiente; idioma; gráficos; aspectos y desbordes; tienda con axe |
| `qa-gallery-video` | Galería de la ficha con vídeo (el de `product-images.curated.json › videos`): la miniatura con su «play», el reproductor oculto y **sin pedir el MP4 al cargar**, elegir el vídeo lo muestra y lo pone en marcha, volver a una foto lo para; tres aspectos, cuatro idiomas, sin desbordes a 390 px, `VideoObject` en producción, una ficha sin vídeo sin cambios y axe si hay `AXE_PATH`. **No reproduce el códec** (el Chromium de Playwright no trae H.264): eso lo comprueba `test-set-product-photo.py` con ffprobe |
| `qa-live`, `qa-admin-live`, `qa-tarifa`, `qa-customers`, `qa-staff-panel` (cada uno con Worker y con `--php`) | Web y panel contra el backend real; Excel real; categorías y cuentas; mensajes, burbujas y solicitantes de la Propietaria y del Comercial |
| `qa-package`, `qa-apache`, `qa-blog-apache` | El paquete tal como se sube; `.htaccess`, cabeceras y CSP en **Apache real** |
| `qa-blog-panel`, `qa-security-panel`, `qa-newcontent-panel`, `qa-captcha`, `qa-google`, `qa-update` | Editor del blog, doble factor y bloqueos, contenido nuevo y Revisor (aprobación y registro), Turnstile, cookies y Google, actualizar sin caché vieja |
| `qa-ux` (escritorio y móvil), `qa-a11y`, `perf` y el segundo aspecto (solo sin `--rapido`) | Todas las páginas; axe AA; LCP; el aspecto Clásico en muestra y axe |

**`qa-all.sh` no cubre la web publicada:** eso lo hace `verify-production.mjs` (14.4). **La CI (`ci/ci.yml`) no es `qa-all.sh`.** No ejecuta `qa-drawings`, `test-newcontent`, `test-package-updater`, `test-restore-pdfs`, `test-set-product-photo`, `qa-gallery-video`, `smoke`, `smoke-admin`, `qa-customers`, `qa-staff-panel`, `qa-newcontent-panel`, `qa-apache`, `qa-blog-apache`, `qa-blog-panel`, `qa-security-panel` ni `qa-captcha` (sí `test-terminology`, `test-wording`, `test-outline` y `test-product-images`, las pruebas del Worker y de PHP, `seo_check`, el índice de código y el resto). Para entregar, manda `qa-all.sh` en local.

### 14.2 Definición de «terminado» para una web nueva

**Automáticas, todas en verde con `AXE_PATH` definido:**

1. Las pruebas de datos y de negocio que afecten a la web.
2. Compilaciones demo y producción sin errores; `seo_check.py` sin errores.
3. `qa-theme`: 0 fallos (reglas de diseño, banderas de compilación, desbordes en todos los anchos y aspectos).
4. `qa-ux` a 1440 y 390 px: **0 incidencias duras**; revisar los avisos nuevos.
5. `qa-a11y`: **0 reglas serious o critical con cada aspecto por defecto** (hoy `qa-all.sh` solo lo hace con Ficha y Clásico).
6. `qa-lang`, `qa-quote`, `qa-art` y la prueba del flujo propio de la web nueva (copiar el patrón de `qa-shop`: tres aspectos, axe, sin JavaScript).
7. `perf`: LCP ≤ 2500 ms **y** revisar a mano el CLS (< 0,1) y los KB, que el script no controla.
8. `qa-update` y `qa-apache` si hay `.htaccess`.
9. `secret_scan` y `gen_code_index --check`.
10. `test-outline` (adaptado a la marca): un H1 por página, sin saltos de nivel, sin restos del maquetador, y título y meta en el idioma de cada página.

**Manuales** (ninguna prueba las cubre): foco visible con Tab, zoom del 200 % y reflujo a 320 px, lector de pantalla, objetivos táctiles en un móvil real, menú y cajón con teclado, revisión de las traducciones nuevas por una persona nativa y contraste de cualquier color nuevo.

### 14.3 Trampas conocidas (y cómo se detectaron)

- **Capas de aspecto:** una regla amplia (`a{color}`) en `ficha` dejó el menú tinta sobre tinta. Se acotan los selectores y `qa-theme` exige el prefijo `[data-theme]`.
- **Pantalla estrecha:** las reglas de `classic` dejan de valer si `ficha` fija la misma propiedad; hay que repetirlas. Se detecta con `qa-theme` a 390 y 768 px.
- **`display` que pisa a `hidden`:** `.btn{display:inline-flex}` anulaba `.filters-toggle{display:none}`.
- **`aria-hidden` con controles dentro:** el cajón del presupuesto cerrado solo estaba desplazado con `transform` y llevaba `aria-hidden="true"`, pero su botón seguía enfocable con Tab (Lighthouse: «ARIA hidden element must not be focusable»). El axe de las pruebas (4.10.2) no lo detectaba; el de Lighthouse sí. Cualquier panel que entra y sale se oculta con `visibility:hidden` (retrasado lo que dure la animación) y `qa-shop` comprueba en los tres aspectos que cerrado no deja nada enfocable, abierto sí y el foco va a «cerrar».
- **Menús desbordados** en francés y alemán entre 1241 y 1400 px: `qa-shop` barre 6 anchos × 4 idiomas × 3 aspectos.
- **`php -S` no lee `.htaccess`:** una regla inválida dejó la API en 500 y solo se vio con Apache real. **Montar Apache y PHP-FPM desde el principio.**
- **Fallos silenciosos:** `qa-shop`, `qa-blog-panel`, `qa-security-panel`, `qa-captcha` y `qa-google` **omiten axe sin avisar** si falta `AXE_PATH`; `qa-apache` sale con 0 si faltan Apache y PHP-FPM. Un verde sin axe no demuestra accesibilidad.
- **`qa-all.sh` no pasa `qa-ux` ni `qa-a11y` con el aspecto Original.**
- Los colores sueltos de `components.css` (34), `layout.css` (25), `admin.css` (29) y `original.css` (144) **no los detecta ningún test**: la regla de tokens solo se vigila en `ficha.css`.
- **CORS con `PUT`:** el preflight fallaba porque `Access-Control-Allow-Methods` no incluía `PUT`. Hoy solo lo comprueba el Worker.
- **CSP con Google:** la lista oficial fallaba contra el Google real (`*.doubleclick.net`); solo lo detectó `qa-google.mjs --real`.
- **`Authorization` en PHP-FPM:** se descarta; se reinyecta con una regla de reescritura.
- **Ráfagas de intentos fallidos:** las peticiones en paralelo contaban varios bloqueos con un solo ataque y disparaban el aviso; se corrigió con `failLock`.
- **Detección de idioma dentro del panel:** véase la sección 11.4.
- **Detección de idioma y rastreadores:** la redirección por JavaScript para todos hizo que Googlebot, que renderiza en inglés, viera las URL en castellano como inglesas (se descubrió en Search Console, no en una prueba). Ahora los rastreadores se excluyen (`IS_BOT`) y solo redirige la portada; `qa-lang` 4b y `verify-production.mjs` lo vigilan. **Un navegador de prueba con el idioma de tu sistema no lo habría visto.**
- **CSP y comodines:** `*.analytics.google.com` no cubre `analytics.google.com`. Solo se vio con un navegador real, el aviso aceptado y la consola abierta (`verify-production.mjs`).
- **`.htaccess` editado a mano:** un error de sintaxis tumba toda la web y los subdominios que viven dentro de `public_html` (500). Se entrega el archivo, no se pide pegar texto.
- **Pruebas que leen el catálogo en bruto:** cuando las correcciones curadas cambian un nombre o una ruta, `qa-drawings.mjs` buscaba el nombre y la ruta antiguos. Cualquier prueba nueva que lea `data/catalog/*.json` debe aplicar las mismas reglas.
- **Registro de páginas:** una página generada dos veces entraba dos veces en el sitemap (la política de cookies). Ahora cada ruta se anota una sola vez.
- **Un zip reutilizando `ZipInfo` de otro:** `zipfile.writestr(zinfo, …)` **modifica** el `ZipInfo` que se le pasa (desplazamiento, tamaños); reutilizar el del paquete de origen corrompe las lecturas siguientes. `package_updater.py` crea uno nuevo por fichero.
- **`:is()` y la especificidad:** `:is(h1, h2, .clase)` toma la especificidad del **más específico** de la lista. Añadir una clase dentro de un `:is(h1, …)` existente subió la especificidad y rompió la tipografía del H1 en otro aspecto; las clases nuevas van en `:where(…)` (especificidad 0).
- **`aria-level` no corrige el esquema:** deja la etiqueta mal y los rastreadores y las auditorías SEO miran la etiqueta. Se cambia la etiqueta real y se conserva el aspecto con `data-vl` (7).
- **Los «cambios que no deberían verse» se demuestran, no se miran:** la primera comparación de estilos tras tocar los encabezados dio **1.408** diferencias; con las reglas duplicadas para `[data-vl]` bajó a 420, luego a 8 (todas el texto del H1 del blog, que cambió a propósito). A ojo no se habría visto ninguna. `scripts/compare-styles.mjs`.
- **Un cambio de nivel puede dejar un encabezado más pequeño que el texto:** al corregir H2 → H4 a H3, el CSS del H4 original (12 px) se había escrito para otro nivel. Se conservó el tamaño (el cliente pidió no cambiar el diseño) y se avisó; no es un error, es una decisión que hay que ofrecer.
- **Las pruebas que miran etiquetas de listados** (`qa-blog-panel` buscaba `h3` en la tarjeta) y los *fixtures* de PHP también cambian cuando una tarjeta pasa de H3 a H2.
- **El entorno que no tiene Apache** (`qa-apache`, `qa-blog-apache`, `qa-blog-panel`, `qa-security-panel`, `qa-captcha` y las partes 2 a 4 de `qa-google`) **se salta esos pasos y los da por buenos**: el resumen sale verde sin haberlos ejecutado. Mirar siempre el texto «se omite».

### 14.4 Verificación en producción

`node scripts/verify-production.mjs --base=https://dominio [--zip=entrega/paquete.zip] [--sample=N] [--no-browser]` se pasa **después de cada subida**, contra la web real (las partes de idioma y de Google necesitan Playwright; `--no-browser` las omite y `--sample=N` pide solo N URL del sitemap en vez de las 546). Comprueba:

- **HTTP:** portada, `/api/health`, robots, sitemap y llms responden; `config.php` y los sondeos de WordPress están cerrados; http y `www` acaban en el host único.
- **Cabeceras:** HSTS de larga duración, CSP presente, sin `noindex` (cabecera ni meta) y la canónica de la portada es el dominio.
- **Sitemap:** sin URL repetidas y **todas** responden 200.
- **Redirecciones:** con `--zip`, cada URL antigua de texto literal del `.htaccess` del paquete (las 7 de `inverter` y las demás) responde 301 a su destino, las URL antiguas de `/wp-content/uploads/…/NOMBRE.pdf` también, y los 53 PDF de destino en `/assets/pdf/` responden 200.
- **Versión:** con `--zip`, la huella de `app.js` publicada es la del paquete subido (por la huella, no por los bytes: el hosting puede minificar).
- **Idioma:** Googlebot con navegador en inglés se queda en la portada y en tres páginas interiores en castellano elegidas del sitemap (no en las 546); una persona con navegador en inglés salta a `/en/` solo desde la portada y en una página interior solo ve el aviso.
- **Google:** sin consentimiento o rechazando **no sale ninguna petición**; al aceptar cargan las etiquetas configuradas en el panel y no hay errores de CSP.

Sale con 1 si algo falla. Nació de fallos que ninguna prueba local detecta porque dependen del hosting, de lo que renderiza Google o de lo que cambia al aceptar las cookies (secciones 13.6 y 17).

**A mano, después (lo que un script no ve):** un envío real de presupuesto y otro de contacto (llega el correo; en Analytics *Tiempo real* aparece el evento); abrir un PDF y una ficha en cada idioma; en Search Console, la inspección en directo y los sitemaps y, a los pocos días, el informe *Páginas*; en Ads, que la conversión principal deje de estar «Esperando conversiones».

## 15. Documentación de código

Reglas de `docs/CONVENCIONES.md`:

- **Cabecera en cada archivo:** qué es, secciones y dependencias.
- **Secciones** con `// ───── [ETIQUETA] descripción`, en mayúsculas (`[AUTH]`, `[VIEWS]`, `[SEO-FILES]`).
- **Cada función** (también las flecha y los métodos) lleva `/** … */` o `//` de una línea encima; en Python, *docstring*. Comentarios en castellano.
- **PHP 7.4:** sin `match` ni `str_contains`.
- Pruebas con **cálculo independiente** y sin red.
- `python3 -I scripts/gen_code_index.py` genera `docs/INDICE-CODIGO.md`; con `--check` sale con 1 si falta una cabecera o una descripción (paso de `qa-all.sh`).

## 16. Reutilización

### 16.1 Genérico (se reutiliza casi tal cual)

- **Generador:** `site/build.mjs`, `site/lib/render.mjs`, `seo.mjs`, `hosting.mjs`, `shared-client.mjs`, `site/templates.mjs`, la estructura de `i18n.mjs`.
- **Idioma:** `app.js [LANG]`, el selector del layout, `qa-lang.mjs`, `audit_i18n.mjs`.
- **Formularios y Google:** `shared/plain-text.mjs` y `PlainText*.php`, `forms.js`, `captcha.js`, `google.mjs`, `cookies.mjs`, `consent.js`, `admin-google.js`.
- **Blog:** `shared/blog-markdown.mjs` ↔ `BlogMarkdown.php`, `Blog*.php`, `api/page.php`, `admin-blog.js` (solo PHP).
- **Backend PHP:** `Router`, `Request`, `Store`, `Config`, `Auth`, `Users`, `Security`, `Audit`, `Backup`, `Mail`, `Smtp`, `Messages`, `Diag`, `Proposals` y `tools/*`; sus equivalentes del Worker.
- **Paneles:** el *shell* `admin-live.js`, `admin-security.js`, Mensajes, Ajustes, Propuestas y `admin.css`.
- **Calidad y entrega:** `qa-ux`, `qa-a11y`, `perf`, `seo_check.py`, `secret_scan.py`, `qa-apache`, `qa-package`, `qa-update`, `gen_code_index.py`, `package_cpanel.py`, `scripts/lib/*`, `qa-all.sh`, `ci/*.yml`.
- **Cosecha de una web WordPress con WPML y WooCommerce:** `harvest.mjs`, `prepare.py`, `map_translations.py`, `wpml_probe.py`.
- **Esquema de encabezados:** `site/lib/outline.mjs` (`headingOrder`, `dropBuilderLabels`; la lista de etiquetas del maquetador es de cada web), el CSS con `[data-vl]` (cada aspecto lo duplica), `scripts/test-outline.mjs` (adaptar las comprobaciones de blog y categorías) y `scripts/compare-styles.mjs` tal cual.
- **Correcciones curadas y entrega:** `site/lib/terminology.mjs` (con `set` para metadatos) y `site/lib/product-images.mjs` (los motores; las reglas son de cada marca), `scripts/set_product_photo.py`, `scripts/package_updater.py`, `scripts/verify-production.mjs`, `scripts/restore_pdfs.py` (con el `manifest.json` de la cosecha).

### 16.2 Específico de Torivac (se reescribe)

El catálogo (`data/catalog/*`) y sus scripts (`build_catalog.py`, `enrich_catalog.py`, `link_pdfs`, `contrast_pdfs`, `web_vs_pdf`), el presupuesto y la tienda (`quote.js`, `pdf.js`, `shop.js`), los precios y categorías (`Prices`, `Pricing`, `Customers`, `PriceSheet`, `admin-prices/customers/quotes.js`), los temas y gráficos concretos, los textos legales y las propuestas (`PR-…`), las reglas de `terminology.curated.json`, `wording.curated.json` y `semantica.curated.json` y los dibujos técnicos (`drawings*.json`, `extract_drawings.py`, `docs/propuesta-dibujos-nuevos/`).

### 16.3 Qué parametrizar para otra marca

`data/catalog/meta.json` (nombre, razón social, contacto, menú, pie, destinatarios de pedidos); `LANGS`; el dominio de origen fijo en `harvest.mjs`, `wpml_probe.py`, `render.mjs mapLink` y `build.mjs`; el nombre «Torivac» cableado en `templates.mjs`, `seo.mjs` y `hosting.mjs`; `QSLUG` y `SHOPSLUG`; `GLOSSARY` en `audit_i18n.mjs`; `tokens.css`; `site/google.config.json`; el remitente de correo; los textos de `cookies.mjs`.

### 16.4 Añadir un aspecto visual nuevo

1. Crear `<n>-tokens.css` y `<n>.css` con todo bajo `[data-theme="<n>"]`.
2. Añadir `<n>` a `THEMES` en `site/lib/themes.mjs`.
3. En `site/build.mjs` (sección `[CSS]`): la bandera, las fuentes, la lista de capas, el bloque `@layer` y los archivos que se borran de `dist/assets/css`.
4. En `i18n.mjs`, la clave `theme_<n>` en 4 idiomas; en `templates.mjs`, `PRELOAD_FONTS[<n>]`.
5. Si lleva fuentes propias, `make_ficha_fonts.py` e `inline_fonts.py`.
6. Ampliar `qa-theme.mjs` y pasar `qa-ux` y `qa-a11y` **con ese aspecto por defecto**.

**Reglas de aspecto** (las vigila `qa-theme`): todo selector de `ficha.css` empieza por `[data-theme="ficha"]`; sin colores sueltos y con un único `!important`; los `*-tokens.css` solo declaran variables; `classic` no se edita para arreglar `ficha`; `url()` dentro de una variable CSS se resuelve desde la hoja; rejillas con `minmax(0,N)`; `background:none` borra otros fondos (usar `background-color:transparent`).

### 16.5 Base limpia (el código sin la marca, para empezar otra web)

`python3 -I scripts/make_base.py --out=<carpeta> [--zip=<archivo>.zip]` fabrica una copia del proyecto **sin la marca, sin el catálogo y sin los datos de Torivac**, lista para que otra sesión de Claude Code empiece una web nueva. No toca el original: parte de lo que `git ls-files` versiona.

**Qué hace**
1. Copia lo versionado menos lo de Torivac (`EXCLUIR_DATOS`, `EXCLUIR_DOCS`, `EXCLUIR_SCRIPTS`): datos en bruto y analizados, catálogo, fotos, dibujos, extractores de WordPress, documentos de historia y las pruebas atadas a esos datos.
2. Cambia la marca en el texto de lo que se queda (`REEMPLAZOS`: `Torivac → MarcaEjemplo`, dominios → `ejemplo-marca.test`, correo personal, IDs de Google y de Tag Manager) (el Maestro no se reescribe: solo se cambian sus IDs de Google reales por otros de ejemplo) y los textos del sector metidos en el código (`DESCRIPCIONES`: la frase de `llms.txt`, las instrucciones de la IA de precios y dos textos de interfaz). Si un texto a cambiar ya no existe, **se detiene**: el código cambió y hay que revisar la lista.
3. Escribe un catálogo de ejemplo (`base/generar_muestra.py`: 3 categorías, 6 productos, 2 entradas de blog, páginas legales y de cookies, 2 propuestas, en los 4 idiomas) y las imágenes de relleno con Pillow (el logo no se genera para una marca real: es un cuadrado de relleno).
4. Pone `CLAUDE.md` (esta sección 20 adaptada), `LEEME-BASE.md`, `qa-all.sh` y `ci.yml` sin los pasos de las pruebas quitadas, y tres herramientas en `base/`: `generar_muestra.py`, `renombrar_marca.py` (`--marca` y `--dominio`; cambia la marca de ejemplo por la real en todo el proyecto) y `buscar_restos.py` (marca de origen = error; IDs de Google y palabras del sector = lista por revisar).
5. Compila, regenera los índices y rastrea restos: ninguna línea fuera del Maestro y de `LEEME-BASE.md` puede nombrar la marca de origen ni llevar sus datos reales.

**Qué se comprobó.** En la base tal como sale: `bash scripts/qa-all.sh` completo (pruebas del API PHP y del Worker, compilación en demo y en producción con auditoría SEO, `qa-ux`, `qa-a11y`, `qa-live`, `qa-customers`, `qa-staff`, `qa-package`…) salvo lo que necesita Apache. En una copia con la marca cambiada a otra con `renombrar_marca.py`: pruebas PHP y del Worker, compilación e índice de código. **No** se pudo comprobar aquí: Apache real (`qa-apache`, `qa-blog-apache`, `qa-blog-panel` y las partes 2 a 4 de `qa-google`) y el envío real de un formulario.

**Límites que hay que decir al encargar**
- **Nunca se ha usado para una segunda web real.** Lo que se separó como genérico se separó leyendo el código, no probándolo con otro cliente.
- La portada tiene siete secciones y el menú siete ítems, con forma fija (`homeBody`, `NAVKEYS`).
- Los tres aspectos visuales vienen; «Original» reproduce la web anterior del cliente de origen y probablemente se quite.
- Quedan piezas del sector de origen (bobinado y ondas de la portada, el osciloscopio de variadores, el filtro por tensión): están en el código y el catálogo de ejemplo no las activa (`base/buscar_restos.py` las lista).
- Las pruebas de navegador atadas al catálogo de origen **no vienen** y hay que rehacerlas con los datos nuevos (`LEEME-BASE.md` dice cuáles y qué cubrían).
- El modelo de datos conserva campos de WordPress (`wp_id`, `elementor_id`, `source_url`…) y el prefijo `tv` en clases y nombres: no estorban.

## 17. Lecciones aprendidas

1. **La marca llegó mal por dictado** («Toriback»): confirmar nombre, dominio, hosting y accesos en la fase 0.
2. **Roles:** `client` se creyó «comprador» y era el dueño. Definir qué ve cada rol antes de construir.
3. **Precios:** se construyeron públicos y el cliente pidió no enseñar precios exactos. Preguntar política de precios y de cuentas al inicio.
4. **Fidelidad:** el proyecto escribió títulos y descripciones propios en otros idiomas y el cliente exigió las palabras originales. Fijar «solo texto original más lista a validar» desde el principio.
5. **Identidad visual:** cambió tres veces (Ficha técnica → Clásico → Original). Preguntar al inicio si se conserva la imagen actual.
6. **Dos backends** duplican coste y divergen (blog, doble factor, actividad y copias solo en PHP). Decidir hosting y backend único antes; probar en Plesk y producir en cPanel.
7. **Apache real desde el principio:** `php -S` no lee `.htaccess`.
8. **Agentes largos** se cortaron por límite de uso: scripts deterministas, trabajos pequeños y commits `[en curso]`.
9. **Datos de origen poco fiables** (tabla ≠ PDF ≠ tarifa, precio de relleno, neerlandés en alemán, WPML mal enlazado, canónicas incoherentes): auditar las fuentes en F1 y no publicar lo dudoso.
10. **El correo es parte del resultado:** el formulario decía «recibido» sin que saliera ningún correo. Fijar SMTP, SPF, DKIM y remitente al inicio; el estado del envío debe ser veraz (`sent`, `off`, `failed`, `skipped`).
11. **Google:** preguntar qué mide hoy la web original para no perder conversiones ni contarlas doble.
12. **Autogestión:** la sesión 21 se planificó y no se hizo. Acordar pronto cuánto se gestiona desde el panel.
13. **Política de cookies:** la original era un *shortcode* no copiable; se generó una propia en la misma URL y requiere validación legal. Los textos legales originales se publican con sus defectos.
14. **Revisiones de seguridad independientes** encontraron fallos reales: planificarlas al cerrar cada bloque.
15. **Documentación desfasada:** vigilar `DOCUMENTACION.md §1` («dos roles»), el número de propuestas (116 o 118) y las cifras de pruebas de `SEGURIDAD.md`.
16. **Un fallo que solo ve un cliente real:** el panel dentro del navegador en inglés. Probar con un navegador sin idioma guardado y en cada idioma, no solo con el idioma fijado.
17. **Mirar lo que mide la web vieja antes de apagarla.** El contenedor de Tag Manager es público y se puede leer; en Google Ads las conversiones pueden ser **importadas de GA4** (no hay etiqueta que copiar) y la principal puede ser un evento que la web nueva ya envía. Con tres capturas de Ads y el contenedor se resuelve sin preguntar nada al cliente.
18. **Los rastreadores renderizan en inglés.** Una redirección de idioma por JavaScript hizo que Google viera en inglés las URL en castellano. Excluir rastreadores, redirigir solo la portada y probar siempre con un navegador en inglés y el user-agent de Googlebot.
19. **Lo que no está en git desaparece con el entorno.** `data/raw/pdf` se perdió al cambiar de contenedor y el paquete de producción salió sin PDF (404 en las fichas técnicas). Todo lo que el paquete necesita y no se versiona debe poder recuperarse con un script y comprobarse con una huella, y el empaquetado debe negarse a seguir sin ello.
20. **No pedir al cliente que edite a mano ficheros críticos.** Una comilla en el `.htaccess` dio 500 en toda la web, dos veces el mismo día. Entregar el archivo (un zip) y verificar después.
21. **Verificar en producción con navegador real, después de cada subida.** Los fallos del lanzamiento (CSP, rastreadores, sitemap, PDF) no los ve ninguna prueba local. `verify-production.mjs` lo automatiza.
22. **El hosting tiene capas propias** (nginx delante de Apache, `mod_pagespeed`, reglas que cortan rutas, subdominios que heredan el `.htaccess`): preguntarlas en la fase 0 y tenerlas en cuenta al medir («¿ya se aplicó el cambio?»).
23. **Search Console tiene su propio calendario.** La verificación viene de la web vieja: llevarla a la compilación. Los sitemaps viejos se eliminan; el error «offers/review/aggregateRating» de los fragmentos de productos es de elegibilidad y no se «arregla» inventando precios.
24. **La traducción automática de la web original deja errores de oficio**, también en las URL (`inverter` por «variador de tensión»). Corregir con reglas curadas, con redirección 301 y con prueba, y validar francés y alemán con una persona del sector.
25. **Agotar lo que se puede deducir antes de preguntar.** Se le preguntó al cliente qué propiedad de Analytics era la buena cuando los datos ya lo decían (el evento «Activo» en Ads lo enviaba la etiqueta antigua a un ID concreto). Preguntar cansa; demostrarlo, no.
26. **Cuando algo se rompe en producción, primero restaurar y después entender:** un zip con lo que funcionaba, entregado como archivo y verificado.
27. **No construir lo que no se pidió.** Se empezó el soporte de LinkedIn Ads sin que quien encarga el trabajo lo hubiera pedido con claridad y hubo que revertirlo. Ante una petición ambigua, decir qué se entendió **antes** de construir.
28. **El paquete nuevo se compila con las opciones del publicado.** Torivac publica el aspecto «original» y compilar sin `--theme=original` habría cambiado el diseño de la web en vivo y quitado unas 210 redirecciones; solo se vio al comparar los dos paquetes. El actualizador ahora se niega si el aspecto, el dominio o el modo difieren, y `package_cpanel.py` debería usarse siempre con el mismo comando guardado.

29. **Auditar el esquema de encabezados antes del lanzamiento, no después.** La web original (WordPress con constructor visual) traía «Columna izquierda» y «Columna derecha» como texto visible, el título de la entrada repetido como H2, H2 → H4 sin nivel intermedio, y el cajón del presupuesto y el menú flotante contados como encabezados en todas las páginas. Se arregla cambiando la etiqueta real y conservando el aspecto (`data-vl`), y se vigila con una prueba (`test-outline`).
30. **Lo que hace de título sin serlo se anota, no se arregla por sorpresa.** 24 fichas tenían párrafos en negrita que funcionan como H2/H3. Convertirlos cambia el aspecto y el contenido; el cliente eligió solo ordenar los niveles. La decisión queda escrita (`docs/ESQUEMA-DE-ENCABEZADOS.md`, «Se dejó como estaba»).
31. **Cada cambio en producción se entrega con su «deshacer» y con pruebas visibles.** Actualizador, su inverso hecho a la vez, capturas «antes / después», la lista de lo que lleva el zip, y `verify-production.mjs` al subirlo. Quien sube el archivo debe poder saber **por sí mismo** si algo se rompió: la verificación automática lo dice, y si falla, el «deshacer» ya está hecho.
32. **El idioma que falta cae al castellano sin avisar.** En Torivac 26 páginas de categoría en inglés, francés y alemán tenían la meta descripción en castellano, y una alemana estaba en neerlandés (herencia de la web original). Un test lo vigila (`test-outline`).
33. **Dos páginas que se llaman igual compiten.** La ficha «Estabilizadores de tensión» y su categoría; tres URL de «Reóstatos y potenciómetros bobinados». Dar a una de ellas una segunda palabra clave (o dividirlas) antes de publicar.
34. **Una instrucción por voz llega cortada y con cifras:** antes de tocar, resumir las decisiones y preguntar solo lo que cambia el resultado (en esta ronda fueron cuatro preguntas: el H1 del blog, qué hacer con los estabilizadores, qué hacer con «Columna izquierda» y hasta dónde llegar con las negritas).
35. **Comprobar lo que no se pidió ver.** La pregunta «¿de dónde sacaste esa foto?» (una foto de la ficha de estabilizadores, importada de la web original con el nombre «Sin título (6)») mostró que el texto alternativo de esa imagen es solo el nombre del archivo («Sin título (6)») y que nadie sabía quién la hizo ni de qué producto era: revisar el `alt` y el origen de **todas** las fotos del catálogo antes de dar por buenos la accesibilidad y el SEO de imágenes (no medido para el resto; queda como tarea).
36. **Una prueba que cita el catálogo real no se reutiliza.** Para sacar la base limpia hubo que reescribir o quitar las pruebas que buscaban productos, referencias o textos concretos (Worker con `P8339`, `security-sheets` con 40 referencias, `qa-quote`, `qa-art`, `qa-shop`…). Al escribir una prueba, que lea el dato de donde sale (`items.P8339.n`) en lugar de copiar el texto; así se reutiliza y no se rompe cuando cambia el catálogo.
37. **Un número fijo que supone un nombre también se rompe.** El cargador automático de PHP hacía `substr($class, 8)` («Torivac\\» tiene 8 letras) y dos pruebas cortaban cadenas a -12 o -26: al cambiar la marca, fallaron. Calcular siempre con `strlen()` de lo que se quita.
38. **El nombre de la marca no es lo único del cliente que se cuela en el código:** también su sector (la frase de `llms.txt`, las instrucciones de la IA de precios, ejemplos como «sube un 3 % las resistencias»), un contenedor de Tag Manager en un aviso del panel y un banner de financiación en cada pie. Se rastrea con `base/buscar_restos.py`, no con un solo `grep` del nombre.
39. **Una categoría hoja con un solo producto no tiene página propia en la compilación «Original».** La web actual de Torivac lleva esa URL directamente a la ficha, y el build la imita: `site.leafProduct` la convierte en 301 al producto. Al separar «Bancos de carga» de «Resistencias» se vio que la categoría nueva (1 ficha) **se queda en redirección**: existe como entrada de menú, de tarjeta y de árbol, pero su URL lleva a la ficha. Hay que decírselo al cliente antes de la reunión, no después: con una segunda ficha de bancos de carga pasa a ser un listado sin tocar ninguna URL. Y las cadenas de redirección (URL vieja → URL nueva de la categoría → ficha) se aplanan a un solo salto en `build.mjs`.
40. **En «Original», una categoría nueva no se ve hasta que se coloca.** El aspecto de producción enseña las categorías en el orden de la web actual y solo las que están en `original-layout.json` (`shop`, `panel`, `sub`): la primera compilación de «Bancos de carga» salió bien, con sus URL y sus 301, y **no aparecía en ninguna página** (ni en las tarjetas de Productos, ni en el menú flotante de 108 páginas). Se vio comparando cuántas páginas enlazaban a la ficha antes y después (108 → 4), no con las pruebas de URL. Al mover o crear una categoría hay que comprobar **dónde se enseña**, no solo que exista; la regla `layout` de `estructura.curated.json` la coloca y su prueba lo exige.

## 18. Cuestionario de arranque (fase 0)

Preguntar y dejar por escrito **antes** de escribir código:

1. **Marca y dominio:** nombre exacto (letra a letra), dominio de producción, subdominio de pruebas.
2. **Hosting:** Apache o nginx, SSH, cron, versión de PHP, ¿cPanel o Plesk?, ¿se puede montar Apache real en las pruebas?
3. **Roles:** quiénes son, qué ve y qué hace cada uno. ¿Hay compradores con cuenta?
4. **Precios:** ¿públicos, a consultar, aproximados? ¿Categorías de cliente? ¿Quién los cambia y desde dónde (Excel, Drive, panel)?
5. **Idiomas:** cuáles, **quién valida cada uno** y quién aprueba las propuestas.
6. **Imagen visual:** ¿se conserva la actual? ¿Hay varias opciones que decidir?
7. **Contenido «intocable»:** qué no se puede reformular (legales, fichas técnicas).
8. **Correo:** buzón de salida, destinatarios de pedidos y avisos, SPF y DKIM.
9. **Google:** identificadores de GA4, Ads y Search Console; qué se mide hoy; qué conversiones.
10. **Datos personales:** retención de pedidos y mensajes, y quién puede borrarlos.
11. **Cortafuegos del cliente:** ¿la red del cliente bloquea el subdominio de pruebas? (En Torivac, un cortafuegos corporativo impidió que el cliente viera la web de pruebas; hace falta el código de error y la IP.)
12. **Autogestión:** qué se cambia desde el panel y qué lo hace el equipo técnico.
13. **Lo que mide la web actual:** ¿Tag Manager, GA4, Ads, otros píxeles? Capturas de Ads → Conversiones (¿importadas de GA4?) y de la propiedad de GA4 vinculada; ¿hay LinkedIn Ads u otras plataformas que necesiten su propia etiqueta?
14. **Search Console:** ¿cómo está verificada la propiedad (archivo, meta, DNS)? ¿Qué sitemaps tiene enviados?
15. **Capas del hosting:** ¿nginx delante de Apache?, ¿`mod_pagespeed`?, ¿CDN?, ¿subdominios dentro de `public_html`?, ¿AutoSSL en el subdominio de pruebas? Pedir un acceso de prueba para ver el `.htaccess` real.
16. **Archivos pesados y `uploads`:** ¿qué PDF pesan más de 14 MB? ¿Se mantiene `wp-content/uploads`? ¿Dónde se guarda la copia del WordPress?
17. **La tienda:** ¿tenía WooCommerce con pagos? La web nueva no cobra: ¿se descarta o va a un subdominio?
18. **Quién tiene acceso a qué el día del lanzamiento:** DNS, hosting, Search Console, Analytics, Ads, correo, y una persona localizable para decidir si algo sale mal.
19. **Esquema de la web actual:** ¿qué constructor visual usa (Elementor, WPBakery…)? ¿Deja etiquetas sueltas, títulos de widgets o párrafos en negrita que hacen de título? ¿Qué se conserva literal y qué se ordena? (Regla 19.)
20. **Palabras clave por página:** una por página; ¿hay páginas que se llaman igual o que se dividirán más adelante? ¿Hay un idioma donde la web original ya tenía metadatos en otro idioma?
21. **Preguntas frecuentes:** ¿se quieren? ¿Quién redacta las respuestas con datos de la empresa (plazos, envíos, certificaciones, garantía)? ¿Un máximo por ficha? (7, «Preguntas frecuentes».)
22. **Cambios después del lanzamiento:** cómo se pide un cambio, quién sube el actualizador, quién lo verifica y cómo se vuelve atrás (regla 18). Qué se acuerda **mano a mano** con el cliente y qué pasa por un subdominio de pruebas.

## 19. Límites conocidos y deuda

- Sesión 21 sin implementar (sección 11.5).
- **LinkedIn Ads (Insight Tag): no existe.** La web vieja tampoco lo tenía. Se empezó (ajustes del servidor y de la compilación) y se **revirtió por decisión de quien encarga el trabajo**; el trabajo queda en el commit `af68455` (revertido en `974ea00`). Lo medido con un navegador automatizado (Playwright) contra la página de ejemplo, no contra una cuenta real de LinkedIn, para cuando se retome: el script sale de `snap.licdn.com`; las visitas y conversiones, imágenes de `px.ads.linkedin.com` y `www.linkedin.com/px/li_sync` y una petición a `px.ads.linkedin.com/wa/`; deja cookies de terceros en `.linkedin.com`. Haría falta el ID de socio (Campaign Manager → Analizar → Insight Tag), que no es público.
- Estadísticas del panel sin datos conectados: faltan credenciales de Google.
- Un cliente no puede cambiar su propia contraseña desde el panel: debe pedirla a Torivac.
- No hay enlace público al acceso de clientes (`/admin/`): se ofreció y no se hizo.
- Dos backends con funciones desiguales (sección 12.1).
- El Worker de Cloudflare y Plesk reales no se han probado de principio a fin. cPanel real sí (sección 13.6).
- **El catálogo en alemán** (`catalogue-torivac-DE.pdf`, 33 MB) no entra en el paquete (límite de 14 MB): depende de que `wp-content/uploads` exista en el hosting.
- **Francés y alemán conservan los errores de terminología** (también en las URL) hasta que los valide una persona nativa (`docs/TERMINOLOGIA.md`). Los nombres de las categorías de variadores en inglés, francés y alemán dicen «inverter», «onduleur», «Wechselrichter» o «drives»: significa otra cosa.
- **Search Console (22 dic 2026):** además del archivo de verificación heredado, la web lleva la etiqueta meta `google-site-verification` de la cuenta de quien gestiona la web (`site/google.config.json › searchConsole.meta`, en el `<head>` de todas las páginas). El método «Google Analytics» de Search Console no sirve (la etiqueta de GA4 solo carga tras aceptar cookies). Ver `docs/GOOGLE.md` §3.
- **Orden de la página de Productos (22 dic 2026):** tras «Reostatos y potenciómetros bobinados» van «Resistencias de puesta a tierra», «Bancos de carga» y «Resistencias» (regla `layout` con `move: true`, que cambia de sitio una categoría que ya estaba en la lista). El menú flotante conserva su propio orden.
- **Tres categorías de resistencias (22 dic 2026):** «Resistencias de puesta a tierra» (es la resistencia en neutro; el texto de la ficha ya decía «del neutro») es ahora categoría principal con una sola ficha (la 966), así que su URL también redirige a la ficha (lección 39) y sale como tarjeta antes de Resistencias. **Por decidir con el cliente:** si el título debe decir «(resistencia en neutro)» además del texto, y la traducción de los títulos de las subcategorías.
- **Presupuestos recibidos (22 dic 2026):** la referencia de cada línea se puede cambiar a mano en la edición (campo con la lista del catálogo). Una del catálogo cambia también el artículo y la tarifa; **cualquier otro texto** (≤ 60, solo texto) es una **referencia manual** (`lines[].label`): solo cambia lo que se ve en el panel, el PDF y el correo de reenvío, y el artículo y el precio salen de `ref` (que sigue siendo del catálogo). Vacía = la del catálogo. El **nombre del artículo** también se escribe a mano (`lines[].name`, ≤ 200; vacío = el del catálogo; se descarta si la referencia pasa a otra del catálogo). El servidor decide y lo prueba en el Worker y en PHP (`docs/PRESUPUESTOS-RECIBIDOS.md`). Los avisos del panel salen también como mensaje flotante.
- **Bancos de carga (21 dic 2026):** la categoría nueva tiene una sola ficha (`964`, que desde el 22 dic 2026 se llama «Banco de carga» / «Load bank» / «Banc de charge» / «Lastbank», porque «Resistencias – …» sobraba; el título SEO de la ficha conserva «Resistencias - Bancos de carga…») y, en la compilación «Original» de producción, su URL **redirige a esa ficha** (lección 39); pasa a ser un listado con la segunda ficha. Sale como tarjeta en la página de Productos y en el menú flotante, junto a Resistencias, pero **no en la portada** (sus 10 tarjetas siguen igual). **Por decidir con el cliente:** si lleva tarjeta propia en la portada, el nombre de la ficha 964 (conserva «Resistencias – Banco de carga») y la meta descripción de la categoría.
- **Preguntas frecuentes:** propuesta escrita (sección 7), sin construir ni aprobada por el cliente.
- **Reóstatos y potenciómetros bobinados:** tres URL (`reostatos-y-potenciometros-bobinados`, `-2` y `-6`) comparten H1 y título a propósito hasta que se dividan; mientras tanto compiten entre sí.
- **Negritas que hacen de título** (24 fichas) y el **H2 repetido de la llamada a la acción** (103 páginas): se dejaron como estaban por decisión del cliente.
- **28 encabezados de fichas** (escritos como H4 bajo un H2) siguen más pequeños que el texto (≈ 12 px): se conservó el aspecto; se pueden igualar.
- **El `alt` de las fotos de producto** no se ha revisado en todo el catálogo; al menos una dice «Sin título (6)».
- **`qa-blog-panel` no corre sin Apache:** tras pasar las tarjetas del blog a H2 se corrigió su selector (`h3` → `h2`), pero no se ejecutó en el entorno de esta ronda; ejecutarlo en local con Apache antes del siguiente paquete.
- **Dos o tres IDs de Analytics** conviven en la historia de la web (`G-5BG07HV4XF`, `G-QXLKHV4Y7X`, y `G-CNRZ2QZ0R4` conectado a la etiqueta): el que alimenta a Ads se deduce de los datos, pero conviene limpiar la propiedad.
- **`Product` sin `offers`** deja a las fichas como «no válidas» en el informe de fragmentos de productos de Search Console (no penaliza; no se pueden publicar precios ni reseñas).
- **`qa-drawings` es frágil entre versiones de poppler** (compara byte a byte): en otro entorno falla la comprobación 1 sin que el dibujo esté mal.
- **El `.htaccess` se regenera entero** en cada paquete completo; el actualizador (13.7) lo respeta, pero solo mientras el `.htaccess` no cambie entre dos paquetes; no hay un mecanismo para conservar reglas propias del servidor (p. ej. reglas contra bots de WordPress): se pierden al sustituir el archivo.
- **Pruebas y producción de la misma cuenta comparten la carpeta de datos** si `storage_dir` va vacío (pedidos, mensajes, usuarios y entradas de prueba aparecen en producción): hay que separarlas o limpiarlas antes del lanzamiento (13.6 A.1).
- Sin `srcset` en imágenes; CLS de 0,10 a 0,14 en dos páginas sin umbral que lo vigile.
- Sin prueba general de foco visible ni de objetivos táctiles; panel fuera de `qa-a11y`.
- Validar con una persona nativa los textos de interfaz nuevos (358 filas: 120 en inglés, 117 en francés y 121 en alemán) y la política de cookies (borrador).
- Verificar el dominio de envío en Resend sigue pendiente.

## 20. Prompt maestro

Copiar el bloque siguiente como `CLAUDE.md` en la raíz del repositorio nuevo y rellenar lo marcado `<…>`. Está pensado para que cada sesión empiece con las reglas.

````markdown
# <NOMBRE DEL PROYECTO> — contexto para Claude Code

Web estática multilingüe con backend pequeño sin base de datos y panel de gestión con roles.
Manual completo: docs/ARCHIVO-MAESTRO.md. Si un documento y el código se contradicen, manda el código.

## Reglas inquebrantables
1. No se toca la web original: solo GET. Pruebas en subdominio noindex. El DNS es lo último.
2. No se inventa nada. Cada dato lleva su fuente. Lo dudoso va a propuestas y no se publica sin aprobación.
3. El contenido original se copia literal en cada idioma; la web no traduce ni reformula. Los textos de interfaz nuevos viven solo en site/lib/i18n.mjs y se listan en docs/TEXTOS-DE-INTERFAZ.md (generado) para validarlos.
4. Salida estática, JavaScript vanilla, funciona sin JavaScript.
5. Un contrato por módulo en docs/ antes de programar. Si hay dos backends, cada cambio se hace en los dos y los mismos guiones de navegador corren contra ambos.
6. El servidor decide rol, precio y validación, y los relee en cada petición. El navegador solo pinta.
7. Se escapa todo lo que venga de personas o del API. Formularios en texto plano. CSP sin scripts en línea.
8. Ningún secreto en el repositorio. La configuración insegura falla cerrada.
9. Colores y tamaños solo con tokens CSS.
10. Cada archivo lleva cabecera y cada función una descripción (python3 -I scripts/gen_code_index.py --check).
11. Sin prueba no está hecho: cada requisito tiene su script qa-*.
12. Cada sesión termina con commit y documentación al día; los puntos de control se marcan [en curso].
13. Los rastreadores (Googlebot, Bing, auditorías) nunca se redirigen por idioma: solo la portada redirige a personas y siempre una vez.
14. Nada crítico se edita a mano en el servidor: los cambios de .htaccess y de configuración se entregan como archivo y se verifican con verify-production.mjs.
15. Lo que no está en git (data/raw/pdf, entrega/) se recupera con script y huella; el empaquetado se niega si falta.
16. Las correcciones de texto, de redacción, de URL y de fotos de producto viven en data/catalog/terminology.curated.json, wording.curated.json, semantica.curated.json y product-images.curated.json (esta la escribe scripts/set_product_photo.py), con prueba; nunca a mano en los JSON. Las URL renombradas llevan 301.
17. Ante una petición ambigua, decir qué se entendió antes de construir.
18. Todo cambio en producción lleva su «deshacer»: junto al actualizador se genera el inverso (package_updater.py --from=<nuevo> --to=<publicado>) y se entrega con él, más capturas antes/después si el cambio se ve.
19. El esquema de encabezados es parte del contrato SEO: un H1 por página, niveles sin saltos, ningún resto del maquetador ni título de interfaz hecho encabezado. Se corrige la etiqueta real y se conserva el aspecto con data-vl; nunca con aria-level (site/lib/outline.mjs, scripts/test-outline.mjs).
20. Cada título y cada meta descripción van en el idioma de su página: un idioma sin texto propio se completa (semantica.curated.json, «set») o no se muestra; nunca cae en silencio al castellano.

## Requisitos de calidad
- Seguridad: cabeceras y CSP en .htaccess, sesiones firmadas, contraseñas ≥ 12, bloqueo por fuerza bruta, registro de actividad, copias, paquete con lista blanca. Ver sección 8 del manual.
- Accesibilidad: WCAG 2.1 AA, un H1 y niveles de encabezado sin saltos, foco visible, enlace de salto, formularios con aria-invalid, movimiento reducido. axe sin reglas serious ni critical con cada aspecto.
- Traducciones: sin huecos por clave y por idioma; detección una sola vez y nunca dentro del panel (?embed=1).
- Adaptabilidad: sin desborde horizontal de 390 a 1440 px en todos los aspectos; tablas largas como tarjetas en móvil.
- SEO/GEO: seo_check.py sin errores; JSON-LD sin precios inventados; sitemap, llms.txt y robots; noindex en pruebas.
- Rendimiento: LCP ≤ 2,5 s en móvil y CLS < 0,1 (este último, a mano).
- Medición: Consent Mode v2 básico; sin consentimiento no sale nada a Google; la CSP lista los dominios con y sin subdominio; si las conversiones de Ads son importadas de GA4, las etiquetas de conversión del panel van vacías.
- Search Console: verificación en la compilación (site/google.config.json); sitemap único /sitemap.xml sin repetidas, con todas las URL en 200.
- Paneles: roles decididos por el servidor; cada vista escapa todo y se prueba con cada rol; una prueba por rol y por backend.

## Comandos
bash scripts/qa-all.sh            todo (15–25 min)
bash scripts/qa-all.sh --rapido   sin qa-ux, qa-a11y ni perf
node site/build.mjs [--base=https://…] [--staging] [--theme=…]
python3 -I scripts/package_cpanel.py --base=https://… [--staging]
python3 -I scripts/secret_scan.py
python3 -I scripts/gen_code_index.py [--check]
python3 -I scripts/restore_pdfs.py --from=<carpeta con los PDF>   # si falta data/raw/pdf
python3 -I scripts/set_product_photo.py --producto=<id|slug|sku> --foto=<archivo> [--modo=principal|galeria|anadir|primera] [--deshacer]   # cambiar la foto de un producto (docs/FOTOS-DE-PRODUCTOS.md)
python3 -I scripts/set_product_photo.py --producto=<id|slug|sku> --video=<archivo.mp4> [--video-alt=…] [--sin-audio] [--quitar-video]   # colgar un vídeo en la galería de la ficha (hace falta ffmpeg)
python3 -I scripts/package_updater.py --from=<publicado>.zip --to=<nuevo>.zip   # actualizador: solo lo que cambia
python3 -I scripts/package_updater.py --from=<nuevo>.zip --to=<publicado>.zip --out=entrega/DESHACER-….zip   # el «deshacer», al mismo tiempo
node scripts/verify-production.mjs --base=https://… [--zip=<paquete>.zip]   # después de cada subida
node scripts/test-outline.mjs                        # esquema de encabezados y metadatos por idioma (compila la web de producción)
node scripts/compare-styles.mjs <antes> <despues> <urls.txt> [--extra="sel1;sel2"]   # el aspecto no cambió: estilo calculado de cada encabezado

## Proceso
Fase 0: resolver el cuestionario de arranque (marca, hosting, roles, precios, idiomas, imagen, correo, Google, datos personales, cortafuegos, autogestión). Después: análisis → catálogo → función principal → estética → QA → backend → paneles → legales → control de UX → idioma → accesibilidad → entrega → documentación → revisión final → despliegue.

## Antes de dar algo por terminado
Todas las pruebas de bash scripts/qa-all.sh en verde con AXE_PATH definido (y sin pasos «se omite»), más la revisión manual de foco, zoom 200 %, lector de pantalla y objetivos táctiles. Después de subir, verify-production.mjs en verde y un envío real de formulario. Decir con claridad qué se probó y qué no.
````

## Apéndice A · Discrepancias entre documentación y código

Manda el código. Las discrepancias conocidas al escribir este archivo:

- `DISENO-TEMAS.md` dice que `qa-theme` prueba «12 páginas × 4 anchos × 2 aspectos»; el código hace **15 páginas × 5 anchos × 3 aspectos**.
- `ARQUITECTURA.md` y `DOCUMENTACION.md` hablan de dos aspectos y de dos roles; hay **tres aspectos** (`ficha`, `clasico`, `original`) y **cuatro roles** (`manager`, `client`, `customer`, `reviewer`).
- Las cifras de pruebas de `SEGURIDAD.md` («5420 comprobaciones PHP», «164 pruebas Worker») están desfasadas: la última pasada (2 de diciembre de 2026) dio 6.789 comprobaciones de PHP y 252 pruebas del Worker.
- No existe `.github/`: los flujos de CI están como plantillas en `ci/ci.yml` y `ci/deploy.yml`.
- El número de propuestas aparece como 116 o 118 según el documento.
- `PLAN.md` mantiene la sesión 21 como planificada.
- El README del Worker dice «No está desplegado»: nunca se ha probado en un Cloudflare real.
- Las guías de despliegue usaban `--base=https://www.…` como ejemplo; el dominio de Torivac es **sin `www`** y el `.htaccess` fija como único el host del `--base`. Se corrigieron para decir «el host que ya usa la web actual, con o sin `www`».
- La primera versión de este archivo decía «3 roles, 12 vistas» en la tabla de cifras y «cuatro roles» en la sección 11: son 4 roles (13, 7, 3 y 3 vistas).
- `DESPLIEGUE-CPANEL.md` decía que las entradas del blog escritas en pruebas «están en *su* carpeta de datos»; con `storage_dir` vacío la carpeta es **la misma** que la de producción (corregido en esa guía y en 13.6).
- Con la prueba del esquema de encabezados (`test-outline`), `qa-all.sh` pasó de 53 a **54 pasos (45 con `--rapido`)**.
- Esta actualización (18 de diciembre de 2026): las cifras del código son **266 archivos y 2.629 funciones** (21-22 de diciembre: Bancos de carga, puesta a tierra y referencia editable; los 264/2.604 eran los del 18) (con las herramientas de `base/`), y `qa-all.sh` tiene **55 pasos (46 con `--rapido`)**; `semantica.curated.json` tiene 50 reglas: 3 erratas, 4 nombres de la ficha 895 (uno por idioma) y 43 metas por idioma de 14 categorías.
- La revisión del 2 de diciembre (commit `a371ff6`) anunció «48 pasos (39 con `--rapido`)» en `qa-all.sh`; eran 50 (41) y, con la prueba de recuperación de PDF, la de cambio de fotos de producto y la del vídeo de la galería, hoy son **53 (44)**. También decía «334 textos» a validar (son 358) y «570 imágenes `.webp`» (son 612).
- Una segunda revisión, hecha por una persona sin contexto previo que contrastó este archivo con el código, encontró estas y otras 20 imprecisiones (CSP, vistas por rol, qué servidor responde 501, nombre del actualizador, cobertura de la CI y de `verify-production`); están corregidas en esta versión.
