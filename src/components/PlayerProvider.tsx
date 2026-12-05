"use client";
// Reproductor global. Vive en el layout, que no se desmonta al cambiar de página:
// por eso la música sigue sonando aunque vayas de la biblioteca a exportar.
//
// Context de React: cualquier componente dentro de <PlayerProvider> puede leer y controlar
// el reproductor con usePlayer(), sin tener que pasar props de padre a hijo.

import { createContext, use, useEffect, useRef, useState } from "react";
import Player from "./Player";
import ScrollButton from "./ScrollButton";
import Waves from "./Waves";

// Lo mínimo que necesita el reproductor de cada canción
export type PlayerTrack = {
  id: string;
  title: string;
  artist: string;
  duration: number | null;
  loudness: number; // LUFS medidos
  codec: string; // "opus" o "aac"
};

type PlayerContextValue = {
  currentId: string | null;
  playing: boolean;
  shuffleOn: boolean;
  startQueue: (list: PlayerTrack[], first: PlayerTrack | null, shuffled: boolean) => void;
  toggle: () => void;
  removeTrack: (id: string) => void;
};

const PlayerContext = createContext<PlayerContextValue | null>(null);

export function usePlayer(): PlayerContextValue {
  const value = use(PlayerContext);
  if (!value) throw new Error("usePlayer debe usarse dentro de <PlayerProvider>");
  return value;
}

