// Exportación: convierte los originales a MP3 o M4A, normaliza el volumen y escribe en el destino.
// Solo servidor.
import { spawn } from "node:child_process";
import { constants } from "node:fs";
import { access, lstat, mkdir, readdir, statfs, writeFile } from "node:fs/promises";
import path from "node:path";
import type { StoredTrack } from "./db";
import { EXPORT_DIR } from "./paths";
import { loudnormFilter, safeFileName, trackFileName, type ExportFormat } from "./exportFormat";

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

type Tags = { title: string; artist: string; album: string; track: string };

async function convert(
  input: string,
  output: string,
  format: ExportFormat,
  filter: string | null,
  tags: Tags,
): Promise<void> {
  const codec =
    format === "mp3"
      ? ["-c:a", "libmp3lame", "-q:a", "0", "-id3v2_version", "3", "-write_id3v1", "1"] // MP3 VBR V0
      : ["-c:a", await getAacEncoder(), "-b:a", "256k", "-movflags", "+faststart"]; // AAC 256 kbps

  const args = [
    "-hide_banner", "-nostats", "-y",
    "-i", input,
    "-vn", // solo audio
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
    const child = spawn("ffmpeg", args);
    let stderr = "";
    child.stderr.on("data", (c: Buffer) => (stderr += c.toString()));
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0 ? resolve() : reject(new Error(stderr.trim().split("\n").pop() || "ffmpeg falló")),
    );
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
  | { type: "progress"; done: number; total: number; title: string }
  | { type: "done"; total: number; folder: string }
  | { type: "error"; message: string };

// Exporta canción a canción y va avisando del progreso.
export async function runExport(opts: ExportOptions, emit: (e: ExportEvent) => void): Promise<void> {
  const { tracks, format } = opts;
  const total = tracks.length;
  const folder = await createUniqueFolder(opts.destination.path, opts.name);
  emit({ type: "start", total, folder });

  const playlist = ["#EXTM3U"];
  for (const [i, track] of tracks.entries()) {
    if (opts.signal?.aborted) throw new Error("Exportación cancelada");
    emit({ type: "progress", done: i, total, title: track.title });

    const fileName = trackFileName(i + 1, total, track.title, format);
    await convert(track.filePath, path.join(folder, fileName), format, opts.normalize ? loudnormFilter(track.loudness) : null, {
      title: track.title,
      artist: track.artist,
      album: opts.name,
      track: `${i + 1}/${total}`,
    });
    playlist.push(`#EXTINF:${track.duration ?? -1},${track.artist} - ${track.title}`, fileName);
  }

  // Lista de reproducción para estéreos que leen .m3u (el iPod no la necesita)
  if (format === "mp3") {
    await writeFile(path.join(folder, `${safeFileName(opts.name)}.m3u8`), playlist.join("\n") + "\n");
  }
  emit({ type: "done", total, folder });
}
