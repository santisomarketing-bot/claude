# Esquema de encabezados (H1 · H2 · H3…) y metadatos

Ronda del 18 de diciembre de 2026, tras la auditoría de las 546 páginas. Qué se decidió, cómo funciona y qué se dejó como estaba a propósito.

## Reglas que cumple ahora la web

1. **Un solo H1 por página**, y los niveles bajan de uno en uno (H1 → H2 → H3). Nunca H2 → H4.
2. **El aspecto no cambia.** Cuando una etiqueta se corrige (un H4 escrito bajo un H2 pasa a H3), la etiqueta real es la nueva y el nivel que escribió el autor queda en `data-vl="4"`. El CSS usa `[data-vl="4"]` para pintar lo mismo que antes. Se comprobó comparando el estilo calculado de cada encabezado antes y después, en 3 aspectos y a 1280 y 390 px: solo difiere el texto del H1 del blog (que además es invisible en el aspecto Original).
3. **El cajón «Tu presupuesto» y el título «Productos» del menú flotante ya no son encabezados** (son `<p class="qd-title">` y `<p class="torivac-cat-sidebar-title">`, con el mismo aspecto). Antes metían un H2 y un H3 en todas las páginas.
4. **Blog.** El H1 del listado es fijo, en los cuatro idiomas: «Aplicaciones de transformadores y variadores de tensión» (antes era el título de la primera entrada, y cambiaba cada vez que se publicaba una). Las tarjetas de entradas son H2. En un artículo, si el primer encabezado repite el título del H1, se quita (era un H2 duplicado) y los apartados suben un nivel.
5. **Se quitan las etiquetas «Columna izquierda» y «Columna derecha»** (56 bloques, 12 páginas): eran restos del maquetador y no aportaban texto.

## Cómo funciona

| Pieza | Dónde | Qué hace |
|---|---|---|
| `headingOrder(html)` | `site/lib/outline.mjs` | Recoloca el nivel de cada encabezado por su **profundidad en el árbol** de los niveles escritos. Idempotente. Se aplica en `layout()` sobre el contenido de `<main>` |
| `dropBuilderLabels(catalogo)` | `site/lib/outline.mjs` | Quita los bloques «Columna izquierda/derecha» (`[LIMPIEZA]` en el registro de compilación) |
| `data/catalog/semantica.curated.json` | `site/build.mjs` (`[SEMÁNTICA]`) | Erratas, nombre de la ficha 895 y meta descripciones por idioma de categorías; mismo motor que `wording.curated.json` (`set` escribe `seo.*`) |
| `[data-vl="N"]` | `site/assets/css/*.css` | Reproduce el aspecto del nivel escrito |

Para revertir algo: borrar la regla en `semantica.curated.json` (el archivo es la fuente: se edita a mano, con su `why`), o quitar la llamada a `headingOrder` en `layout()` para volver a las etiquetas escritas.

## Se dejó como estaba (a propósito)

- **Negritas que hacen de título** (24 fichas): no se convirtieron en H2/H3. Decisión del cliente: solo ordenar los niveles.
- **El H2 de la llamada a la acción** («¿Necesitas…?») repetido en 103 páginas: solo se corrigió la errata «encontrareis».
- **Reóstatos y potenciómetros bobinados** (`…-2` y `…-6`): comparten H1 y título con la principal; se dividirán en breve.
- **Portada y contacto**: el H1 no se toca.
- **Encabezados largos**: quedan igual.
- **28 encabezados de fichas** (escritos como H4 bajo un H2): ya eran más pequeños que el texto (≈12 px) y siguen igual para no cambiar el diseño; se pueden igualar si se quiere.
- **Nombres de categorías en en/fr/de** con «inverter / onduleur / Wechselrichter / drives» donde el castellano dice «variadores»: es un error de traducción distinto (ver `docs/TERMINOLOGIA.md`), no tocado en esta ronda.

## Pruebas

`node scripts/test-outline.mjs` compila la web de producción en una carpeta temporal y comprueba todo lo anterior (159 comprobaciones). Está en `qa-all.sh` y en `ci/ci.yml`.
