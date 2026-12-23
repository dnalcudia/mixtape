// Exportación: convierte los originales a MP3 o M4A, normaliza el volumen y escribe en el destino.
// Solo servidor.
import { spawn } from "node:child_process";
import { constants, createReadStream, createWriteStream } from "node:fs";
import { access, lstat, mkdir, mkdtemp, readdir, rm, rmdir, statfs, writeFile } from "node:fs/promises";
import { availableParallelism, tmpdir } from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import type { StoredTrack } from "./db";
import { EXPORT_DIR } from "./paths";
import type { ErrorCode } from "@/i18n/dictionaries";
import { loudnormFilter, safeFileName, trackFileNames, type ExportFormat } from "./exportFormat";
import { coverFile } from "./covers";
import { friendlyToolError } from "./friendlyError";
import { orderedPool } from "./orderedPool";

// Canciones que se convierten a la vez: la mitad de los núcleos (como mucho 4), para que el Mac siga respondiendo
const CONCURRENCY = Math.max(1, Math.min(4, Math.floor(availableParallelism() / 2)));

export type Destination = {
  id: string; // "local" o el nombre de la unidad
  label: string;
  path: string;
  free: number; // bytes libres
};

async function freeBytes(dir: string): Promise<number> {
  const s = await statfs(dir);
  return s.bavail * s.bsize;
}

// Destinos posibles: la carpeta local y cada unidad montada en /Volumes donde se pueda escribir.
// El navegador solo elige un id de esta lista: nunca manda una ruta, así no puede escribir donde quiera.
export async function listDestinations(): Promise<Destination[]> {
  const destinations: Destination[] = [
    { id: "local", label: "carpeta local", path: EXPORT_DIR, free: await freeBytes(EXPORT_DIR) },
  ];

  const names = await readdir("/Volumes").catch(() => []);
  for (const name of names) {
    const dir = path.join("/Volumes", name);
    try {
      // "Macintosh HD" es un enlace al disco del sistema: se omite
      if ((await lstat(dir)).isSymbolicLink()) continue;
      await access(dir, constants.W_OK);
      destinations.push({ id: name, label: name, path: dir, free: await freeBytes(dir) });
    } catch {
      // sin permiso de escritura o desmontada mientras tanto: se omite
    }
  }
  return destinations;
}

export async function findDestination(id: string): Promise<Destination | undefined> {
  return (await listDestinations()).find((d) => d.id === id);
}

// ¿Está el codificador AAC de Apple (mejor calidad)? Si no, se usa el AAC de ffmpeg.
let aacEncoder: Promise<string> | undefined;
function getAacEncoder(): Promise<string> {
  aacEncoder ??= new Promise((resolve) => {
    const child = spawn("ffmpeg", ["-hide_banner", "-encoders"]);
    let out = "";
    child.stdout.on("data", (c: Buffer) => (out += c.toString()));
    child.on("close", () => resolve(/\baac_at\b/.test(out) ? "aac_at" : "aac"));
    child.on("error", () => resolve("aac"));
  });
  return aacEncoder;
}

// Un fallo que afecta a todas las canciones (USB desconectado, sin espacio, sin ffmpeg…): para la exportación.
// Cualquier otro error es de una sola canción y se sigue con las demás.
class ExportStopped extends Error {
  constructor(code: ErrorCode) {
    super(code);
  }
}

type Tags = { title: string; artist: string; album: string; track: string };

async function convert(
  input: string,
  output: string,
  format: ExportFormat,
  filter: string | null,
  tags: Tags,
  cover: string | null, // archivo JPEG
  signal?: AbortSignal,
): Promise<void> {
  const codec =
    format === "mp3"
      ? ["-c:a", "libmp3lame", "-q:a", "0", "-id3v2_version", "3", "-write_id3v1", "1"] // MP3 VBR V0
      : ["-c:a", await getAacEncoder(), "-b:a", "256k", "-movflags", "+faststart"]; // AAC 256 kbps

  const args = [
    "-hide_banner", "-nostats", "-y",
    "-i", input,
    // La portada es una segunda entrada: va dentro del archivo como una "pista de vídeo" de una sola imagen,
    // marcada como carátula (attached_pic)
    ...(cover ? ["-i", cover, "-map", "0:a:0", "-map", "1:v:0", "-c:v", "copy", "-disposition:v:0", "attached_pic"] : ["-vn"]),
    "-map_metadata", "-1", // descarta las etiquetas de YouTube; ponemos las nuestras
    ...(filter ? ["-af", filter] : []),
    "-ar", "44100", // loudnorm sube a 192 kHz internamente: volvemos al estándar de CD
    ...codec,
    "-metadata", `title=${tags.title}`,
    "-metadata", `artist=${tags.artist}`,
    "-metadata", `album=${tags.album}`,
    "-metadata", `album_artist=Varios artistas`,
    "-metadata", `track=${tags.track}`,
    "-metadata", "compilation=1", // el iPod agrupa todo el mix como un solo álbum
    output,
  ];

  await new Promise<void>((resolve, reject) => {
    const child = spawn("ffmpeg", args, { signal }); // al cancelar, Node mata el proceso
    let stderr = "";
    child.stderr.on("data", (c: Buffer) => (stderr += c.toString()));
    child.on("error", (err: NodeJS.ErrnoException) =>
      // Sin ffmpeg no se convierte ninguna: no es cosa de esta canción
      reject(err.code === "ENOENT" ? new ExportStopped(friendlyToolError("ffmpeg", "", err.code)) : err),
    );
    child.on("close", (code) => {
      if (code === 0) resolve();
      else if (/no space left/i.test(stderr)) reject(new ExportStopped("noSpace"));
      else reject(new Error(stderr.trim().split("\n").pop() || "ffmpegFailed"));
    });
  });
}

