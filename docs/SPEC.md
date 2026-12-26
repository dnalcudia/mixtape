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
- Guardar portadas en la biblioteca: la portada (degradado) solo se incrusta en lo exportado (fase 12).
- Portadas con IA: descartadas.
- Tarjeta de regalo, empaquetar como app de escritorio.

## Diseño
Extremadamente minimalista y siempre en modo oscuro: fondo casi negro, una sola fuente (Geist), texto pequeño,
separadores de 1 px y color solo para estados (errores). Sin tarjetas, degradados, sombras ni titulares grandes.
- **Contraste**: los grises tenues del texto llegan al menos a 4,5:1 sobre el fondo (WCAG AA). Se ajustan una sola vez,
  en `globals.css` (`--text-color-neutral-500/600`). Lo desactivado puede ser más oscuro.
- **Ventana estrecha** (desde 390 px): nada se sale por los lados y el título de la canción siempre se ve. Lo secundario
  (LUFS, MB, la barrita de volumen) se oculta, y lo oculto no reserva sitio.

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

Requisitos del sistema: `brew install yt-dlp ffmpeg`. Opcional, para la tonalidad (fase 14): Python 3 y `npm run setup:analysis`.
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
- Junto a los vídeos se busca también en **YouTube Music** (fase 13): sus canciones son el audio del disco,
  sin escenas del videoclip. (En la fase 7 se descartó porque yt-dlp tardaba ~20 s; ver fase 13.)

## Descarga y volumen
- Se descarga el mejor audio de YouTube **sin convertir** (normalmente Opus ~160 kbps) en `data/audio/<id>.<ext>`.
- Al descargar se mide el volumen con `ffmpeg loudnorm` (primera pasada) y se guarda en SQLite.
- Al exportar se normaliza todo a **−14 LUFS**, pico −1 dBTP (segunda pasada, en la misma conversión).
- Cola en memoria, 2 descargas simultáneas, progreso por SSE; se saltan las canciones ya descargadas (por id).
- Una sola conexión SSE por pestaña, abierta solo mientras la pestaña está a la vista: el navegador permite 6 conexiones
  por sitio entre todas las pestañas, y al agotarlas la app deja de cargar. Al volver a la pestaña llega la cola entera.
- Si el servidor de mixtape no responde (al buscar, descargar, exportar o en herramientas), se dice (`serverDown`) y se
  puede volver a intentar; nunca se queda en "buscando…" o "exportando…".
- En la vista previa, las canciones con el mismo título y artista se marcan como duplicadas y quedan desmarcadas.

## Reproducción (biblioteca)
- ▶ en cada fila y barra fija abajo: anterior / pausa / siguiente, salto con clic en la línea de progreso, cerrar.
- "▶ reproducir" y "aleatorio" sobre la lista: crean una cola con lo visible, que sigue los cambios de esa carpeta (buscar no la cambia). La barra muestra "3 de 45".
- Aleatorio (baraja de Fisher-Yates): activarlo baraja todo menos la actual; desactivarlo vuelve al orden de la lista.
- "Anterior" pasados 3 s vuelve al principio de la canción. Teclado: espacio, ← / → (5 s), Mayús+→ / Mayús+←; teclas multimedia del Mac vía Media Session.
  Las teclas solo actúan con el reproductor abierto. Si se llega a un botón con el tabulador, espacio pulsa ese botón.
- Se escucha al volumen igualado (−14 LUFS), con las mediciones de la descarga: un `GainNode` por reproductor
  (`levelGain`, `src/lib/playbackLevel.ts`) baja las fuertes y **sube las suaves** (hasta +12 dB; `audio.volume`
  no puede pasar de 1). Un limitador (`DynamicsCompressorNode`, umbral −2 dB, ratio 20) evita que los picos de
  las canciones subidas distorsionen.
- **Volumen general** en la barra: altavoz (silenciar / quitar silencio) y una barrita fina; Mayús+↑ / Mayús+↓ de 10 en 10 %.
  Se recuerda entre visitas (localStorage); el silencio no. Es un GainNode al final del circuito (después del
  analizador, así las ondas no se apagan al bajarlo), con curva al cuadrado porque el oído no oye el volumen en
  línea recta, y una rampa de ~20 ms para que no haga clic.
