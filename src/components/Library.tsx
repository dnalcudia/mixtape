"use client";
// Lista de la biblioteca: búsqueda instantánea, edición en línea, borrado y reproducción.
// Recibe las canciones ya leídas por el servidor; la búsqueda filtra aquí, en el navegador.

import { useEffect, useRef, useState, useTransition } from "react";
import { deleteTrack, updateTrack } from "@/app/library/actions";
import Player from "./Player";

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

// Volumen para escuchar la canción como sonará exportada (−14 LUFS).
// Una canción a −7 LUFS suena 7 dB más fuerte: se baja a 10^(−7/20) ≈ 0.45.
// El navegador no permite subir de 1, así que las canciones más suaves que −14 suenan tal cual.
function playbackVolume(loudness: number): number {
  return Math.min(1, 10 ** ((-14 - loudness) / 20));
}

// "Ráuw" → "rauw": sin acentos ni mayúsculas, para buscar sin preocuparse por eso.
function normalize(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

// Baraja de Fisher-Yates: recorre la lista de atrás hacia delante e intercambia cada
// elemento con uno al azar de los anteriores. Todas las órdenes salen con la misma probabilidad.
function shuffle<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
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

  // Reproductor: un solo <audio> para toda la biblioteca. useRef guarda el elemento
  // entre renderizados sin provocar uno nuevo cada vez que cambia.
  const audioRef = useRef<HTMLAudioElement>(null);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [queue, setQueue] = useState<string[]>([]); // ids en el orden en que van a sonar
  const [order, setOrder] = useState<string[]>([]); // la misma cola en el orden de la lista
  const [shuffleOn, setShuffleOn] = useState(false);
  const current = tracks.find((t) => t.id === currentId) ?? null;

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

  // Carga una canción en el <audio> y empieza a sonar.
  function load(track: LibraryTrack) {
    const audio = audioRef.current;
    if (!audio) return;
    // Opus suena en Chrome y Firefox; si el navegador no lo admite, el servidor lo convierte a MP3 al vuelo.
    const needsMp3 = track.codec === "opus" && audio.canPlayType('audio/ogg; codecs="opus"') === "";
    audio.src = `/api/tracks/${track.id}/audio${needsMp3 ? "?format=mp3" : ""}`;
    audio.volume = playbackVolume(track.loudness);
    setCurrentId(track.id);
    setTime(0);
    audio.play().catch(() => setPlaying(false));
  }

  // Empieza una cola nueva con la lista visible. Se guarda una "foto" de la lista (order):
  // si luego buscas otra cosa, la cola no cambia. Con aleatorio, la primera es la elegida
  // (o una al azar) y el resto va barajado.
  function startQueue(first: LibraryTrack | null, shuffled: boolean) {
    const ids = visible.map((t) => t.id);
    if (ids.length === 0) return;
    const mixed = shuffle(ids);
    const firstId = first?.id ?? (shuffled ? mixed[0] : ids[0]);
    setOrder(ids);
    setQueue(shuffled ? [firstId, ...mixed.filter((id) => id !== firstId)] : ids);
    setShuffleOn(shuffled);
    const track = tracks.find((t) => t.id === firstId);
    if (track) load(track);
  }

  // ▶ de una fila: si ya suena, pausa / sigue; si no, cola nueva desde esa canción.
  function play(track: LibraryTrack) {
    if (track.id === currentId) toggle();
    else startQueue(track, shuffleOn);
  }

  function toggle() {
    const audio = audioRef.current;
    if (!audio || !currentId) return;
    if (audio.paused) audio.play().catch(() => setPlaying(false));
    else audio.pause();
  }

  function close() {
    audioRef.current?.pause();
    setCurrentId(null);
    setQueue([]);
  }

  // Busca en la cola, a partir de la actual, la siguiente (step 1) o anterior (step −1)
  // que siga existiendo (pudo borrarse mientras sonaba la cola).
  function neighbor(step: 1 | -1): LibraryTrack | null {
    for (let i = queue.indexOf(currentId ?? "") + step; i >= 0 && i < queue.length; i += step) {
      const track = tracks.find((t) => t.id === queue[i]);
      if (track) return track;
    }
    return null;
  }

  function next() {
    const track = neighbor(1);
    if (track) load(track);
    else audioRef.current?.pause(); // fin de la cola
  }

  // Como en cualquier reproductor: pasados 3 s, "anterior" vuelve al principio de la canción.
  function previous() {
    const audio = audioRef.current;
    const track = neighbor(-1);
    if (audio && (audio.currentTime > 3 || !track)) audio.currentTime = 0;
    else if (track) load(track);
  }

  // Activar aleatorio baraja todo menos la actual, que sigue sonando.
  // Desactivarlo vuelve al orden de la lista y sigue desde donde está la actual.
  function toggleShuffle() {
    const on = !shuffleOn;
    setShuffleOn(on);
    if (!currentId) return;
    setQueue(on ? [currentId, ...shuffle(order.filter((id) => id !== currentId))] : order);
  }

  // Los atajos de teclado y las teclas multimedia del Mac se registran una sola vez,
  // pero deben llamar a las funciones del último render: se guardan en una ref.
  const controlsRef = useRef({ toggle, next, previous });
  useEffect(() => {
    controlsRef.current = { toggle, next, previous };
  });

  // Media Session: título en el centro de control de macOS y teclas ⏯ ⏭ ⏮ del teclado.
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    navigator.mediaSession.metadata = current ? new MediaMetadata({ title: current.title, artist: current.artist }) : null;
    navigator.mediaSession.setActionHandler("nexttrack", () => controlsRef.current.next());
    navigator.mediaSession.setActionHandler("previoustrack", () => controlsRef.current.previous());
  }, [current]);

  // Teclado (salvo mientras se escribe en un campo): espacio = pausa / sigue, Mayús+→ / Mayús+← = saltar.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
      if (typing || !audioRef.current?.src) return;
      const action =
        e.code === "Space" ? "toggle" : e.shiftKey && e.code === "ArrowRight" ? "next" : e.shiftKey && e.code === "ArrowLeft" ? "previous" : null;
      if (!action) return;
      e.preventDefault();
      controlsRef.current[action]();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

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
              <button onClick={() => startQueue(null, false)} className="text-neutral-300 hover:text-white">
                ▶ reproducir
              </button>
              <button onClick={() => startQueue(null, true)} className="text-neutral-500 hover:text-white">
                aleatorio
              </button>
            </div>
          )}
        </div>

        <ul className={`flex flex-col ${current ? "pb-20" : ""}`}>
          {visible.map((track) => (
            <TrackRow
              key={track.id}
              track={track}
              duplicate={isDuplicate(track)}
              isCurrent={track.id === currentId}
              isPlaying={track.id === currentId && playing}
              onPlay={() => play(track)}
              onDelete={() => {
                if (track.id === currentId) close(); // borrar la que suena: se para el reproductor
              }}
            />
          ))}
        </ul>

        {visible.length === 0 && <p className="text-neutral-600">sin resultados</p>}
      </div>

      {/* El elemento de audio no se ve: lo maneja el código. Sus eventos actualizan el estado. */}
      <audio
        ref={audioRef}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onEnded={next}
        preload="none"
      />

      {current && (
        <Player
          title={current.title}
          artist={current.artist}
          playing={playing}
          time={time}
          duration={current.duration ?? 0}
          position={queue.indexOf(current.id) + 1}
          queueLength={queue.length}
          shuffle={shuffleOn}
          onToggle={toggle}
          onNext={next}
          onPrevious={previous}
          onShuffle={toggleShuffle}
          onSeek={(seconds) => {
            if (audioRef.current) audioRef.current.currentTime = seconds;
          }}
          onClose={close}
        />
      )}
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
