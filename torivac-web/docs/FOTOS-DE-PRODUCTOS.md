# Cambiar la foto de un producto

Para cuando una foto de la web está mal, es de otro modelo, se ve borrosa o el cliente manda una mejor. **Lo hace el equipo de Santiso Marketing con un comando; el cliente no sube nada desde el panel** (no existe esa función; si se quisiera, es una ampliación aparte, véase el final).

El cambio **no toca `products.json`**: se anota en `data/catalog/product-images.curated.json` y se aplica al compilar, igual que las correcciones de terminología. Volver a la foto original es borrar esa anotación.

## Qué pedir al cliente

- Una foto **nítida de al menos 1000 píxeles de lado** (con menos de 800 sale borrosa al ampliar la ficha; por debajo de 300 el script la rechaza).
- **Fondo blanco o liso** y el producto centrado y entero: la tarjeta del listado y la ficha tienen fondo blanco y la foto se ve completa, sin recortar, con cualquier proporción.
- JPG, PNG o WebP. Un PNG con transparencia se conserva.
- Sin marcas de agua ni logotipos de otras empresas, y con permiso para usarla.

## Pasos

Desde la carpeta `torivac-web`:

```bash
# 1. Encontrar el producto (por nombre, id, URL corta, SKU o referencia)
python3 -I scripts/set_product_photo.py --buscar=variador

# 2. Cambiar la foto principal (lo habitual)
python3 -I scripts/set_product_photo.py --producto=16633 --foto=/ruta/a/la-foto.jpg

# 3. Compilar para verla antes de publicar
node site/build.mjs --out=/tmp/dist

# Volver a la foto original
python3 -I scripts/set_product_photo.py --producto=16633 --deshacer

# Qué productos tienen la foto cambiada
python3 -I scripts/set_product_photo.py --lista
```

`--producto` acepta el id, la URL corta en castellano (`variador-de-tension-portatil`), el SKU o la referencia de una variante. Si hay más de un producto posible, el script lo dice y pide el id.

### Modos (`--modo=`)

| Modo | Qué hace |
|---|---|
| `principal` (por defecto) | Sustituye la foto principal y deja el resto de la galería. Si la foto sustituida estaba repetida más abajo, también se quita. Una sola `--foto`. |
| `galeria` | Sustituye **todas** las fotos del producto por las que se pasen (`--foto` repetido). |
| `anadir` | Añade las fotos al final de la galería. |
| `primera` | Pone las fotos delante de las que ya había. |

Para varias fotos, repetir `--foto=a.jpg --foto=b.jpg`. Ejecutar otra vez sobre el mismo producto **sustituye** su cambio anterior (y borra los archivos que ya no se usan).

### Texto alternativo (alt)

Sin opciones, el alt es el nombre del producto en cada idioma. Si hace falta algo más descriptivo: `--alt="Variador portátil con maletín cerrado"`, y `--alt-en`, `--alt-fr`, `--alt-de` para los otros idiomas (los que se omitan usan el nombre del producto). Con varias fotos, la segunda y las siguientes llevan « (2)», « (3)».

## Colgar un vídeo en la galería de un producto

Un vídeo va **dentro de la galería de fotos de la ficha**, como una miniatura más con una marca de «play», al final de las fotos. Al elegirla, el reproductor sustituye a la foto grande (con controles; no arranca solo). Hace falta que la ficha tenga **al menos una foto**.

```bash
# Colgar un vídeo (se puede combinar con --foto en la misma orden)
python3 -I scripts/set_product_photo.py --producto=966 --video=/ruta/al/video.mp4 \
    --video-alt="Vídeo de las resistencias de puesta a tierra de Torivac"

# Quitar solo el vídeo (las fotos se quedan)
python3 -I scripts/set_product_photo.py --producto=966 --quitar-video
```

