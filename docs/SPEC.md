# Mixtape — Especificación

App **local** (corre en `localhost` en tu Mac) para buscar y descargar canciones y playlists de YouTube,
guardarlas con el **título limpio** y exportarlas a **USB (MP3)** o al **iPod nano (M4A/AAC)**.
Uso personal: sin servidor público, sin cuentas de usuario.

## Objetivos
1. Pegar la URL de una canción o playlist, o buscar por texto ("artista canción").
2. Ver una vista previa con título limpio, artista y duración, editables, y elegir qué descargar.
3. Descargar en cola, con progreso en vivo y sin duplicados.
4. Biblioteca local: buscar, editar título/artista y borrar.
5. Exportar una selección a una unidad USB o a una carpeta, en MP3 o M4A, con volumen normalizado opcional.

## Fuera de alcance (por ahora)
- Servidor en la nube, Vercel o usuarios.
- Guardar portadas en la biblioteca: las portadas IA solo se incrustan en lo exportado (fase 10).
- Tarjeta de regalo, empaquetar como app de escritorio.

## Diseño
Extremadamente minimalista y siempre en modo oscuro: fondo casi negro, una sola fuente (Geist), texto pequeño,
separadores de 1 px y color solo para estados (errores). Sin tarjetas, degradados, sombras ni titulares grandes.

Excepción desde la fase 9: **ondas de fondo** mientras suena la música, generadas a partir del audio real.
Sutiles y detrás del contenido; el resto de la interfaz sigue igual de sobria.

## Stack
| Pieza | Tecnología |
|---|---|
| Interfaz | Next.js (App Router), React, Tailwind |
| Backend | Route Handlers de Next.js (runtime Node) que lanzan `yt-dlp` y `ffmpeg` |
| Datos | SQLite local (`better-sqlite3`) |
| Progreso | Server-Sent Events |
| Tests | Vitest |

Requisitos del sistema: `brew install yt-dlp ffmpeg`.
El servidor escucha solo en `127.0.0.1` (`next dev -H 127.0.0.1`): nadie en la red local puede usar la app.

## Reglas de título
- Si YouTube da el nombre de la pista (`track`), se usa ese.
- Se quitan paréntesis o corchetes con "ruido": official, oficial, video, lyric(s), letra, audio, visualizer, HD, 4K, MV, remastered, formatos (MP3, FLAC, 320kbps…)…
- Si un paréntesis mezcla ruido y algo útil, queda lo útil: "(Official Remix Video)" → "(Remix)".
- Se conservan las versiones: "(En Vivo)", "(Remix)", "(Acústico)".
- Se quitan emojis, hashtags y trozos tras "|" que son ruido.
- Se quita el artista: "Artista - Canción" o "Canción - Artista" → "Canción".
- Se conserva "(feat. X)".
- Con varios guiones se trocea el título y se descartan los trozos vacíos, de ruido o de sello/año ("DEL Records 2023"); también el ruido sin paréntesis al final ("Letra Completa").
- Si el título nombra más artistas que el canal, se usan esos (colaboraciones).
- Si el canal no aparece en el título (resubidas como "Galaxy Lyrics"), el artista sale del título; se elige el lado que parece lista de artistas (`&`, `,`, `x`, `feat.`).
- Se guarda también el título original de YouTube.
- Implementación: `src/lib/cleanTitle.ts`, con tests en `cleanTitle.test.ts` (`npm test`).
- Referencia: función `limpiar_titulo` de `~/.local/bin/musica`.

## Datos por canción
id de YouTube, título, artista, álbum (opcional), año (opcional), duración, ruta del audio original, fecha de descarga.
**Sin portada.**

## Búsqueda
- El campo acepta un enlace o un texto. Un texto busca en YouTube (`ytsearch10:`), ~1.5 s, 10 resultados.
- En una búsqueda no se marca ninguna canción por defecto.
- Resultados paginados de 10 en 10 (hasta 10 páginas): `ytsearchN:` + `--playlist-items`. Las páginas cargadas se recuerdan y lo elegido se conserva entre páginas.
- Las playlists llegan enteras y se dividen en páginas de 25 en el navegador ("página 2 de 12"). En una playlist, "todas" marca la lista entera; en una búsqueda, solo la página actual.
- "quitar" borra los resultados y el campo.
- Se descartó la búsqueda de YouTube Music: títulos más limpios, pero ~20 s y mezcla compositores con artistas.

