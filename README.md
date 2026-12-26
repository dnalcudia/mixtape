# mixtape

App **local** para pasar música de YouTube a un USB (para el coche) o a un iPod. Descarga el audio, limpia los
títulos ("Lyric Video", "Official Audio", el artista repetido…) y lo exporta en MP3 o M4A con el volumen igualado.

Funciona solo en tu ordenador (`127.0.0.1`): no hay servidor, cuentas ni nube. Hecha con Next.js, React, Tailwind
y SQLite como proyecto para aprender.

![Una carpeta sonando, con las ondas que siguen la música y el reproductor abajo](docs/screenshots/carpeta.png)

> **Uso personal.** Descarga solo contenido que tengas derecho a guardar. Descargar de YouTube puede ir contra sus
> condiciones de uso y contra los derechos de autor según tu país. Tú eres responsable de lo que haces con la app.

## Qué hace

- **Buscar y descargar**
  - Escribe una canción o un artista, o pega el enlace de una canción o playlist. Busca primero en YouTube Music (el audio
    del disco) y perdona erratas.
  - **Escucha 30 segundos** antes de decidir, y descarga con un clic en la carpeta que elijas.
  - Avisa de las que ya tienes. Mientras unas se descargan puedes añadir otras, cancelar o reintentar, y la cola se ve en
    toda la app.
  - Cada canción llega con título limpio, portada, volumen medido y, si instalas el análisis, tonalidad y BPM.
- **Biblioteca**: busca, ordena y organiza en carpetas; dentro de una carpeta, arrastra las canciones para ponerlas en tu
  orden. Una playlist descargada se convierte en carpeta.
- **Reproductor**
  - Aleatorio, volumen igualado y fundido entre canciones. La cola sigue los cambios de la carpeta que suena.
  - **Cola a la vista**: arrastra para ordenarla, quita canciones o pon una «a continuación» desde su menú. Al recargar la
    página sigue donde estabas: misma cola, misma canción y mismo segundo.
  - Ondas de fondo que siguen el ritmo, con el color de la portada.
  - Pantalla **sonando**: la portada en grande y, si no tocas nada, un modo reposo solo con ella y las ondas.
- **Exportar**
  - **USB**: MP3, nombres de archivo compatibles con FAT32, en el orden de tu biblioteca y con lista `.m3u8`.
  - **iPod**: M4A (AAC) en una carpeta para sincronizar con Finder / Música.
  - Con la portada dentro de cada archivo y el volumen igualado a −14 LUFS, para que no haya saltos entre canciones.
  - Orden armónico opcional: por tonalidad, para que cada canción encaje con la siguiente.
- **Herramientas**: comprueba e instala o actualiza yt-dlp y ffmpeg desde la propia app.
- **Idiomas**: la interfaz está en español, inglés y japonés. Sale en el idioma de tu navegador y se cambia
  arriba ("es · en · ja").

### Teclado

| Tecla | Qué hace |
|---|---|
| `/` | ir al buscador |
| `espacio` | pausa / sigue |
| `←` `→` | 5 segundos atrás o adelante |
| `Mayús` + `←` `→` | canción anterior o siguiente |
| `Mayús` + `↑` `↓` | volumen |
| `↑` `↓` en los resultados | moverse; `espacio` escucha y `Enter` descarga |

## Capturas

*Son de una versión anterior: el diseño ha cambiado (portadas, color y la pantalla «sonando»).*

| Descargar | Biblioteca |
|---|---|
| ![Búsqueda por texto: resultados de YouTube con título y artista ya limpios](docs/screenshots/descargar.png) | ![Biblioteca: búsqueda, orden por columna y reproducción](docs/screenshots/biblioteca.png) |
| **Exportar** | **Herramientas** |
| ![Exportar: origen, formato MP3 o M4A, destino y volumen igualado](docs/screenshots/exportar.png) | ![Herramientas: versiones de yt-dlp y ffmpeg, con instalar y actualizar](docs/screenshots/herramientas.png) |

## Requisitos