Opciones: `--video-alt` (el título en castellano; sin él, «Vídeo de <producto>», y en los otros tres idiomas lo deriva del nombre del producto en cada uno), `--sin-audio` (quita el sonido), `--poster-seg=<segundos>` (el fotograma de la portada; por defecto el segundo 3, porque el primero suele ser un fundido en blanco). Si solo se pasa `--video`, las fotos que ya tenía la regla se conservan; si solo se pasan `--foto`, se conserva el vídeo.

Qué hace: necesita `ffmpeg` y `ffprobe` (los trae el entorno del equipo). Reduce el vídeo a 1280 px de ancho como mucho, H.264 con `faststart` (empieza a verse sin esperar a bajarlo entero) y audio AAC de 96 kbit/s; saca la portada (WebP de 1280 px y miniatura de 480 px) y lo guarda como `video-<id>-<huella>.mp4` en `site/assets/media`. Un vídeo de 42 MB de 1080p suele quedar en 2–5 MB. Avisa si el resultado pasa de 15 MB o si la portada sale en blanco, y rechaza los vídeos de más de 10 minutos.

Lo que conviene saber:

- **Si el vídeo de origen trae barras negras a los lados** (pasa con vídeos 16:9 que en realidad son verticales o cuadrados), se verán también en la web. Lo mejor es pedir al cliente que lo exporte sin barras.
- El vídeo **no se carga al abrir la página** (`preload="none"`): solo se descarga cuando alguien le da al play, así que no pesa en el rendimiento de la ficha ni de los listados. Las tarjetas, categorías y el sitemap de imágenes siguen usando solo las fotos.
- La ficha lleva un `VideoObject` en el JSON-LD (nombre, portada, duración, fecha).
- **No se añade a la tarjeta de la tienda ni al PDF del presupuesto**: allí sigue saliendo la primera foto.
- El `.htaccess` de Torivac no tiene regla de caché para `.mp4` (usa la general de «archivos estáticos» del servidor); no hace falta tocarla. El actualizador sí lleva el vídeo y su portada.

## Qué hace el script

Abre la foto, corrige la orientación del móvil, la guarda como WebP de hasta 1200 px y su miniatura de 480 px en `site/assets/media/foto-<id>-<huella>.webp`, prepara la miniatura de 96 px del PDF del presupuesto y anota todo en `product-images.curated.json` (con la fecha y el motivo; `--motivo="…"` lo personaliza). La misma foto da siempre los mismos nombres.

Al compilar, la foto nueva sale en la ficha (galería y ampliación), en los listados y la tienda, en la tarjeta de la categoría que usaba ese producto, en el JSON-LD, en el sitemap de imágenes y en el PDF del presupuesto, en los cuatro idiomas. Si la regla apunta a un producto que ya no existe o a un archivo que falta, **la compilación se detiene** con el motivo (una foto rota en la web publicada es peor que no compilar).

## Publicar

Es un cambio de la web como cualquier otro: compilar y empaquetar con el mismo aspecto y el mismo dominio que lo publicado (`--base=https://grupotorivac.com --theme=original`), y subir el paquete o el actualizador (`docs/ARCHIVO-MAESTRO.md`, secciones 13.6 y 13.7). El archivo antiguo no se borra del servidor (queda sin usar; el actualizador lo avisa como sobrante). Después, `verify-production.mjs` comprueba que la web responde.

## Lo que NO hace

- No cambia las fotos de **categorías, portada, blog ni logo**, ni cuelga vídeos fuera de la galería de un producto: cada una tiene su propio camino. La tarjeta de una categoría muestra la primera foto de su primer producto, así que cambia sola si se cambia esa.
- No genera ni retoca fotos con IA ni quita fondos: se trabaja con la foto que se recibe.
- No sustituye el logo ni lo genera.
- No guarda la foto original del cliente: conservarla es cosa del equipo (la carpeta de entrega del cliente).
- No hay subida desde el panel: si el cliente tuviera que cambiar fotos por su cuenta, habría que añadir esa pantalla (subir, previsualizar y aprobar), con su prueba y sus permisos. Se puede proponer si el cambio de fotos resulta frecuente.
