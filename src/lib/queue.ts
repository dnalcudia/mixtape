// Cola de descargas en memoria. Solo servidor.
//
// Vive dentro del proceso de Node mientras `npm run dev` siga corriendo:
// - si cierras la pestaña del navegador, las descargas continúan;
// - si paras el servidor, lo pendiente se pierde (lo ya descargado queda en SQLite).
import { EventEmitter } from "node:events";
import { analyzeFile } from "./analysis";
import { downloadAudio, measureLoudness } from "./audio";
import { findCover } from "./covers";
import { addTracksToPlaylist, ensureSourcePlaylist, hasTrack, nextPosition, saveTrack, saveTrackKey } from "./db";
import type { QueueJob, Track } from "./types";

const CONCURRENCY = 2; // descargas simultáneas (más puede hacer que YouTube limite)

class DownloadQueue {
  private jobs = new Map<string, QueueJob>(); // Map conserva el orden de inserción
  private tracks = new Map<string, Track>();
  // Si la canción vino de una playlist: a qué carpeta va y en qué posición (el orden de la playlist)
  private destinations = new Map<string, { playlistId: number; position: number }>();
  private running = 0;
  // Avisa a quien escuche (las conexiones SSE) cada vez que algo cambia.
  readonly events = new EventEmitter();

  constructor() {
    this.events.setMaxListeners(50);
  }

  snapshot(): QueueJob[] {
    return [...this.jobs.values()];
  }

  // Añade canciones. Las ya descargadas o ya en cola no se repiten.
  // Con playlist, todas van a su carpeta (creada la primera vez); las que ya estaban en la biblioteca, al momento.
  add(tracks: Track[], playlist?: { sourceId: string; name: string }): void {
    const playlistId = playlist ? ensureSourcePlaylist(playlist.sourceId, playlist.name) : null;
    const start = playlistId ? nextPosition(playlistId) : 0;

    tracks.forEach((track, i) => {
      if (playlistId) {
        if (hasTrack(track.id)) addTracksToPlaylist(playlistId, [track.id], start + i);
        else this.destinations.set(track.id, { playlistId, position: start + i });
      }
      const existing = this.jobs.get(track.id);
      // Ya en marcha: no se repite. Las terminadas se vuelven a evaluar
      // (si se borró de la biblioteca, se puede descargar otra vez).
      if (existing && ["queued", "downloading", "measuring"].includes(existing.status)) return;

      const job: QueueJob = {
        id: track.id,
        title: track.title,
        artist: track.artist,
        status: hasTrack(track.id) ? "skipped" : "queued",
        progress: hasTrack(track.id) ? 100 : 0,
      };
      this.jobs.delete(track.id); // al reintentar, pasa al final de la lista
      this.jobs.set(track.id, job);
      this.tracks.set(track.id, track);
    });
    this.changed();
    this.next();
  }

  // Quita de la lista lo terminado (hechas, saltadas y con error).
  clearFinished(): void {
    for (const [id, job] of this.jobs) {
      if (["done", "skipped", "error"].includes(job.status)) this.jobs.delete(id);
    }
    this.changed();
  }

  private update(id: string, changes: Partial<QueueJob>): void {
    const job = this.jobs.get(id);
    if (!job) return;
    // Objeto nuevo en lugar de mutar: quien tenga el anterior no ve cambios a medias.
    this.jobs.set(id, { ...job, ...changes });
    this.changed();
  }

  private changed(): void {
    this.events.emit("change", this.snapshot());
  }

  // Arranca trabajos mientras haya hueco.
  private next(): void {
    while (this.running < CONCURRENCY) {
      const job = [...this.jobs.values()].find((j) => j.status === "queued");
      if (!job) return;
      this.running++;
      this.process(job.id).finally(() => {
        this.running--;
        this.next();
      });
    }
  }

  private async process(id: string): Promise<void> {
    const track = this.tracks.get(id)!;
    try {
      this.update(id, { status: "downloading", progress: 0 });

      // El progreso llega muchas veces por segundo: solo avisamos si sube al menos 1 %.
      let last = 0;
      const { filePath, codec } = await downloadAudio(track.url, (percent) => {
        if (percent - last >= 1 || percent === 100) {
          last = percent;
          this.update(id, { progress: percent });
        }
      });

      this.update(id, { status: "measuring", progress: 100 });
      // A la vez, tonalidad y BPM: tarda menos que medir el volumen, así que no alarga la descarga.
      // Si falla o falta Essentia, la canción entra igual y se puede analizar después desde la biblioteca.
      const [loudness, analysis] = await Promise.all([
        measureLoudness(filePath),
        analyzeFile(filePath).catch((err: Error) => {
          console.warn(`No se pudo analizar «${track.title}»:`, err.message);
          return null;
        }),
      ]);

      saveTrack({
        id,
        title: track.title,
        artist: track.artist,
        originalTitle: track.originalTitle,
        duration: track.duration,
        filePath,
        codec,
        loudness,
      });
      if (analysis) saveTrackKey(id, analysis.key, analysis.strength, analysis.bpm);
      const destination = this.destinations.get(id);
      if (destination) {
        addTracksToPlaylist(destination.playlistId, [id], destination.position);
        this.destinations.delete(id);
      }
      await findCover({ id, title: track.title, artist: track.artist }); // si no aparece, la canción queda igual de lista
      this.update(id, { status: "done" });
    } catch (err) {
      this.update(id, { status: "error", error: (err as Error).message });
    }
  }
}

// Una sola cola para todo el servidor, que sobrevive a las recargas de desarrollo.
const globalForQueue = globalThis as unknown as { mixtapeQueue?: DownloadQueue };
export const queue = (globalForQueue.mixtapeQueue ??= new DownloadQueue());