| Qué | Para qué | Cómo |
|---|---|---|
| macOS (probado), o Linux | — | En Windows debería funcionar con WSL, sin probar. |
| [Node.js](https://nodejs.org) 20 o superior (recomendado 24) | ejecutar la app | `brew install node`, o el instalador de nodejs.org |
| [Homebrew](https://brew.sh) | instalar y actualizar lo de abajo | ver brew.sh (una vez, desde la Terminal) |
| [yt-dlp](https://github.com/yt-dlp/yt-dlp) | descargar el audio | `brew install yt-dlp`, o desde la app |
| [ffmpeg](https://ffmpeg.org) | convertir y medir el volumen | `brew install ffmpeg`, o desde la app |
| Python 3 + [Essentia](https://essentia.upf.edu) (opcional) | detectar tonalidad y BPM, para el orden armónico | `npm run setup:analysis` |

## Instalación

```bash
git clone https://github.com/dnalcudia/mixtape.git
cd mixtape
npm install
```

Si te faltan yt-dlp o ffmpeg, puedes instalarlos ahora (`brew install yt-dlp ffmpeg`) o después desde la app.

Opcional, para detectar tonalidad y BPM y ordenar los mixes por tonalidad (rueda de Camelot): `npm run setup:analysis`. Crea un entorno
de Python dentro del proyecto (`.venv`) con [Essentia](https://essentia.upf.edu), una librería abierta de
análisis de audio (licencia AGPL; la app solo la ejecuta, no la incluye).

## Uso

```bash
npm run dev
```

Abre **http://127.0.0.1:3000**.

- La primera vez, mira el pie de la pantalla de inicio: si falta alguna herramienta, aparece en rojo. Pulsa sobre él
  para ir a **herramientas** e instalarla con un clic.
- Para que vaya más rápido en el día a día, usa la versión optimizada:

  ```bash
  npm run build
  npm start
  ```

Para pararla: `Ctrl + C` en la Terminal.

### Pasar la música

- **USB**: conéctalo, ve a **exportar**, elige qué canciones (o una carpeta), el formato MP3 y el USB como destino.
- **iPod**: elige M4A y exporta a una carpeta local. Luego, en Finder (o en la app Música), arrastra esa carpeta a tu
  biblioteca y sincroniza el iPod. Los iPod no aceptan copiar archivos a mano.

## Mantenerla al día

- **Si una descarga falla**, casi siempre es porque YouTube cambió algo. Ve a **herramientas → yt-dlp → actualizar**
  (o `brew upgrade yt-dlp`).
- **Actualizar la app**: `git pull && npm install`.
- Las herramientas instaladas fuera de Homebrew salen como "a mano": actualízalas por tu cuenta.

## Tus datos

Todo se guarda dentro del proyecto, en `data/`, que **no se sube a Git**:

```
data/
  audio/       el audio original de cada canción (<id>.opus / <id>.m4a)
  covers/      las portadas
  exports/     lo exportado a "carpeta local"
  mixtape.db   la biblioteca (SQLite): títulos, artistas, carpetas
```

Para empezar de cero, para la app y borra `data/`. Para hacer una copia de seguridad, copia esa carpeta.

La app no tiene servidor propio ni recoge nada, pero para funcionar habla con otros servicios:

- **YouTube y YouTube Music**: lo que buscas y descargas, y el título y artista de cada canción para encontrar su portada.
- **Google**: las portadas de los resultados de búsqueda.
- **Apple**: el título y el artista de una canción cuando pulsas para escuchar su avance de 30 segundos. Solo entonces.

## Seguridad

La app no tiene usuarios ni contraseñas, así que se protege de otra forma:

- Escucha **solo en 127.0.0.1**: otros equipos de tu red no pueden entrar. **No la publiques en internet** ni cambies `-H 127.0.0.1`.
- `src/proxy.ts` rechaza las peticiones que no vienen de la propia app. Así, una web que visites no puede
  mandarle órdenes (CSRF) ni leer sus respuestas haciéndose pasar por `localhost` (DNS rebinding).
- Los datos que llegan del navegador se validan, y los comandos externos (yt-dlp, ffmpeg, brew) se lanzan con
  argumentos fijos, nunca con texto libre en una shell.
- De tu biblioteca solo se borran archivos dentro de `data/audio` y `data/covers`. Al exportar, solo lo que creó esa misma
  exportación (temporales y canciones a medias): nunca lo que ya había en el USB.

## Desarrollo

```bash
npm test          # tests (Vitest)
npm run lint      # ESLint
npx tsc --noEmit  # comprobar tipos
```

- `docs/SPEC.md`: qué hace cada fase y por qué.
- Código en inglés; interfaz, comentarios y documentación en español.
- Si cambias `src/lib/queue.ts`, `audio.ts` o `db.ts`, reinicia `npm run dev`: se guardan en memoria entre recargas.

| Carpeta | Contenido |
|---|---|
| `src/app/` | páginas (`/`, `/library`, `/export`, `/tools`) y API (`/api/...`) |
| `src/components/` | componentes de React (buscador, reproductor, biblioteca, exportador…) |
| `src/lib/` | lógica de servidor: base de datos, cola de descargas, ffmpeg, limpieza de títulos |
| `src/proxy.ts` | la "puerta" que filtra peticiones |

## Licencia

[MIT](LICENSE): puedes usar, copiar y modificar el código libremente, manteniendo el aviso de copyright.