- `GET /api/tracks/[id]/audio` sirve el original con soporte de `Range` (saltos sin descargar todo). Con `?format=mp3` convierte al vuelo para navegadores sin Opus.

## Formatos de exportación
- **MP3** (USB del coche): ID3v2.3, nombres de archivo seguros para FAT32, sin número delante, `.m3u8` por playlist.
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
10. **Carpetas (playlists) en la biblioteca** ✓:
   - Una canción puede estar en **varias carpetas** (como las playlists de Spotify). Borrar una carpeta no borra canciones.
   - Al descargar desde una playlist de YouTube, sus canciones van a una carpeta con su nombre (creada o reutilizada
     según el id de la playlist). También las que ya estaban en la biblioteca.
   - La biblioteca muestra primero las carpetas y debajo las **canciones sueltas** (las que no están en ninguna).
     Buscar busca en todas las canciones. Cada carpeta tiene su URL (`/library?carpeta=3`), así funciona "atrás".
   - Elegir varias canciones → "añadir a" otra carpeta (o a una nueva) / "quitar de esta carpeta". Casilla "todas" para elegir todo lo visible (guion si solo hay algunas).
   - Lo elegido se gestiona en una barra flotante abajo (sube con animación): "añadir a…" abre un menú propio con las
     carpetas y "carpeta nueva" (se escribe ahí mismo); "quitar de aquí" dentro de una carpeta; × o Esc sueltan la selección.
   - Casillas propias en toda la app (redondeadas, blancas con ✓ al marcarse).
   - Carpeta nueva: "+ nueva" abre una fila con un campo dentro de la lista (Enter crea, Esc cancela). Sin alert/prompt/confirm:
     borrar carpeta y borrar canción se confirman dentro de la página.
   - Animaciones entre pantallas (View Transitions de React): las pestañas se deslizan hacia su lado, entrar en una
     carpeta desliza hacia delante y el nombre viaja de la fila al título; la navegación de arriba no se mueve.
   - "canciones sueltas" se pliega y despliega con animación (solo se anima la parte visible); se recuerda en `localStorage`.
   - Dentro de una carpeta: renombrar, borrar, reproducir y aleatorio.
   - Exportar: elegir "desde" toda la biblioteca o una carpeta; el nombre del mixtape se rellena con el de la carpeta.
   - Datos: `playlists (id, name, source_id, created_at)` y `playlist_tracks (playlist_id, track_id, position)`,
     con borrado en cascada.
11. **Fundido entre canciones** ✓ (solo en la app; lo exportado no cambia):
   - Al acercarse el final, la siguiente empieza a sonar mientras la actual baja de volumen.
   - Dos `<audio>` alternándose, cada uno con su ganancia en Web Audio; las ondas escuchan la mezcla.
   - Duración ajustable en el reproductor: sin fundido / 3 / 6 / 10 s (6 por defecto), guardada en `localStorage`.
   - Saltar a mano (siguiente, anterior, elegir otra) también funde, pero más rápido (1 s).
   - Curvas de igual potencia (seno / coseno) para que no haya bajón a mitad. El fundido nunca dura más que un tercio
     de la canción ni más de lo que le queda. Pausar a mitad de un fundido lo completa al instante.
12. **Ordenar canciones** en la biblioteca:
   - "ordenar por: añadidas (o carpeta) · título · artista · duración" y una flecha ↑/↓ para invertir el sentido.
   - Pulsar la columna ya elegida también invierte. Texto comparado como en español (acentos, ñ, números naturales).
   - Sin duración conocida: siempre al final. Se recuerda en localStorage; no cambia nada guardado,
     pero exportar usa ese mismo orden (fase 16).
   - Reproducir, aleatorio y "todas" usan el orden que se ve.
   - (La portada con degradado queda descartada por ahora.)