// Carpeta nueva; si ya existe "mixtape", usa "mixtape (2)", etc.
async function createUniqueFolder(parent: string, name: string): Promise<string> {
  const base = safeFileName(name);
  for (let n = 1; ; n++) {
    const dir = path.join(parent, n === 1 ? base : `${base} (${n})`);
    try {
      await mkdir(dir); // falla si ya existe
      return dir;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
    }
  }
}

export type ExportOptions = {
  tracks: StoredTrack[]; // en el orden en que se grabarán
  name: string;
  format: ExportFormat;
  destination: Destination;
  normalize: boolean;
  signal?: AbortSignal; // para parar si el navegador se desconecta
};

export type ExportEvent =
  | { type: "start"; total: number; folder: string }
  | { type: "progress"; done: number; saved: number; total: number; title: string }
  | { type: "done"; total: number; folder: string; failed: string[] } // total = guardadas; failed = títulos que no se pudieron
  | { type: "error"; message: string };

// Exporta y va avisando del progreso.
//
// Convertir es lo lento (CPU) y se hace en paralelo, en una carpeta temporal del Mac. Copiar al destino va de una en una
// y en orden: muchos estéreos tocan las canciones en el orden en que se escribieron en el USB, no por su nombre.
// Además, en el destino solo aparecen canciones completas.
export async function runExport(opts: ExportOptions, emit: (e: ExportEvent) => void): Promise<void> {
  const { tracks, format, signal } = opts;
  const total = tracks.length;
  const folder = await createUniqueFolder(opts.destination.path, opts.name);
  emit({ type: "start", total, folder });

  const temp = await mkdtemp(path.join(tmpdir(), "mixtape-"));
  const playlist = ["#EXTM3U"];
  const fileNames = trackFileNames(tracks, format);
  const failed: string[] = [];
  const written: string[] = []; // archivos creados en el destino

  try {
    await orderedPool(
      tracks,
      CONCURRENCY,
      async (track, i) => {
        signal?.throwIfAborted();
        const fileName = fileNames[i];
        const file = path.join(temp, fileName);
        await convert(
          track.filePath,
          file,
          format,
          opts.normalize ? loudnormFilter(track.loudness) : null,
          { title: track.title, artist: track.artist, album: opts.name, track: `${i + 1}/${total}` },
          await coverFor(track),
          signal,
        );
        return { file, fileName };
      },
      async (outcome, track, i) => {
        if (signal?.aborted) throw new ExportStopped("exportCancelled");
        if ("error" in outcome) {
          if (outcome.error instanceof ExportStopped) throw outcome.error;
          console.error(`No se pudo exportar «${track.title}»:`, outcome.error);
          failed.push(track.title);
        } else {
          await copyToDestination(outcome.value.file, path.join(folder, outcome.value.fileName), signal);
          await rm(outcome.value.file, { force: true });
          playlist.push(`#EXTINF:${track.duration ?? -1},${track.artist} - ${track.title}`, outcome.value.fileName);
          written.push(outcome.value.fileName);
        }
        emit({ type: "progress", done: i + 1, saved: written.length, total, title: tracks[i + 1]?.title ?? "" });
      },
    );
    if (written.length === 0) throw new ExportStopped("ffmpegFailed"); // no se salvó ninguna: no es "listo"
  } finally {
    await rm(temp, { recursive: true, force: true });
    // También si se canceló o se paró a medias: lo que ya está en el destino se queda, con su lista al día.
    // Si no se guardó nada, la carpeta nueva sobra (rmdir solo borra carpetas vacías).
    if (written.length === 0) await rmdir(folder).catch(() => {});
    else if (format === "mp3") {
      // Lista de reproducción para estéreos que leen .m3u (el iPod no la necesita)
      const listName = `${safeFileName(opts.name)}.m3u8`;
      await writeFile(path.join(folder, listName), playlist.join("\n") + "\n").catch(() => {});
      written.push(listName);
    }
    // En FAT32, macOS guarda sus atributos en archivos aparte ("._canción.mp3") y algunos estéreos los muestran como
    // pistas rotas. Se borran al final y no tras cada canción: el hueco lo podría ocupar otra y cambiar el orden.
    for (const name of written) await rm(path.join(folder, `._${name}`), { force: true }).catch(() => {});
  }
  emit({ type: "done", total: tracks.length - failed.length, folder, failed });
}

// Portada de la canción, si la tiene y el archivo sigue ahí (sin ella se exporta igual)
async function coverFor(track: StoredTrack): Promise<string | null> {
  if (!track.cover) return null;
  const file = coverFile(track.id, "large");
  return access(file).then(
    () => file,
    () => null,
  );
}

// Con streams y no con copyFile, para poder cancelar a mitad de una canción.
async function copyToDestination(from: string, to: string, signal?: AbortSignal): Promise<void> {
  try {
    await pipeline(createReadStream(from), createWriteStream(to), { signal });
  } catch (err) {
    await rm(to, { force: true }).catch(() => {}); // sin canciones a medias
    if (signal?.aborted) throw new ExportStopped("exportCancelled");
    // Si no se puede escribir, tampoco se podrá con las siguientes
    throw new ExportStopped((err as NodeJS.ErrnoException).code === "ENOSPC" ? "noSpace" : "destinationGone");
  }
}
