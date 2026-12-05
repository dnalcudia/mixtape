"use client";
// "use client" convierte este archivo en un Client Component: se envía al navegador
// y puede usar estado (useState) y eventos (onSubmit, onChange). No puede usar Node.

import { useState } from "react";
import type { ApiError, Track, UrlInfo } from "@/lib/types";

// Una fila de la vista previa: la canción más lo que el usuario puede cambiar.
type PreviewRow = Track & { selected: boolean; duplicate: boolean };

// Marca como duplicadas las canciones con el mismo título y artista que una anterior
// (p. ej. "Lyric Video" y "Video Oficial" de la misma canción) y las deja desmarcadas.
function toRows(tracks: Track[]): PreviewRow[] {
  const seen = new Set<string>();
  return tracks.map((track) => {
    const key = `${track.title}|${track.artist}`.toLowerCase();
    const duplicate = seen.has(key);
    seen.add(key);
    return { ...track, selected: !duplicate, duplicate };
  });
}

type Status =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "error"; message: string }
  | { state: "ready"; kind: UrlInfo["kind"]; title: string };

// 177 → "2:57"
function formatDuration(seconds: number | null): string {
  if (seconds == null) return "–";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(Math.floor(seconds % 60)).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

export default function UrlPreview() {
  const [url, setUrl] = useState("");
  const [status, setStatus] = useState<Status>({ state: "idle" });
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [sending, setSending] = useState(false);
  const [queueError, setQueueError] = useState<string | null>(null);

  // Manda las canciones elegidas (con los títulos ya editados) a la cola del servidor.
  // El progreso no se sigue aquí: lo muestra <DownloadQueue />, que escucha al servidor por su cuenta.
  async function handleDownload() {
    setSending(true);
    setQueueError(null);
    const tracks: Track[] = selected; // el campo extra "selected" lo ignora el servidor
    const response = await fetch("/api/queue", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tracks }),
    });
    setSending(false);

    if (!response.ok) {
      const data: ApiError = await response.json();
      setQueueError(data.error);
      return;
    }
    // Listo: vaciamos la vista previa para la siguiente búsqueda.
    setRows([]);
    setUrl("");
    setStatus({ state: "idle" });
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); // evita que el formulario recargue la página
    setStatus({ state: "loading" });
    setRows([]);

    // Llama a nuestro Route Handler (src/app/api/info/route.ts)
    const response = await fetch(`/api/info?url=${encodeURIComponent(url)}`);
    const data: UrlInfo | ApiError = await response.json();

    if ("error" in data) {
      setStatus({ state: "error", message: data.error });
      return;
    }
    setRows(toRows(data.tracks));
    setStatus({ state: "ready", kind: data.kind, title: data.title });
  }

  // Cambia un campo de una fila sin modificar el array original (el estado de React es inmutable).
  function updateRow(id: string, changes: Partial<PreviewRow>) {
    setRows((current) => current.map((r) => (r.id === id ? { ...r, ...changes } : r)));
  }

  const selected = rows.filter((r) => r.selected);
  const allSelected = rows.length > 0 && selected.length === rows.length;
  const totalDuration = selected.reduce((sum, r) => sum + (r.duration ?? 0), 0);

  return (
    <section className="flex flex-col gap-10">
      <form onSubmit={handleSubmit} className="flex items-center gap-4 border-b border-neutral-800 focus-within:border-neutral-500">
        <input
          type="url"
          required
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="enlace de youtube"
          className="flex-1 bg-transparent py-3 outline-none placeholder:text-neutral-600"
          aria-label="Enlace de YouTube"
        />
        <button
          type="submit"
          disabled={status.state === "loading"}
          className="text-neutral-400 hover:text-white disabled:text-neutral-600"
        >
          {status.state === "loading" ? "buscando…" : "ver"}
        </button>
      </form>

      {status.state === "error" && <p className="text-red-400">{status.message}</p>}

      {status.state === "ready" && (
        <div className="flex flex-col gap-4">
          <div className="flex items-baseline justify-between gap-4 text-neutral-500">
            <span className="truncate">
              {status.kind === "playlist" ? status.title : "canción"}
            </span>
            <span className="shrink-0 tabular-nums">
              {selected.length}/{rows.length} · {formatDuration(totalDuration)}
            </span>
          </div>

          {rows.length > 1 && (
            <label className="flex w-fit cursor-pointer items-center gap-3 text-neutral-500 hover:text-neutral-300">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={(e) => setRows(rows.map((r) => ({ ...r, selected: e.target.checked })))}
                className="accent-neutral-200"
              />
              todas
            </label>
          )}

          <ul className="flex flex-col">
            {rows.map((row) => (
              <li
                key={row.id}
                className={`flex items-center gap-3 border-t border-neutral-900 py-2.5 ${row.selected ? "" : "opacity-40"}`}
              >
                <input
                  type="checkbox"
                  checked={row.selected}
                  onChange={(e) => updateRow(row.id, { selected: e.target.checked })}
                  aria-label={`Seleccionar ${row.title}`}
                  className="accent-neutral-200"
                />
                <div className="flex min-w-0 flex-1 flex-col">
                  <input
                    value={row.title}
                    onChange={(e) => updateRow(row.id, { title: e.target.value })}
                    title={`YouTube: ${row.originalTitle}`} // título original al pasar el ratón
                    className="truncate bg-transparent text-neutral-100 outline-none"
                    aria-label="Título"
                  />
                  <input
                    value={row.artist}
                    onChange={(e) => updateRow(row.id, { artist: e.target.value })}
                    className="truncate bg-transparent text-neutral-500 outline-none"
                    aria-label="Artista"
                  />
                </div>
                {row.duplicate && <span className="text-xs text-neutral-500">duplicada</span>}
                <span className="tabular-nums text-neutral-500">{formatDuration(row.duration)}</span>
              </li>
            ))}
          </ul>

          <div className="flex items-center justify-end gap-4 border-t border-neutral-900 pt-4">
            {queueError && <p className="text-red-400">{queueError}</p>}
            <button
              onClick={handleDownload}
              disabled={selected.length === 0 || sending}
              className="text-neutral-200 hover:text-white disabled:text-neutral-600"
            >
              {sending ? "enviando…" : `descargar ${selected.length} →`}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