## Descarga y volumen
- Se descarga el mejor audio de YouTube **sin convertir** (normalmente Opus ~160 kbps) en `data/audio/<id>.<ext>`.
- Al descargar se mide el volumen con `ffmpeg loudnorm` (primera pasada) y se guarda en SQLite.
- Al exportar se normaliza todo a **−14 LUFS**, pico −1 dBTP (segunda pasada, en la misma conversión).
- Cola en memoria, 2 descargas simultáneas, progreso por SSE; se saltan las canciones ya descargadas (por id).
- En la vista previa, las canciones con el mismo título y artista se marcan como duplicadas y quedan desmarcadas.

## Reproducción (biblioteca)
- ▶ en cada fila y barra fija abajo: anterior / pausa / siguiente, salto con clic en la línea de progreso, cerrar.
- "▶ reproducir" y "aleatorio" sobre la lista: crean una cola con lo visible (una foto: buscar después no la cambia). La barra muestra "3 de 45".
- Aleatorio (baraja de Fisher-Yates): activarlo baraja todo menos la actual; desactivarlo vuelve al orden de la lista.
- "Anterior" pasados 3 s vuelve al principio de la canción. Teclado: espacio, Mayús+→ / Mayús+←; teclas multimedia del Mac vía Media Session.
- Se escucha al volumen igualado (−14 LUFS) bajando `audio.volume`; las canciones más suaves que −14 suenan tal cual (el navegador no sube de 1).
- `GET /api/tracks/[id]/audio` sirve el original con soporte de `Range` (saltos sin descargar todo). Con `?format=mp3` convierte al vuelo para navegadores sin Opus.

## Formatos de exportación
- **MP3** (USB del coche): ID3v2.3, nombres de archivo seguros para FAT32, prefijo numérico para el orden, `.m3u` por playlist.
- **M4A/AAC** (iPod nano): se exporta a una carpeta y se sincroniza con Finder.
- Normalización (activada por defecto): segunda pasada de `loudnorm` en modo lineal con las mediciones guardadas → −14 LUFS, pico −1 dBTP.
- MP3: VBR V0 (~270 kbps), 44.1 kHz. M4A: AAC 256 kbps con el codificador de Apple (`aac_at`), 44.1 kHz.
- Etiquetas: título, artista, álbum = nombre del mix, álbum de varios artistas, n.º de pista, compilación.
- Destinos: carpeta local `data/exports` o cualquier unidad escribible en `/Volumes`. El navegador elige un id; nunca envía una ruta.
- Implementación: `src/lib/exportFormat.ts` (reglas, con tests) y `src/lib/exporter.ts`; progreso por NDJSON en `POST /api/export`.

## Fases
1. **Setup**: proyecto, estructura, comprobación de yt-dlp y ffmpeg. ✓
2. **Vista previa**: URL o búsqueda → info con `yt-dlp -J`. ✓
3. **Limpieza de títulos** en TypeScript, con tests. ✓
4. **Descarga + cola** con progreso (SSE). ✓
5. **Biblioteca** en SQLite. ✓
6. **Exportar** a USB / iPod. ✓
7. **Extras**: búsqueda por texto, normalización. ✓
   - Reproducción en la biblioteca: cola, saltar, aleatorio. ✓
8. **Reproductor global** ✓: el reproductor sigue sonando y visible en toda la app (descargar, biblioteca, exportar).
   El estado vive en un proveedor de React (Context) dentro del layout, que no se desmonta al navegar.
   Botón flotante para subir / bajar rápido cuando la página es larga.
9. **Ondas de fondo** ✓ que siguen la canción (Web Audio API + canvas). Se descartó el CD 3D.
   - Tres cintas de líneas finas: graves, medios y agudos. La amplitud de cada una sale de su banda de frecuencias
     y se mueven más rápido cuando la canción es más intensa.
   - Los golpes del bombo se detectan (subida brusca de graves) y dan un pulso de brillo.
   - Color: un tono distinto por canción, calculado a partir del título; cambia suavemente al pasar de canción.
   - Aparecen al reproducir y se desvanecen en pausa. Con `prefers-reduced-motion` no se muestran.
10. **Portadas con IA** al exportar (Flux schnell vía `mflux`, en local, M2 / 24 GB):
   - Se eligen 3 canciones al azar de lo que se exporta (si hay menos de 3, una) y se genera una opción por
     canción: **3 opciones** para escoger. Prompt = plantilla + título de la canción (nunca nombres de artistas).
   - La portada elegida se incrusta en **todas** las canciones exportadas (MP3: APIC; M4A: covr) y como
     `cover.jpg` en la carpeta. No se guarda en la biblioteca.

Convenciones: código en inglés; interfaz, comentarios y documentación en español (ver `CLAUDE.md`).

Flujo de trabajo: una rama por fase → prueba en local → merge a `main` solo con aprobación.