// Volumen para escuchar la canción como sonará exportada (−14 LUFS).
// Una canción a −7 LUFS suena 7 dB más fuerte: se baja a 10^(−7/20) ≈ 0.45.
// El navegador no permite subir de 1, así que las canciones más suaves que −14 suenan tal cual.
function playbackVolume(loudness: number): number {
  return Math.min(1, 10 ** ((-14 - loudness) / 20));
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

export default function PlayerProvider({ children }: { children: React.ReactNode }) {
  // Un solo <audio> para toda la app. useRef guarda el elemento sin provocar renderizados.
  const audioRef = useRef<HTMLAudioElement>(null);
  // Web Audio: el sonido del <audio> pasa por un analizador antes de llegar a los altavoces.
  // Así las ondas pueden "escuchar" la canción.
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const [queue, setQueue] = useState<PlayerTrack[]>([]); // en el orden en que van a sonar
  const [order, setOrder] = useState<PlayerTrack[]>([]); // la misma cola en el orden de la lista
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [shuffleOn, setShuffleOn] = useState(false);
  const current = queue.find((t) => t.id === currentId) ?? null;
  const index = queue.findIndex((t) => t.id === currentId);

  // Monta el circuito de audio la primera vez que suena algo. Tiene que ser tras un clic:
  // los navegadores no dejan crear audio sin que el usuario haya interactuado.
  //   <audio> → MediaElementSource → AnalyserNode → altavoces (destination)
  // Ojo: una vez conectado, el sonido SOLO sale por este circuito; por eso hay que llegar a destination.
  function connectAnalyser(audio: HTMLAudioElement) {
    if (!audioContextRef.current) {
      const context = new AudioContext();
      const analyser = context.createAnalyser();
      analyser.fftSize = 2048; // 1024 bandas de frecuencia de ~23 Hz cada una
      analyser.smoothingTimeConstant = 0.75;
      context.createMediaElementSource(audio).connect(analyser).connect(context.destination);
      audioContextRef.current = context;
      analyserRef.current = analyser;
    }
    if (audioContextRef.current.state === "suspended") audioContextRef.current.resume();
  }

  // Carga una canción en el <audio> y empieza a sonar.
  function load(track: PlayerTrack) {
    const audio = audioRef.current;
    if (!audio) return;
    connectAnalyser(audio);
    // Opus suena en Chrome y Firefox; si el navegador no lo admite, el servidor lo convierte a MP3 al vuelo.
    const needsMp3 = track.codec === "opus" && audio.canPlayType('audio/ogg; codecs="opus"') === "";
    audio.src = `/api/tracks/${track.id}/audio${needsMp3 ? "?format=mp3" : ""}`;
    audio.volume = playbackVolume(track.loudness);
    setCurrentId(track.id);
    setTime(0);
    audio.play().catch(() => setPlaying(false));
  }

  // Cola nueva a partir de una lista. Se guarda una copia: si la lista cambia después
  // (buscas otra cosa, cambias de página), la cola no cambia. Con aleatorio, la primera
  // es la elegida (o una al azar) y el resto va barajado.
  function startQueue(list: PlayerTrack[], first: PlayerTrack | null, shuffled: boolean) {
    if (list.length === 0) return;
    const mixed = shuffle(list);
    const start = first ?? (shuffled ? mixed[0] : list[0]);
    setOrder(list);
    setQueue(shuffled ? [start, ...mixed.filter((t) => t.id !== start.id)] : list);
    setShuffleOn(shuffled);
    load(start);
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

  function next() {
    const track = queue[index + 1];
    if (track) load(track);
    else audioRef.current?.pause(); // fin de la cola
  }

  // Como en cualquier reproductor: pasados 3 s, "anterior" vuelve al principio de la canción.
  function previous() {
    const audio = audioRef.current;
    const track = queue[index - 1];
    if (audio && (audio.currentTime > 3 || !track)) audio.currentTime = 0;
    else if (track) load(track);
  }

  // Activar aleatorio baraja todo menos la actual, que sigue sonando.
  // Desactivarlo vuelve al orden de la lista y sigue desde donde está la actual.
  function toggleShuffle() {
    const on = !shuffleOn;
    setShuffleOn(on);
    if (!current) return;
    setQueue(on ? [current, ...shuffle(order.filter((t) => t.id !== current.id))] : order);
  }

  // Una canción borrada sale de la cola; si era la que sonaba, se para el reproductor.
  function removeTrack(id: string) {
    if (id === currentId) close();
    setQueue((q) => q.filter((t) => t.id !== id));
    setOrder((o) => o.filter((t) => t.id !== id));
  }

  // Los atajos de teclado y las teclas multimedia del Mac se registran una sola vez,
  // pero deben llamar a las funciones del último render: se guardan en una ref.
  const controlsRef = useRef({ toggle, next, previous });
  useEffect(() => {
    controlsRef.current = { toggle, next, previous };
  });

  // Teclado (salvo mientras se escribe en un campo): espacio = pausa / sigue, Mayús+→ / Mayús+← = saltar.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
      if (typing || !audioRef.current?.src) return;
      const action =
        e.code === "Space"
          ? "toggle"
          : e.shiftKey && e.code === "ArrowRight"
            ? "next"
            : e.shiftKey && e.code === "ArrowLeft"
              ? "previous"
              : null;
      if (!action) return;
      e.preventDefault();
      controlsRef.current[action]();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Media Session: título en el centro de control de macOS y teclas ⏯ ⏭ ⏮ del teclado.
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    navigator.mediaSession.metadata = current ? new MediaMetadata({ title: current.title, artist: current.artist }) : null;
    navigator.mediaSession.setActionHandler("nexttrack", () => controlsRef.current.next());
    navigator.mediaSession.setActionHandler("previoustrack", () => controlsRef.current.previous());
  }, [current]);

  return (
    <PlayerContext value={{ currentId, playing, shuffleOn, startQueue, toggle, removeTrack }}>
      {/* Con el reproductor abierto se deja hueco abajo para que no tape el final de la página */}
      <Waves analyser={analyserRef} playing={playing} seed={current?.title ?? null} />
      {/* relative + z-10: el contenido queda por encima de las ondas */}
      {/* waves-on: halo oscuro alrededor del texto mientras suenan las ondas, para que se siga leyendo */}
      <div className={`relative z-10 flex flex-1 flex-col ${current ? "pb-20" : ""} ${playing ? "waves-on" : ""}`}>
        {children}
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

      <ScrollButton raised={current !== null} />

      {current && (
        <Player
          title={current.title}
          artist={current.artist}
          playing={playing}
          time={time}
          duration={current.duration ?? 0}
          position={index + 1}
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
    </PlayerContext>
  );
}
