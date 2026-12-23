// Descarga con yt-dlp y medición de volumen con ffmpeg. Solo servidor.
// Usa `spawn` (no execFile) para leer la salida mientras el programa sigue corriendo.
import { spawn } from "node:child_process";
import { readdir, unlink } from "node:fs/promises";
import path from "node:path";
import { AUDIO_DIR } from "./paths";
import { friendlyToolError } from "./friendlyError";

// Volumen objetivo para todas las canciones al exportar (estándar de Spotify/YouTube).
export const TARGET_LUFS = -14;
export const TARGET_TRUE_PEAK = -1;
export const TARGET_LRA = 11;

// Lo que mide el filtro loudnorm de ffmpeg (se usa en la segunda pasada al exportar).
export type Loudness = {
  integrated: number; // volumen percibido (LUFS)
  truePeak: number; // pico real (dBTP)
  range: number; // rango dinámico (LU)
  threshold: number;
  offset: number;
};

type DownloadResult = { filePath: string; codec: string };

// Descarga el mejor audio sin convertirlo. onProgress recibe 0–100. signal: para cancelarla a medias.
export function downloadAudio(
  url: string,
  onProgress: (percent: number) => void,
  signal: AbortSignal,
): Promise<DownloadResult> {
  const args = [
    "-f",
    "bestaudio", // la mejor pista de audio (normalmente Opus ~160 kbps)
    "-x", // quedarse solo con el audio, sin recodificar (webm → .opus)
    "--no-playlist",
    "--no-warnings",
    "--progress", // --print activa el modo silencioso; esto vuelve a mostrar el progreso
    "--newline", // una línea por actualización de progreso
    "--progress-template",
    "download:PROGRESS %(progress._percent_str)s",
    "--print",
    "after_move:FILE %(filepath)s",
    "-o",
    path.join(AUDIO_DIR, "%(id)s.%(ext)s"),
    url,
  ];

  return new Promise((resolve, reject) => {
    const child = spawn("yt-dlp", args, { signal }); // al cancelar, Node termina el proceso
    let filePath = "";
    let stderr = "";

    // stdout llega a trozos: se acumula y se procesa línea a línea.
    let buffer = "";
    child.stdout.on("data", (chunk: Buffer) => {
      buffer += chunk.toString();
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const progress = line.match(/^PROGRESS\s+([\d.]+)%/);
        if (progress) onProgress(Number(progress[1]));
        if (line.startsWith("FILE ")) filePath = line.slice(5).trim();
      }
    });
    child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()));

    // Errores traducidos a algo comprensible (ver friendlyError.ts)
    child.on("error", (err: NodeJS.ErrnoException) => reject(new Error(friendlyToolError("yt-dlp", "", err.code))));
    child.on("close", (code) => {
      if (code !== 0 || !filePath) return reject(new Error(friendlyToolError("yt-dlp", stderr)));
      const ext = path.extname(filePath).slice(1);
      resolve({ filePath, codec: ext === "m4a" ? "aac" : ext });
    });
  });
}

// Borra lo que dejó una descarga cancelada (<id>.webm.part, <id>.opus…). El id ya está validado: 11 letras, sin rutas.
export async function removeDownload(id: string): Promise<void> {
  const files = (await readdir(AUDIO_DIR)).filter((name) => name.startsWith(`${id}.`));
  await Promise.all(files.map((name) => unlink(path.join(AUDIO_DIR, name)).catch(() => {})));
}

// Primera pasada de loudnorm: analiza la canción sin escribir nada (-f null).
export function measureLoudness(filePath: string): Promise<Loudness> {
  const filter = `loudnorm=I=${TARGET_LUFS}:TP=${TARGET_TRUE_PEAK}:LRA=${TARGET_LRA}:print_format=json`;
  const args = ["-hide_banner", "-nostats", "-i", filePath, "-af", filter, "-f", "null", "-"];

  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", args);
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
    child.on("error", (err: NodeJS.ErrnoException) => reject(new Error(friendlyToolError("ffmpeg", "", err.code))));
    child.on("close", (code) => {
      // ffmpeg imprime el JSON del análisis al final de stderr
      const json = stderr.slice(stderr.lastIndexOf("{"), stderr.lastIndexOf("}") + 1);
      if (code !== 0 || !json) return reject(new Error(friendlyToolError("ffmpeg", stderr)));
      const m = JSON.parse(json);
      resolve({
        integrated: Number(m.input_i),
        truePeak: Number(m.input_tp),
        range: Number(m.input_lra),
        threshold: Number(m.input_thresh),
        offset: Number(m.target_offset),
      });
    });
  });
}
