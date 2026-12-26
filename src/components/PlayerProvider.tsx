"use client";
// Reproductor global, con fundido entre canciones. Vive en el layout, que no se desmonta al cambiar de página:
// por eso la música sigue sonando aunque vayas de la biblioteca a exportar.
//
// Context de React: cualquier componente dentro de <PlayerProvider> puede leer y controlar
// el reproductor con usePlayer(), sin tener que pasar props de padre a hijo.

import { createContext, use, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { levelGain } from "@/lib/playbackLevel";
import { dropFromQueue, followList, moveInQueue, newQueue, queueNext, removeFromQueue, type PlayQueue } from "@/lib/playQueue";
import {
  parsePosition,
  parseQueue,
  POSITION_KEY,
  QUEUE_KEY,
  restoreQueue,
  serializePosition,
  serializeQueue,
  type SavedQueue,
} from "@/lib/savedPlayback";
import { coverSrc } from "./Cover";
import CoverFade from "./CoverFade";
import NowPlaying from "./NowPlaying";
import Player from "./Player";
import { setPlaybackTime, setPreviewProgress } from "./playbackTime";
import ScrollButton from "./ScrollButton";
import { useStableHandlers } from "./useStableHandlers";
import Waves from "./Waves";

// Lo mínimo que necesita el reproductor de cada canción
export type PlayerTrack = {
  id: string;
  title: string;
  artist: string;
  duration: number | null;
  loudness: number; // LUFS medidos
  codec: string; // "opus" o "aac"
  cover: boolean | null;
  coverHue: number | null; // tono de la portada (0–359), null = sin color
};

// Escuchar 30 segundos de un resultado del buscador
type PreviewTrack = { id: string; title: string; artist: string; duration: number | null };
export type Preview = { id: string; state: "loading" | "playing" | "missing" };

type PlayerContextValue = {
  preview: Preview | null;
  togglePreview: (track: PreviewTrack) => void;
  stopPreview: () => void;
  currentId: string | null;
  playing: boolean;
  shuffleOn: boolean;
  // De qué lista salió la cola ("folder:3", "loose"); null = de una búsqueda, que no se sigue
  source: string | null;
  startQueue: (list: PlayerTrack[], first: PlayerTrack | null, shuffled: boolean, source: string | null) => void;
  syncQueue: (list: PlayerTrack[]) => void;
  toggle: () => void;
  removeTrack: (id: string) => void;
  playNext: (track: PlayerTrack) => void; // a continuación de la que suena
};

const PlayerContext = createContext<PlayerContextValue | null>(null);

export function usePlayer(): PlayerContextValue {
  const value = use(PlayerContext);
  if (!value) throw new Error("usePlayer debe usarse dentro de <PlayerProvider>");
  return value;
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

// Volumen general (0–1), guardado en localStorage como el fundido. Es aparte del igualado a −14 LUFS:
// el igualado iguala unas canciones con otras; este sube o baja todo a la vez.
const VOLUME_KEY = "mixtape:volume";
const volumeListeners = new Set<() => void>();
function subscribeVolume(listener: () => void) {
  volumeListeners.add(listener);
  return () => volumeListeners.delete(listener);
}
function readVolume(): number {
  const saved = localStorage.getItem(VOLUME_KEY);
  const value = Number(saved);
  return saved !== null && value >= 0 && value <= 1 ? value : 1;
}
function saveVolume(value: number) {
  localStorage.setItem(VOLUME_KEY, String(Math.min(1, Math.max(0, value))));
  volumeListeners.forEach((listener) => listener());
}

// El oído no oye el volumen en línea recta: con la ganancia a la mitad, parece mucho más que "la mitad".
// Elevar al cuadrado reparte mejor el recorrido del control (a mitad del control, ~−12 dB).
const perceived = (volume: number) => volume ** 2;

// Duración del fundido entre canciones (segundos), guardada en localStorage.
// useSyncExternalStore: lee un dato de fuera de React sin desajustes entre servidor y navegador.
export const CROSSFADE_OPTIONS = [0, 3, 6, 10];
const CROSSFADE_KEY = "mixtape:crossfade";
const QUICK_FADE = 1; // al saltar a mano: un fundido corto, para que no corte de golpe
const SEEK_STEP = 5; // segundos que saltan ← y →
// Fundidos de los avances (segundos)
const PREVIEW_IN = 0.9; // al empezar: el avance sube mientras se calla lo que sonaba
const PREVIEW_OUT = 0.5; // al pararlo a mano o pasar a otro
const PREVIEW_END = 2.5; // al llegar al final de los 30 s
const PREVIEW_LUFS = -9; // los avances no se miden: es lo habitual en música comercial
const CLOSE_FADE = 0.6; // al cerrar el reproductor con ×: la música se apaga suave
const crossfadeListeners = new Set<() => void>();
function subscribeCrossfade(listener: () => void) {
  crossfadeListeners.add(listener);
  return () => crossfadeListeners.delete(listener);
}
function readCrossfade(): number {
  const saved = Number(localStorage.getItem(CROSSFADE_KEY));
  return CROSSFADE_OPTIONS.includes(saved) && localStorage.getItem(CROSSFADE_KEY) !== null ? saved : 6;
}
function saveCrossfade(seconds: number) {
  localStorage.setItem(CROSSFADE_KEY, String(seconds));
  crossfadeListeners.forEach((listener) => listener());
}

const NO_QUEUE: PlayQueue<PlayerTrack> = newQueue([], [], false);
const NOTICE = 2500; // ms que la barra dice "siguiente · …" al añadir una canción

// Opus suena en Chrome y Firefox; si el navegador no lo admite, el servidor lo convierte a MP3 al vuelo.
function audioSrc(audio: HTMLAudioElement, track: PlayerTrack): string {
  const needsMp3 = track.codec === "opus" && audio.canPlayType('audio/ogg; codecs="opus"') === "";
  return `/api/tracks/${track.id}/audio${needsMp3 ? "?format=mp3" : ""}`;
}

// Curvas de "igual potencia": la que entra sube como un seno y la que sale baja como un coseno.
// Con rampas lineales, a mitad las dos estarían al 50 % y se notaría un bajón de volumen;
// así la suma de potencias (sen² + cos² = 1) se mantiene constante.
function fadeCurve(kind: "in" | "out", from = 1): Float32Array<ArrayBuffer> {
  const steps = 64;
  const curve = new Float32Array(steps);
  for (let i = 0; i < steps; i++) {
    const t = (i / (steps - 1)) * (Math.PI / 2);
    curve[i] = kind === "in" ? Math.sin(t) : from * Math.cos(t);
  }
  return curve;
}

export default function PlayerProvider({ children }: { children: React.ReactNode }) {
  // Dos <audio> que se alternan: mientras uno termina, el otro empieza (fundido).
  // useRef guarda los elementos y datos que cambian sin provocar renderizados.
  const audiosRef = useRef<(HTMLAudioElement | null)[]>([null, null]);
  const activeRef = useRef(0); // cuál de los dos es "el que suena" (el otro está callado o saliendo)
  // Web Audio: cada <audio> → igualado (level, todas a −14 LUFS) → su GainNode (volumen del fundido)
  // → analizador (las ondas) → limitador → volumen general → altavoces.
  // El volumen va después del analizador: las ondas no se apagan al bajarlo.
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const gainsRef = useRef<GainNode[]>([]);
  const levelsRef = useRef<GainNode[]>([]); // igualado de cada <audio>
  const masterRef = useRef<GainNode | null>(null); // volumen general
  const fadeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [playQueue, setPlayQueue] = useState(NO_QUEUE);
  const { queue, order, shuffled: shuffleOn } = playQueue;
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const previewRef = useRef<HTMLAudioElement | null>(null);
  const savedSecondRef = useRef(-1); // último segundo guardado en localStorage
  const resumeRef = useRef(false); // al terminar el avance, ¿sigue lo que sonaba?
  const previewGainRef = useRef<GainNode | null>(null);
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null); // lo que pasa cuando el avance se ha callado
  const duckTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [source, setSource] = useState<string | null>(null);
  const startedRef = useRef(false); // ya se puso algo: la cola guardada llega tarde
  const resumeAtRef = useRef<number | null>(null); // segundo al que ir en cuanto se conozca la duración (al recargar)
  const [notice, setNotice] = useState<PlayerTrack | null>(null); // recién añadida "a continuación"
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [fadeSeconds, setFadeSeconds] = useState(0); // el fundido con el que entró la actual: la portada dura lo mismo
  const crossfade = useSyncExternalStore(subscribeCrossfade, readCrossfade, () => 6);
  const volume = useSyncExternalStore(subscribeVolume, readVolume, () => 1);
  const [muted, setMuted] = useState(false); // silencio: no se guarda, al volver a la app suena
  const level = muted ? 0 : volume; // lo que de verdad suena
  const levelRef = useRef(level); // para montar el circuito con el nivel actual
  // Pantalla "sonando". "closing": la portada vuelve a la barra mientras la página ya reaparece detrás
  const [view, setView] = useState<"bar" | "open" | "closing">("bar");
  const barRef = useRef<HTMLDivElement>(null);
  const bigCoverRef = useRef<HTMLDivElement>(null);
  const expanded = view === "open";
  const current = queue.find((t) => t.id === currentId) ?? null;
  const index = queue.findIndex((t) => t.id === currentId);

  const activeAudio = () => audiosRef.current[activeRef.current];

  // Monta el circuito de audio la primera vez que suena algo. Tiene que ser tras un clic:
  // los navegadores no dejan crear audio sin que el usuario haya interactuado.
  // Ojo: una vez conectado, el sonido SOLO sale por este circuito; por eso hay que llegar a destination.
  function connectGraph() {
    if (!audioContextRef.current) {
      const context = new AudioContext();
      const analyser = context.createAnalyser();
      analyser.fftSize = 2048; // 1024 bandas de frecuencia de ~23 Hz cada una
      analyser.smoothingTimeConstant = 0.5; // poco suavizado: más, y los golpes llegan tarde y redondeados
      const master = context.createGain();
      master.gain.value = perceived(levelRef.current);
      // Limitador: al subir una canción suave, algunos picos pasarían de 0 dB y sonarían rotos (distorsión).
      // Un compresor con ratio muy alto y ataque rapidísimo actúa como limitador: deja pasar todo lo que
      // está por debajo de −2 dB y aplasta solo los picos que lo superan. Las canciones ya igualadas casi
      // nunca llegan ahí, así que no lo notan. Va antes del volumen general para que bajarlo no cambie nada.
      const limiter = context.createDynamicsCompressor();
      // Umbral en −2 dB (no −1): el compresor tarda un instante en reaccionar y algún pico se le escapa un poco
      limiter.threshold.value = -2;
      limiter.knee.value = 0;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.001;
      limiter.release.value = 0.1;
      analyser.connect(limiter).connect(master).connect(context.destination);
      masterRef.current = master;
      levelsRef.current = [];
      gainsRef.current = audiosRef.current.map((audio) => {
        const level = context.createGain();
        const gain = context.createGain();
        context.createMediaElementSource(audio!).connect(level).connect(gain).connect(analyser);
        levelsRef.current.push(level);
        return gain;
      });
      const previewLevel = context.createGain();
      const previewGain = context.createGain(); // sus fundidos
      previewLevel.gain.value = levelGain(PREVIEW_LUFS);
      context.createMediaElementSource(previewRef.current!).connect(previewLevel).connect(previewGain).connect(analyser);
      previewGainRef.current = previewGain;
      // Tras recargar, la canción ya está cargada antes de que exista el circuito: aquí recibe su igualado
      if (current) levelsRef.current[activeRef.current].gain.value = levelGain(current.loudness);
      audioContextRef.current = context;
      analyserRef.current = analyser;
    }
    if (audioContextRef.current.state === "suspended") audioContextRef.current.resume();
  }

  // Termina ya un fundido a medias: la que salía se calla y la que entraba queda a tope.
  function finishFade() {
    if (!fadeTimerRef.current) return;
    clearTimeout(fadeTimerRef.current);
    fadeTimerRef.current = null;
    const context = audioContextRef.current!;
    const outgoing = 1 - activeRef.current;
    audiosRef.current[outgoing]?.pause();
    gainsRef.current.forEach((gain, i) => {
      gain.gain.cancelScheduledValues(context.currentTime);
      gain.gain.setValueAtTime(i === outgoing ? 0 : 1, context.currentTime);
    });
  }

  // Lleva un volumen hasta "value" poco a poco, desde donde esté (aunque haya otro fundido a medias)
  function ramp({ gain }: GainNode, value: number, seconds: number) {
    const now = audioContextRef.current!.currentTime;
    const from = gain.value;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(from, now);
    gain.linearRampToValueAtTime(value, now + seconds);
  }

  // ── Avances ── Suenan aparte, sin tocar la cola: lo que sonaba se calla con suavidad y vuelve al terminar.
  function togglePreview(track: PreviewTrack) {
    if (preview?.id === track.id && preview.state !== "missing") return stopPreview();
    connectGraph();
    setPreview({ id: track.id, state: "loading" });
    setPreviewProgress(0);
    const { title, artist, duration } = track;
    fadeOutPreview(PREVIEW_OUT / 2, () => {
      const audio = previewRef.current!;
      previewGainRef.current!.gain.cancelScheduledValues(0);
      previewGainRef.current!.gain.value = 0; // sube en onPreviewPlaying, cuando ya suena de verdad
      audio.src = `/api/preview?${new URLSearchParams({ title, artist, duration: String(duration ?? "") })}`;
      audio.play().catch(() => {}); // si no hay avance, llega por onError
    });
  }

  // Calla el avance que suene y después hace lo siguiente (enseguida, si no sonaba ninguno)
  function fadeOutPreview(seconds: number, then: () => void) {
    if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
    previewTimerRef.current = null;
    if (!previewRef.current || previewRef.current.paused) return then();
    ramp(previewGainRef.current!, 0, seconds);
    previewTimerRef.current = setTimeout(() => {
      previewTimerRef.current = null;
      then();
    }, seconds * 1000);
  }

  // Ya suena el avance: ahora sí se calla lo demás (antes no, por si no hay avance)
  function onPreviewPlaying() {
    if (preview?.state !== "loading") return;
    setPreview({ ...preview, state: "playing" });
    ramp(previewGainRef.current!, 1, PREVIEW_IN);
    const main = activeAudio();
    if (!main || main.paused || closeTimerRef.current || resumeRef.current) return;
    finishFade();
    resumeRef.current = true;
    ramp(gainsRef.current[activeRef.current], 0, PREVIEW_IN);
    duckTimerRef.current = setTimeout(() => main.pause(), PREVIEW_IN * 1000);
  }

  // Cerca del final se va apagando, y lo que sonaba vuelve por debajo
  function onPreviewTime(audio: HTMLAudioElement) {
    if (previewTimerRef.current) return; // se está apagando el anterior
    setPreviewProgress(audio.duration ? audio.currentTime / audio.duration : 0);
    const left = audio.duration - audio.currentTime;
    if (preview?.state === "playing" && left <= PREVIEW_END) stopPreview(true, Math.max(left, 0.2));
  }

  function stopPreview(resume = true, seconds = PREVIEW_OUT) {
    if (duckTimerRef.current) clearTimeout(duckTimerRef.current);
    setPreview(null);
    fadeOutPreview(seconds, () => previewRef.current?.pause());
    if (!resumeRef.current) return;
    resumeRef.current = false;
    if (!resume) return;
    ramp(gainsRef.current[activeRef.current], 1, Math.max(seconds, PREVIEW_IN));
    activeAudio()?.play().catch(() => setPlaying(false));
  }

  // Carga una canción en el otro <audio> y la hace sonar. Con fade > 0 (y algo sonando),
  // las dos se solapan: la nueva sube y la vieja baja durante "fade" segundos.
  function load(track: PlayerTrack, fade = 0) {
    if (!audiosRef.current[0] || !audiosRef.current[1]) return;
    startedRef.current = true;
    resumeAtRef.current = null;
    connectGraph();
    stopPreview(false);
    finishFade();
    cancelClose(); // si se estaba apagando por la ×, la nueva entra con normalidad
    const context = audioContextRef.current!;
    const from = activeRef.current;
    const to = 1 - from;
    const outgoing = audiosRef.current[from]!;
    const incoming = audiosRef.current[to]!;
    const fading = fade > 0 && !outgoing.paused;

    incoming.src = audioSrc(incoming, track);
    // Igualado a −14 LUFS en un GainNode: a diferencia de audio.volume (máximo 1), también sube las suaves
    levelsRef.current[to].gain.value = levelGain(track.loudness);
    activeRef.current = to; // desde ya, "la que suena" es la nueva (la barra muestra su tiempo)
    setCurrentId(track.id);
    setPlaybackTime(0);
    localStorage.setItem(POSITION_KEY, serializePosition(track.id, 0));
    setFadeSeconds(fading ? fade : 0);
    incoming.play().catch(() => setPlaying(false));

    const now = context.currentTime;
    const [gainOut, gainIn] = [gainsRef.current[from].gain, gainsRef.current[to].gain];
    gainOut.cancelScheduledValues(now);
    gainIn.cancelScheduledValues(now);
    if (fading) {
      gainIn.setValueCurveAtTime(fadeCurve("in"), now, fade);
      gainOut.setValueCurveAtTime(fadeCurve("out", gainOut.value), now, fade);
      fadeTimerRef.current = setTimeout(() => {
        fadeTimerRef.current = null;
        outgoing.pause();
      }, fade * 1000);
    } else {
      gainIn.setValueAtTime(1, now);
      gainOut.setValueAtTime(0, now);
      outgoing.pause();
    }
  }

  // Fundido corto al cambiar a mano (si está activado y algo suena)
  const manualFade = () => (crossfade > 0 && playing ? QUICK_FADE : 0);

  // Cola nueva a partir de una lista. Con aleatorio, la primera es la elegida (o una al azar) y el resto va barajado.
  function startQueue(list: PlayerTrack[], first: PlayerTrack | null, shuffled: boolean, from: string | null) {
    if (list.length === 0) return;
    const mixed = shuffle(list);
    const start = first ?? (shuffled ? mixed[0] : list[0]);
    setPlayQueue(newQueue(shuffled ? [start, ...mixed.filter((t) => t.id !== start.id)] : list, list, shuffled));
    setSource(from);
    load(start, manualFade());
  }

  // La lista de la que salió la cola cambió (se movió una canción, entró otra…): la cola la sigue, sin cortar la que suena.
  function syncQueue(list: PlayerTrack[]) {
    setPlayQueue((q) => followList(q, list, currentId));
  }

  // "Reproducir a continuación". Sin nada puesto, empieza a sonar.
  function playNext(track: PlayerTrack) {
    if (!currentId) return startQueue([track], track, false, null);
    setPlayQueue((q) => queueNext(q, track, currentId));
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    setNotice(track);
    noticeTimerRef.current = setTimeout(() => setNotice(null), NOTICE);
  }

  // Pulsar una canción de la cola: salta a ella sin cambiar el orden
  function jumpTo(id: string) {
    const track = queue.find((t) => t.id === id);
    if (id === currentId) toggle();
    else if (track) load(track, manualFade());
  }

  function toggle() {
    const audio = activeAudio();
    if (!audio || !currentId) return;
    if (preview?.state === "playing") {
      const back = resumeRef.current;
      stopPreview();
      if (back) return; // "reproducir" durante un avance: vuelve lo que sonaba
    }
    connectGraph(); // tras recargar, este puede ser el primer clic
    finishFade(); // pausar a mitad de un fundido: se completa al instante
    if (audio.paused) audio.play().catch(() => setPlaying(false));
    else audio.pause();
  }

  // Cerrar con ×: la barra se va al momento y la música baja hasta 0 en CLOSE_FADE segundos antes de pararse.
  function close() {
    stopPreview(false);
    finishFade();
    setView("bar");
    setCurrentId(null);
    setPlayQueue((q) => ({ ...NO_QUEUE, shuffled: q.shuffled }));
    setSource(null);
    setNotice(null);
    localStorage.removeItem(QUEUE_KEY); // cerrado a propósito: al recargar no vuelve
    localStorage.removeItem(POSITION_KEY);
    const context = audioContextRef.current;
    const audio = activeAudio();
    if (!context || !audio || audio.paused) {
      audiosRef.current.forEach((a) => a?.pause());
      return;
    }
    const gain = gainsRef.current[activeRef.current].gain;
    gain.cancelScheduledValues(context.currentTime);
    gain.setValueCurveAtTime(fadeCurve("out", gain.value), context.currentTime, CLOSE_FADE);
    closeTimerRef.current = setTimeout(() => {
      closeTimerRef.current = null;
      audiosRef.current.forEach((a) => a?.pause());
    }, CLOSE_FADE * 1000);
  }

  function cancelClose() {
    if (!closeTimerRef.current) return;
    clearTimeout(closeTimerRef.current);
    closeTimerRef.current = null;
    audiosRef.current.forEach((a) => a?.pause()); // la que se apagaba se para ya
  }

  function next(fade = manualFade()) {
    const track = queue[index + 1];
    if (track) load(track, fade);
    else activeAudio()?.pause(); // fin de la cola
  }

  // Como en cualquier reproductor: pasados 3 s, "anterior" vuelve al principio de la canción.
  function previous() {
    const audio = activeAudio();
    const track = queue[index - 1];
    if (audio && (audio.currentTime > 3 || !track)) audio.currentTime = 0;
    else if (track) load(track, manualFade());
  }

  // Cada "tic" de la que suena: actualiza el tiempo y, cerca del final, empieza el fundido con la siguiente.
  // En canciones cortas el fundido se limita a un tercio; si saltaste casi al final, a lo que queda.
  function onTimeUpdate(audio: HTMLAudioElement) {
    if (audio !== activeAudio()) return; // la que está saliendo no cuenta
    if (resumeAtRef.current !== null) return; // aún no ha saltado a donde se quedó
    setPlaybackTime(audio.currentTime);
    if (currentId && Math.floor(audio.currentTime) !== savedSecondRef.current) {
      savedSecondRef.current = Math.floor(audio.currentTime);
      localStorage.setItem(POSITION_KEY, serializePosition(currentId, audio.currentTime));
    }
    if (audio.paused) return; // saltar cerca del final en pausa no hace sonar la siguiente
    const remaining = audio.duration - audio.currentTime;
    const fade = Math.min(crossfade, audio.duration / 3, Math.max(remaining, 0.3)); // nunca más largo que lo que queda
    if (fade > 0 && !fadeTimerRef.current && remaining <= fade && queue[index + 1]) next(fade);
  }

  // Activar aleatorio baraja todo menos la actual, que sigue sonando.
  // Desactivarlo vuelve al orden de la lista y sigue desde donde está la actual.
  function toggleShuffle() {
    const on = !shuffleOn;
    const mixed = on && current ? [current, ...shuffle(order.filter((t) => t.id !== current.id))] : order;
    setPlayQueue({ ...playQueue, shuffled: on, queue: mixed });
  }

  // Una canción borrada sale de la cola; si era la que sonaba, se para el reproductor.
  function removeTrack(id: string) {
    if (id === currentId) close();
    setPlayQueue((q) => dropFromQueue(q, id));
  }

  // Al abrir la app: la cola, la canción y el segundo donde se quedó, en pausa (el navegador no deja sonar sin un clic).
  useEffect(() => {
    const saved = parseQueue(localStorage.getItem(QUEUE_KEY));
    if (!saved) return;
    const request = new AbortController();
    async function restore(saved: SavedQueue) {
      const response = await fetch("/api/tracks", { signal: request.signal });
      if (!response.ok) return;
      const back = restoreQueue(saved, (await response.json()) as PlayerTrack[]);
      const audio = audiosRef.current[activeRef.current];
      if (!back || !audio || startedRef.current || request.signal.aborted) return;
      const seconds = parsePosition(localStorage.getItem(POSITION_KEY), back.current.id);
      setPlayQueue(back.queue);
      setSource(saved.source);
      setCurrentId(back.current.id);
      setPlaybackTime(seconds);
      resumeAtRef.current = seconds;
      audio.preload = "metadata"; // solo lo justo para saber la duración y poder saltar
      audio.src = audioSrc(audio, back.current);
    }
    restore(saved).catch(() => {}); // sin servidor no hay nada que recuperar; lo guardado se queda para la próxima
    return () => request.abort();
  }, []);

  // Guardar la cola cada vez que cambia. Sin canción no se toca: puede que aún no se haya recuperado la guardada.
  useEffect(() => {
    if (currentId) localStorage.setItem(QUEUE_KEY, serializeQueue(playQueue, currentId, source));
  }, [playQueue, currentId, source]);

  // Cambiar el volumen: una rampa cortísima (setTargetAtTime) en vez de un salto, para que no haga "clic"
  useEffect(() => {
    levelRef.current = level;
    const master = masterRef.current;
    if (master) master.gain.setTargetAtTime(perceived(level), master.context.currentTime, 0.02);
  }, [level]);

  function changeVolume(value: number) {
    setMuted(false); // mover el control quita el silencio
    saveVolume(value);
  }

  function seek(seconds: number) {
    const audio = activeAudio();
    if (!audio || !current) return;
    const target = Math.min(Math.max(seconds, 0), audio.duration || (current.duration ?? 0));
    if (resumeAtRef.current !== null) {
      resumeAtRef.current = target; // recién recargada y sin duración todavía: irá ahí al conocerla
      return setPlaybackTime(target);
    }
    audio.currentTime = target;
    setPlaybackTime(audio.currentTime); // la línea va ya a su sitio, sin esperar al próximo aviso del audio
  }
  const seekBy = (seconds: number) => seek((activeAudio()?.currentTime ?? 0) + seconds);

  // Los atajos de teclado y las teclas multimedia del Mac se registran una sola vez,
  // pero deben llamar a las funciones del último render: se guardan en una ref.
  const volumeUp = () => changeVolume(Math.round((level + 0.1) * 10) / 10);
  const volumeDown = () => changeVolume(Math.round((level - 0.1) * 10) / 10);
  const forward = () => seekBy(SEEK_STEP);
  const back = () => seekBy(-SEEK_STEP);
  const toggleAny = () => (preview && preview.state !== "missing" ? stopPreview() : toggle()); // el espacio para antes el avance
  const controlsRef = useRef({ active: false, toggle: toggleAny, next, previous, volumeUp, volumeDown, forward, back });
  useEffect(() => {
    controlsRef.current = { active: currentId !== null || preview !== null, toggle: toggleAny, next, previous, volumeUp, volumeDown, forward, back };
  });

  // Teclado (salvo mientras se escribe en un campo): espacio = pausa / sigue, Mayús+→ / Mayús+← = saltar,
  // Mayús+↑ / Mayús+↓ = volumen, ← / → = 5 segundos atrás o adelante.
  useEffect(() => {
    // ¿El foco se movió por última vez con Tab (y no con el ratón)? No sirve :focus-visible: Chrome lo activa
    // también en un botón pulsado con el ratón en cuanto se toca cualquier tecla.
    let tabbed = false;
    const onPointer = () => (tabbed = false);
    function onKey(e: KeyboardEvent) {
      if (e.key === "Tab") tabbed = true;
      // Solo se ignoran los campos donde se escribe. La barrita de volumen también es un <input> (type="range"),
      // pero ahí no se escribe: si no se excluyera, justo después de usarla los atajos dejarían de funcionar.
      const el = e.target;
      const typing =
        (el instanceof HTMLInputElement && el.type !== "range") || el instanceof HTMLTextAreaElement;
      if (typing || !controlsRef.current.active) return; // sin reproductor abierto, las teclas hacen lo de siempre
      // ← y → solas: en la barrita de volumen son suyas, y con Alt o Cmd son del navegador (página anterior)
      const plain = !e.shiftKey && !e.altKey && !e.metaKey && !e.ctrlKey && !(el instanceof HTMLInputElement);
      const action =
        e.code === "Space"
          ? "toggle"
          : e.shiftKey && e.code === "ArrowRight"
            ? "next"
            : e.shiftKey && e.code === "ArrowLeft"
              ? "previous"
              : e.shiftKey && e.code === "ArrowUp"
                ? "volumeUp"
                : e.shiftKey && e.code === "ArrowDown"
                  ? "volumeDown"
                  : plain && e.code === "ArrowRight"
                    ? "forward"
                    : plain && e.code === "ArrowLeft"
                      ? "back"
                      : null;
      if (!action) return;
      // Espacio también es la tecla para pulsar un botón o abrir una lista. Si llegaste a él con Tab, manda el botón.
      // Tras un clic de ratón el botón también queda con el foco, pero ahí lo que se espera del espacio es pausar.
      if (action === "toggle" && el instanceof Element && (el.matches("select") || (tabbed && el.matches("button"))))
        return;
      e.preventDefault();
      controlsRef.current[action]();
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointer);
    };
  }, []);

  // Media Session: título en el centro de control de macOS y teclas ⏯ ⏭ ⏮ del teclado.
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    navigator.mediaSession.metadata = current
      ? new MediaMetadata({
          title: current.title,
          artist: current.artist,
          artwork: current.cover ? [{ src: coverSrc(current.id, "large"), sizes: "544x544", type: "image/jpeg" }] : [],
        })
      : null;
    navigator.mediaSession.setActionHandler("nexttrack", () => controlsRef.current.next());
    navigator.mediaSession.setActionHandler("previoustrack", () => controlsRef.current.previous());
  }, [current]);

  // El único color de la app: el de la portada que suena, siempre con la misma claridad para que se lea.
  // Va en una variable de CSS que usan la fila actual y la línea de progreso. Sin color, gris claro.
  const hue = current?.coverHue ?? null;
  useEffect(() => {
    const root = document.documentElement.style;
    if (hue === null) root.removeProperty("--accent");
    else root.setProperty("--accent", `hsl(${hue} 80% 74%)`);
  }, [hue]);

  // Título de la pestaña con lo que suena: "▶ malibú — Mixtape". Next vuelve a poner el título de la
  // página al navegar, así que se vigila el <title> (MutationObserver) y se repone el nuestro.
  useEffect(() => {
    const base = "Mixtape";
    const wanted = current ? `${playing ? "▶" : "❚❚"} ${current.title} — ${base}` : base;
    const apply = () => {
      if (document.title !== wanted) document.title = wanted;
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { subtree: true, childList: true, characterData: true });
    return () => observer.disconnect();
  }, [current, playing]);

  // Lo que ve el resto de la app. Solo cambia de verdad al cambiar de canción, pausar o barajar: useMemo devuelve el mismo
  // objeto mientras tanto, y así mover el volumen o abrir "sonando" no repinta la biblioteca.
  const actions = useStableHandlers({ startQueue, syncQueue, toggle, removeTrack, togglePreview, playNext, stopPreview: () => stopPreview() });
  const queueActions = useStableHandlers({
    move: (from: number, to: number) => setPlayQueue((q) => moveInQueue(q, from, to)),
    remove: (id: string) => setPlayQueue((q) => removeFromQueue(q, id)),
    play: jumpTo,
  });
  const context = useMemo(
    () => ({ currentId, playing, shuffleOn, source, preview, ...actions }),
    [currentId, playing, shuffleOn, source, preview, actions],
  );

  // Lo que comparten la barra y la pantalla "sonando"
  const controls = {
    title: current?.title ?? "",
    artist: current?.artist ?? "",
    playing,
    duration: current?.duration ?? 0,
    shuffle: shuffleOn,
    volume: level,
    onVolume: changeVolume,
    onMute: () => (level > 0 ? setMuted(true) : changeVolume(volume > 0 ? volume : 0.5)),
    onToggle: toggle,
    onNext: () => next(),
    onPrevious: previous,
    onShuffle: toggleShuffle,
    onSeek: seek,
    queue,
    trackId: current?.id ?? "",
    queueActions,
  };

  return (
    <PlayerContext value={context}>
      {/* Con el reproductor abierto se deja hueco abajo para que no tape el final de la página */}
      <Waves analyser={analyserRef} playing={playing || preview?.state === "playing"} hue={preview?.state === "playing" ? null : hue} focus={expanded} beatRef={bigCoverRef} />
      {/* relative + z-10: el contenido queda por encima de las ondas */}
      {/* waves-on: halo oscuro alrededor del texto mientras suenan las ondas, para que se siga leyendo */}
      {/* Con "sonando" abierta, la página se desvanece (sin desmontarse: al volver está como la dejaste) y quedan las ondas */}
      <div
        inert={expanded}
        className={`relative z-10 flex flex-1 flex-col transition-opacity duration-300 ${current ? "pb-24" : ""} ${playing ? "waves-on" : ""} ${expanded ? "opacity-0" : ""}`}
      >
        {children}
      </div>

      {/* Los dos elementos de audio no se ven: los maneja el código. Solo cuentan los eventos
          del que suena (el otro puede estar terminando su fundido). */}
      {[0, 1].map((i) => (
        <audio
          key={i}
          ref={(el) => {
            audiosRef.current[i] = el;
          }}
          onPlay={(e) => e.currentTarget === activeAudio() && setPlaying(true)}
          onPause={(e) => e.currentTarget === activeAudio() && setPlaying(false)}
          onLoadedMetadata={(e) => {
            if (resumeAtRef.current === null || e.currentTarget !== activeAudio()) return;
            e.currentTarget.currentTime = resumeAtRef.current;
            resumeAtRef.current = null;
          }}
          onTimeUpdate={(e) => onTimeUpdate(e.currentTarget)}
          onEnded={(e) => e.currentTarget === activeAudio() && next(0)}
          preload="none"
        />
      ))}

      <audio
        ref={previewRef}
        onPlaying={onPreviewPlaying}
        onTimeUpdate={(e) => onPreviewTime(e.currentTarget)}
        onEnded={() => preview && stopPreview()}
        onError={() => {
          stopPreview();
          if (preview) setPreview({ id: preview.id, state: "missing" });
        }}
        preload="none"
      />

      {!expanded && <ScrollButton raised={current !== null} />}

      {current && (
        <>
          <Player
            {...controls}
            ref={barRef}
            cover={
              <span data-bar-cover className={`block ${view === "bar" ? "" : "opacity-0"}`}>
                <CoverFade track={current} seconds={fadeSeconds} className="h-11 w-11 rounded" />
              </span>
            }
            hidden={expanded}
            onExpand={() => setView("open")}
            position={index + 1}
            notice={notice}
            crossfade={crossfade}
            crossfadeOptions={CROSSFADE_OPTIONS}
            onCrossfade={saveCrossfade}
            onClose={close}
          />
          {view !== "bar" && (
            <NowPlaying
              {...controls}
              track={current}
              fade={fadeSeconds}
              next={queue[index + 1] ?? null}
              closing={view === "closing"}
              barRef={barRef}
              coverRef={bigCoverRef}
              onClose={() => setView("closing")}
              onClosed={() => setView("bar")}
            />
          )}
        </>
      )}
    </PlayerContext>
  );
}