13. **Buscar en YouTube Music** (audio oficial) y solo si no está, en los vídeos de YouTube:
   - Una búsqueda por texto va primero a las **canciones** de YouTube Music: el audio del disco, sin escenas del videoclip.
     Se usa la misma API interna que usa yt-dlp (`music.youtube.com/youtubei/v1/search`, filtro "Canciones"):
     ~0.6 s y trae título, artistas, álbum y duración. yt-dlp también llega a esa lista, pero sin artista ni duración.
   - Solo cuentan las canciones **que encajan con lo buscado**: todas las palabras de la búsqueda aparecen en el
     título o en los artistas (sin acentos ni mayúsculas; con erratas, ver fase 21). Se descartan karaoke, instrumental, cover, 8D, slowed,
     sped up y nightcore, salvo que la búsqueda pida alguna de esas versiones. Hasta 20, llegan juntas y se
     ven de 10 en 10 ("página 1 de 2").
     - Buscar una canción ("bad bunny tití me preguntó"): sale su versión de YouTube Music.
     - Buscar un artista ("canserbero"): salen sus canciones.
   - El enlace de cada una dice "youtube music ↗" y abre `music.youtube.com`. (Se probó una etiqueta "recomendada"
     en la primera; sobra porque todo sale de YouTube Music.)
   - Cabecera mínima: a la izquierda la búsqueda; a la derecha solo "descargar N · duración →" (si hay algo elegido)
     y × para quitar. × hace desaparecer los resultados con un fundido hacia arriba (al instante con "reducir
     movimiento"). Al descargar, los resultados **se quedan**: se desmarcan y
     cada canción enviada muestra su estado en su fila (en cola · 45 % con la línea de progreso · lista · error);
     mientras se descargan unas se pueden buscar y añadir otras, que van al final de la cola; solo se bloquean las que ya
     están en ella. Sin nada elegido, donde va el botón pone "descargando · quedan N".
     Al terminar cada una, la biblioteca y exportar se actualizan solas (`LibraryRefresh`).
     Al descargar se analizan también tonalidad y BPM, a la vez que se mide el volumen. "analizar →" queda para las que falten.
   - Exportar, igual de mínimo: "exportar N · ~tamaño →" arriba, en la línea del nombre del mix (solo si hay canciones
     elegidas). El espacio libre ya sale en el destino; solo se avisa en rojo si no cabe. Progreso, "listo" y errores
     aparecen justo debajo.
   - El botón flotante para subir / bajar aparece en cualquier pantalla en cuanto queda más de media pantalla fuera
     de la vista.
   - Si no hay ninguna que encaje, se buscan **vídeos de YouTube** (paginados como antes), con la nota
     "no está en YouTube Music · vídeos de YouTube".
   - Abajo, "buscar en vídeos de YouTube" repite la búsqueda en vídeos (directos, remixes, lo que no está en Music).
   - Si YouTube Music no responde en 5 s o cambia su formato, se pasa a los vídeos ("YouTube Music no respondió"):
     nunca deja la búsqueda sin resultados por su culpa.
   - Se descargan igual que cualquier vídeo (mismo id de YouTube); el título y el artista son los de YouTube Music.
14. **Mezcla armónica (tonalidad)**: que el mix exportado suene seguido, cada canción en una tonalidad que combine
    con la anterior (rueda de Camelot, como hacen los DJ). Sustituye a las letras sincronizadas, descartadas.
   - **Rueda de Camelot**: cada tonalidad tiene un código de 1 a 12 con A (menor) o B (mayor): la menor = 8A,
     do mayor = 8B. Combinan: el mismo código, ±1 con la misma letra (8A → 7A / 9A) o el mismo número con la otra
     letra (8A → 8B). Implementación: `src/lib/camelot.ts`, con tests.
   - **Análisis**: Essentia (librería abierta de análisis de audio de la Universitat Pompeu Fabra), en local, sin
     internet. `scripts/analyze.py` recibe la ruta de un audio y devuelve tonalidad, modo, confianza (0–1) y BPM
     en JSON. Perfil de tonalidad "bgate" (música popular variada). ~4 s por canción.
   - Se instala aparte, en un entorno de Python del proyecto: `npm run setup:analysis` (crea `.venv`, ignorado por
     Git). Essentia es AGPL: la app solo lo ejecuta como programa aparte, no lo incluye ni lo distribuye.
   - Se guardan en SQLite: código Camelot, confianza y BPM (columnas nuevas; vacías = sin analizar).
   - **Biblioteca**: bajo el buscador, "N sin tonalidad · analizar →"; si no falta ninguna, no aparece nada.
     Al pulsar se analizan de 3 en 3 con progreso ("analizando 12/119 · título", línea fina) y "parar".
     Si sales de la biblioteca se para; al volver se sigue con las que falten. Si falta Essentia, lo dice y
     cómo instalarlo. Se hace con `POST /api/tracks/[id]/analyze` (Route Handler, no Server Action: las
     Server Actions van de una en una). Probado con la biblioteca real: 119 canciones en ~3 min.
   - Cada fila muestra su código ("8A") junto a la duración. Al pasar el ratón por el código, una etiqueta al
     instante (CSS, no el atributo title): "mi♭ menor · 123 bpm · 82 % seguro". Igual en exportar.
     Las que no están analizadas no muestran nada.
     Con confianza baja (< 0.5) el código sale más tenue. "ordenar por" gana la columna "tono" (por la rueda).
   - **Exportar**: opción "orden: carpeta (o biblioteca) · armónico · por la rueda". Con orden por tono, la lista
     se ve ya en el orden de exportación, con el código de cada una, y debajo qué hace el orden y cuántos cambios
     "suenan en armonía" (de una canción a la siguiente la tonalidad es la misma o vecina en la rueda).
     Las que no están analizadas van al final, en su orden.
     - **armónico**: los menos saltos posibles (primero la tonalidad; a igualdad, el BPM más cercano). Tiende a
       juntar muchas seguidas en la misma tonalidad.
     - **por la rueda**: recorre la rueda en zigzag (1A 1B 2B 2A 3A 3B…), así la tonalidad cambia poco a poco.
       Empieza después del hueco más grande de la rueda; dentro de cada tonalidad, BPM en "serpiente"
       (una sube, la siguiente baja) para que el tempo también enlace.
   - El orden armónico se calcula en el navegador: varios recorridos "voraces" (de cada canción, siempre a la más
     compatible que quede) y se queda el mejor, luego se pule con 2-opt (dar la vuelta a tramos si mejora).
15. **Idiomas**: la interfaz en **español, inglés y japonés**.
   - Al abrir sin haber elegido: el idioma del navegador (`Accept-Language`, con sus pesos `q`) si es inglés o
     japonés; si no, español. Implementación: `pickLocale` en `src/i18n/locale.ts`, con tests.
   - Selector "es · en · ja" en la navegación, junto a "mixtape". La elección se guarda en la cookie
     `mixtape-lang` (1 año) con una Server Action; el servidor la lee al pintar, así que no hay parpadeo.
   - Sin rutas por idioma (`/en/...`): es una app local, sin buscadores ni enlaces compartidos.
   - Diccionarios en TypeScript: `src/i18n/es.ts`, `en.ts`, `ja.ts`. El español define el tipo; si a otro idioma
     le falta o le sobra una frase, TypeScript no compila. Las frases con números son funciones (plurales).
     **Toda frase nueva de la interfaz va en los tres diccionarios.**
   - Servidor: `getT()` (`src/i18n/server.ts`). Cliente: `useT()` (`src/i18n/I18nProvider.tsx`).
   - Errores del servidor (cola de descargas y respuestas de la API): se mandan como **código** ("geoBlocked"…)
     y el navegador los traduce (`translateError`). Así la cola, que sigue viva aunque se cambie de idioma, no
     necesita saberlo. Lo que no es un código conocido (la salida técnica de ffmpeg) se muestra tal cual.
     "%tools%" en una frase se convierte en un enlace a herramientas.
   - Tonalidades en cada idioma: "la menor" / "A minor" / "イ短調"; el orden alfabético usa el del idioma.
   - No se traducen: títulos, artistas, carpetas, el nombre por defecto del mix ("mixtape"), las reglas de
     limpieza de títulos, ni los comentarios y la documentación (siguen en español).
   - Japonés: Geist no tiene kanji; se usa la fuente del sistema (Hiragino Sans) como respaldo.
   - **Furigana** (lectura en hiragana encima de los kanji), solo en japonés:
     - Interruptor "ふりがな" junto al selector, solo visible en japonés. Apagado por defecto; se guarda en la
       cookie `mixtape-furigana`, como el idioma.
     - Encender y apagar es inmediato y animado: en japonés las lecturas van siempre en la página, ocultas, y el
       interruptor solo cambia `data-furigana` en el navegador (sin volver al servidor). Con CSS la línea se abre
       por arriba y la lectura aparece desvaneciéndose mientras baja a su sitio (~0,25 s); al apagar, al revés.
       Sin animación si el sistema pide reducir el movimiento.
     - Las lecturas no van en `ja.ts` sino en un glosario aparte (`src/i18n/furigana.ts`): cada grupo de kanji
       de la interfaz con su lectura. Un test comprueba que ningún kanji de `ja.ts` se queda sin lectura y que el
       glosario no guarda lecturas que ya no se usan. Si una frase nueva necesita otra lectura para los mismos
       kanji, se reescribe la frase. Excepción: 分 tras un número (いっぷん / さんぷん / ふん) va sin lectura.
     - Solo el texto visible de la interfaz, con `r()` (`useRuby()` en el cliente, `getRuby()` en el servidor).
       No llevan furigana: títulos, artistas, carpetas, placeholders, `aria-label`/`title` ni las opciones de un
       `<select>` (no admiten etiquetas dentro).
     - La lectura va centrada encima de cada grupo de kanji y puede sobresalir por los lados; no se usa
       `<ruby>` porque separa los kanji cuando la lectura es más ancha (対　象). Los lectores de pantalla la omiten.
16. **Exportación más rápida y resistente**:
   - **En paralelo**: se convierten hasta 4 canciones a la vez (la mitad de los núcleos) en una carpeta temporal del Mac.
     Al destino se copian de una en una y en orden (`orderedPool`, con tests): muchos estéreos tocan en el orden en que
     se escribieron los archivos en el USB. De paso, en el destino nunca hay canciones a medias.
   - **Una canción que falla no para el resto**: se salta y al final se dice cuáles faltan.
     Sí paran todo los fallos que afectan a todas: destino desconectado, sin espacio o sin ffmpeg.
   - **"cancelar"** junto a "exportando…". Lo ya copiado se queda y se dice dónde. Cerrar la pestaña hace lo mismo.
   - Se pare como se pare, el `.m3u8` se escribe con las canciones que sí están. Si no hay ninguna, se quita la carpeta.
   - **Nombres sin número**: "mezcal.mp3", no "02 - mezcal.mp3". El orden lo dan la posición en que se graban, la etiqueta
     de pista y el `.m3u8`. Un estéreo que ordene por nombre de archivo las pondrá por orden alfabético. Con títulos
     repetidos, la segunda lleva el artista ("Hola - Artista.mp3") para no pisar a la primera.
   - **El orden "carpeta" / "biblioteca" es el que se ve en la biblioteca** (título, tono, al revés…; `useSort` compartido).
     Con toda la biblioteca: una carpeta detrás de otra, cada una en su orden, y al final las sueltas, sin repetir.
     Debajo se lee cuál es ("como en la biblioteca: título ↑").
   - Al terminar se borran los `._*` que macOS crea en FAT32 junto a cada archivo exportado.
17. **Orden manual de las carpetas**:
   - Dentro de una carpeta, con el orden "carpeta" y sin buscar, cada fila se puede arrastrar a otra posición desde
     un asa que sale en el margen al pasar el ratón (Escape cancela). Al soltar siempre se suelta, aunque el navegador
     pierda el puntero; cambiar de ventana o abrir el menú contextual cancela. Cerca del borde de la ventana, la página se desplaza
     sola. Con el teclado: Tab hasta el asa y ↑ / ↓. El orden se guarda en `playlist_tracks.position` y es el que usa la exportación.
   - "Guardar este orden": con la carpeta ordenada por título, tono, etc., convierte lo que se ve en el orden de la carpeta.
     Pide confirmación, porque el orden anterior se pierde.
   - Se ve al momento (`useOptimistic`) y se guarda por detrás. Si la carpeta cambió mientras tanto, no se pierde ninguna
     canción: las que faltan en el orden enviado van al final (`mergeOrder`, con tests).
   - Movimiento: al agarrar una fila se levanta un poco; al soltarla (o cancelar, o moverla con el teclado) se desliza hasta
     su sitio en ~0,4 s (técnica FLIP). Con "reducir movimiento", sin animación.
   - Si suena esa carpeta, la cola la sigue en vivo: mover, ordenar, añadir o quitar cambia lo que viene, sin cortar la que
     suena (`playQueue.ts`). Con aleatorio se respeta la baraja. Lo que se puso desde una búsqueda se queda como estaba.
18. **Rediseño: portadas, color y menos cosas a la vista** (según la maqueta aprobada):
   - **Portadas** oficiales de YouTube Music en cada fila, en el reproductor y en el centro de control de macOS. Se guardan en
     `data/covers` (grande y pequeña). Solo si coinciden título y artista (`pickCover`, con tests): mejor ninguna que una
     equivocada; sin ella, un cuadro liso. Al exportar van dentro del MP3 / M4A.
   - Se buscan solas: al descargar una canción y, para las que ya estaban, al abrir la biblioteca. A YouTube Music se le
     envían título y artista. Dos búsquedas a la vez; si las rechaza o no responde, se para y se reintenta pasada una hora.
     Cambiar el título de una canción sin portada la vuelve a buscar.
   - **Un acento de color** sacado de la portada de lo que suena: ondas, línea de progreso y fila actual, con claridad fija
     para que se lea. Lo demás, gris; con una portada en blanco y negro, todo gris.
   - **Menos a la vista**: "orden: …" es un menú (con "guardar este orden" dentro). Cada fila tiene un menú "⋯": editar nombre,
     añadir a carpeta, quitar de aquí, borrar, LUFS y MB. El "⋯" de la lista: elegir canciones, borrar carpeta y peso total.
     Las casillas solo se ven al elegir canciones.
   - **Ondas con ritmo** (`lib/beat.ts`, con tests): el bombo lanza una ola del centro a los lados, la caja abre las cintas y
     los platillos sueltan chispas. El dibujo crece en las partes intensas de la canción y se encoge en las tranquilas.
   - **Exportar**: nombre, portadas, desde, destino y "exportar →". Formato, orden y volumen, en "opciones"; la lista, en
     "elegir canciones".
19. **Pantalla "sonando"**: al pulsar la portada o el título en la barra de reproducción.
   - Portada grande, título, artista, progreso, controles, volumen y cuál es la siguiente. Nada más.
   - La portada viaja desde la barra y vuelve a ella; la página se desvanece sin desmontarse (búsqueda y posición se conservan)
     y las ondas suben al centro y crecen. La portada late un poco con el bombo.
   - Se cierra con "← volver" o Escape. Con "reducir movimiento", sin animaciones.
20. **"Sonando", más cómoda y viva**:
   - Progreso: se arrastra (la canción salta al soltar), muestra el minuto bajo el puntero y ← / → saltan 5 s en toda la app.
   - Al cambiar de canción, la portada nueva aparece sobre la anterior lo que dura el fundido del audio (mínimo 0,45 s).
   - Modo reposo: 4 s sonando sin tocar nada y quedan la portada, en el centro, y las ondas. Cualquier gesto lo termina;
     al cambiar de canción vuelve todo un momento. En pausa no hay reposo.
21. **Buscador**:
   - Resultados con portada (la da YouTube Music; en vídeos y playlists, la miniatura) y a plena luz. La imagen la pide el
     navegador a Google, sin decirle desde qué página.
   - "↓" en cada fila descarga solo esa; las casillas quedan para elegir varias.
   - "ya la tienes" si está en la biblioteca: el mismo vídeo, o mismo título (sin contar invitados) y algún artista en común
     (`owned.ts`). Un remix o un directo cuentan como otra canción. Se puede descargar igual si no es el mismo vídeo.
   - Erratas: si no hay nada escrito tal cual, se perdona una letra por palabra (dos en las de 8 o más; ninguna en las de
     menos de 4). Vale para YouTube Music, la biblioteca y exportar.
   - "/" lleva al buscador de la pantalla. La búsqueda se conserva al cambiar de pantalla (lo hace Next).
22. **Proceso de descarga** (encontrar, confirmar, guardar):
   - Fila con un gesto principal y uno secundario: portada o título = escuchar; ↓ = descargar. En el sitio de ↓ se ve lo que
     pasa: × cancela, ✓ guardada, ↻ reintenta. "elegir varias" enseña las casillas; editar el nombre y abrir en YouTube, en "⋯".
   - **Escuchar antes**: avance oficial de 30 s de Apple (`preview.ts`), solo si coinciden título, artista y duración (±4 s).
     Se envían título y artista a Apple al pulsar, nunca antes. Entra y sale con fundidos
     (0,9 s al empezar, 0,5 s al pararlo, 2,5 s al final), cruzados con lo que sonaba, que vuelve al terminar.
     Descartado: el audio de YouTube (9 s: obliga a esperar) y su reproductor incrustado (bloqueado en 3 de 5 canciones).
   - **"guardar en: …"**: la carpeta de destino, recordada en localStorage; se puede crear una ahí mismo. Una playlist sigue
     yendo a su propia carpeta. Si la carpeta se borra a mitad, la canción queda suelta.
   - **Cola en la navegación**: cuántas quedan, en toda la app; al pulsar, la lista con cancelar y reintentar. Cancelar para
     yt-dlp y borra lo descargado a medias.
   - Al abrir: cursor en el campo (si no suena nada) y las 6 últimas búsquedas, guardadas solo en el navegador. Sin ninguna
     (la primera vez), una frase y tres líneas de qué se puede hacer.
   - "mixtape" lleva al inicio, y herramientas tiene "← descargar".
   - Teclado: ↑ ↓ por los resultados, espacio escucha, Enter descarga.
23. **Cola de reproducción a la vista**:
   - Se abre con su icono en la barra (en ventana estrecha, desde "⋯") o pulsando "siguiente · …" en "sonando". Es la cola
     entera: lo que ya sonó, atenuado; lo que suena, con su color; y lo que viene. Se abre por la que suena.
   - Arrastrar (o ↑ / ↓ en el asa) ordena, × quita y pulsar una canción salta a ella. La que suena no se puede quitar.
     Quitar de la cola no toca la carpeta ni la biblioteca.
   - **"reproducir a continuación"** en el "⋯" de cada canción de la biblioteca: entra justo detrás de la que suena, y la barra
     lo dice un momento. Si ya estaba en la cola, se mueve: una canción nunca está dos veces. Si no hay nada puesto, suena ya.
   - Una cola tocada a mano conserva su orden: de la carpeta de la que salió solo le llegan las canciones nuevas (al final) y las
     que se quitan. Reordenar la carpeta ya no la cambia (hasta que se empieza otra). Reglas en `playQueue.ts`, con tests.
   - Con aleatorio, ordenar a mano cambia solo la baraja; al desactivarlo se vuelve al orden de la lista, sin las quitadas.
   - **Al recargar** vuelven la cola, la canción, el segundo y el aleatorio, en pausa: el navegador no deja sonar sin un clic.
     En localStorage van solo los ids y la posición (`savedPlayback.ts`, con tests); lo demás se pide a `GET /api/tracks`, así que
     una canción borrada no vuelve. Cerrar con × lo olvida. Con dos pestañas abiertas, vale lo último que cambió.
