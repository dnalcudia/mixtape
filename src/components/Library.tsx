"use client";
// Lista de la biblioteca: búsqueda instantánea, edición en línea, borrado y reproducción.
// Recibe las canciones ya leídas por el servidor; la búsqueda filtra aquí, en el navegador.

import { useState, useTransition } from "react";
import { deleteTrack, updateTrack } from "@/app/library/actions";
import { usePlayer } from "./PlayerProvider";

export type LibraryTrack = {
  id: string;
  title: string;
  artist: string;
  originalTitle: string;
  duration: number | null;
  size: number; // bytes
  loudness: number; // LUFS medidos
  codec: string; // "opus" o "aac"
};

// "Ráuw" → "rauw": sin acentos ni mayúsculas, para buscar sin preocuparse por eso.
function normalize(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function formatDuration(seconds: number | null): string {
  if (seconds == null) return "–";
  const m = Math.floor(seconds / 60);
  return `${m}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

function formatTotal(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return h ? `${h} h ${m} min` : `${m} min`;
}

// 3094518 → "3 MB" (o "3.1 MB" con decimals = 1)
function formatSize(bytes: number, decimals = 0): string {
  return bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${(bytes / 1e6).toFixed(decimals)} MB`;
}

export default function Library({ tracks }: { tracks: LibraryTrack[] }) {
  const [query, setQuery] = useState("");

  const player = usePlayer();

  const q = normalize(query.trim());
  const visible = q
    ? tracks.filter((t) => normalize(`${t.title} ${t.artist}`).includes(q))
    : tracks;

  // Canciones con el mismo título y artista que otra (para poder limpiar duplicados)
  const counts = new Map<string, number>();
  for (const t of tracks) {
    const key = normalize(`${t.title}|${t.artist}`);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const isDuplicate = (t: LibraryTrack) => (counts.get(normalize(`${t.title}|${t.artist}`)) ?? 0) > 1;

  const totalDuration = visible.reduce((sum, t) => sum + (t.duration ?? 0), 0);
  const totalSize = visible.reduce((sum, t) => sum + t.size, 0);

  // ▶ de una fila: si ya suena, pausa / sigue; si no, cola nueva con la lista visible desde esa canción.
  function play(track: LibraryTrack) {
    if (track.id === player.currentId) player.toggle();
    else player.startQueue(visible, track, player.shuffleOn);
  }

  if (tracks.length === 0) {
    return <p className="text-neutral-600">la biblioteca está vacía</p>;
  }

  return (
    <section className="flex flex-col gap-10">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="buscar"
        className="border-b border-neutral-800 bg-transparent py-3 outline-none placeholder:text-neutral-600 focus:border-neutral-500"
        aria-label="Buscar en la biblioteca"
      />

      <div className="flex flex-col gap-4">
        <div className="flex items-baseline justify-between gap-4">
          <p className="tabular-nums text-neutral-500">
            {visible.length} {visible.length === 1 ? "canción" : "canciones"} · {formatTotal(totalDuration)} ·{" "}
            {formatSize(totalSize)}
          </p>
          {visible.length > 0 && (
            <div className="flex gap-5">
              <button onClick={() => player.startQueue(visible, null, false)} className="text-neutral-300 hover:text-white">
                ▶ reproducir
              </button>
              <button onClick={() => player.startQueue(visible, null, true)} className="text-neutral-500 hover:text-white">
                aleatorio
              </button>
            </div>
          )}
        </div>

        <ul className="flex flex-col">
          {visible.map((track) => (
            <TrackRow
              key={track.id}
              track={track}
              duplicate={isDuplicate(track)}
              isCurrent={track.id === player.currentId}
              isPlaying={track.id === player.currentId && player.playing}
              onPlay={() => play(track)}
              onDelete={() => player.removeTrack(track.id)}
            />
          ))}
        </ul>

        {visible.length === 0 && <p className="text-neutral-600">sin resultados</p>}
      </div>

    </section>
  );
}

type RowProps = {
  track: LibraryTrack;
  duplicate: boolean;
  isCurrent: boolean;
  isPlaying: boolean;
  onPlay: () => void;
  onDelete: () => void;
};

function TrackRow({ track, duplicate, isCurrent, isPlaying, onPlay, onDelete }: RowProps) {
  // useTransition: marca la llamada al servidor como "en curso" sin bloquear la interfaz.
  const [pending, startTransition] = useTransition();

  // Guarda al salir del campo o con Enter, solo si cambió algo.
  function save(form: HTMLFormElement) {
    const data = new FormData(form);
    const title = String(data.get("title") ?? "");
    const artist = String(data.get("artist") ?? "");
    if (title === track.title && artist === track.artist) return;
    startTransition(() => updateTrack(track.id, title, artist));
  }

  function remove() {
    if (!confirm(`¿Borrar "${track.title}" de la biblioteca y del disco?`)) return;
    onDelete();
    startTransition(() => deleteTrack(track.id));
  }

  return (
    <li className={`group flex items-center gap-3 border-t border-neutral-900 py-2.5 ${pending ? "opacity-40" : ""}`}>
      <button
        onClick={onPlay}
        className={`w-4 shrink-0 text-xs ${isCurrent ? "text-neutral-200" : "text-neutral-600 opacity-0 group-hover:opacity-100 focus:opacity-100"} hover:text-white`}
        aria-label={isPlaying ? `Pausar ${track.title}` : `Escuchar ${track.title}`}
      >
        {isPlaying ? "❚❚" : "▶"}
      </button>
      <form
        className="flex min-w-0 flex-1 flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          save(e.currentTarget);
          (document.activeElement as HTMLElement | null)?.blur();
        }}
        onBlur={(e) => {
          // onBlur burbujea desde los inputs; solo guardamos si el foco sale del formulario entero
          if (!e.currentTarget.contains(e.relatedTarget)) save(e.currentTarget);
        }}
      >
        <input
          name="title"
          defaultValue={track.title}
          title={`YouTube: ${track.originalTitle}`}
          className="truncate bg-transparent text-neutral-100 outline-none"
          aria-label="Título"
        />
        <input
          name="artist"
          defaultValue={track.artist}
          className="truncate bg-transparent text-neutral-500 outline-none"
          aria-label="Artista"
        />
        <button type="submit" hidden />
      </form>
      {duplicate && <span className="text-xs text-neutral-500">duplicada</span>}
      <button
        onClick={remove}
        disabled={pending}
        className="text-neutral-600 opacity-0 group-hover:opacity-100 hover:text-red-400 focus:opacity-100"
      >
        borrar
      </button>
      {/* Volumen medido, peso del archivo y duración, en columnas de ancho fijo para que se alineen */}
      <span className="w-[4.5rem] whitespace-nowrap text-right tabular-nums text-neutral-600" title="Volumen medido (se llevará a −14 LUFS al exportar)">
        {track.loudness.toFixed(1)} LUFS
      </span>
      <span className="w-14 text-right tabular-nums text-neutral-600" title="Peso del archivo">
        {formatSize(track.size, 1)}
      </span>
      <span className="w-10 text-right tabular-nums text-neutral-500">{formatDuration(track.duration)}</span>
    </li>
  );
}
