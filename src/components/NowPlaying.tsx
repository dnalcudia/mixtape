"use client";
// Pantalla "sonando": la canción actual a pantalla completa, con las ondas de fondo (las dibuja Waves, detrás).
// Se abre desde la barra de reproducción. La portada hace el viaje de la barra a su sitio, y vuelve al cerrar.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRuby, useT } from "@/i18n/I18nProvider";
import { coverSrc } from "./Cover";
import CoverFade from "./CoverFade";
import type { PlayerTrack } from "./PlayerProvider";
import QueuePanel, { type QueueActions } from "./QueuePanel";
import { clock, CurrentTime, ProgressLine, QueueIcon, ShuffleIcon, SkipIcon, VolumeControl } from "./playerParts";
import { useRest } from "./useRest";

type Props = {
  track: { id: string; cover: boolean | null };
  title: string;
  artist: string;
  next: { id: string; cover: boolean | null; title: string; artist: string } | null;
  queue: PlayerTrack[];
  queueActions: QueueActions;
  fade: number; // segundos del fundido con el que entró la canción
  playing: boolean;
  duration: number;
  shuffle: boolean;
  volume: number;
  closing: boolean;
  barRef: React.RefObject<HTMLDivElement | null>;
  coverRef: React.RefObject<HTMLDivElement | null>; // la escala la mueven las ondas, al ritmo del bombo
  onVolume: (value: number) => void;
  onMute: () => void;
  onToggle: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onShuffle: () => void;
  onSeek: (seconds: number) => void;
  onClose: () => void; // empieza a cerrarse
  onClosed: () => void; // la portada ya llegó a la barra
};

const TRAVEL = { duration: 420, easing: "cubic-bezier(0.32, 0.72, 0, 1)" };

// Movimiento que lleva la portada grande hasta donde está la pequeña de la barra (contando con que la barra
// puede estar escondida, o a medio camino: se usa el sitio donde quedará).
function toBar(big: HTMLElement, bar: HTMLElement | null): string | null {
  const small = bar?.querySelector("[data-bar-cover]")?.getBoundingClientRect();
  if (!bar || !small) return null;
  const hiddenBy = bar.getBoundingClientRect().bottom - window.innerHeight; // la barra va pegada al borde de abajo
  const from = big.getBoundingClientRect();
  const x = small.left + small.width / 2 - (from.left + from.width / 2);
  const y = small.top - hiddenBy + small.height / 2 - (from.top + from.height / 2);
  return `translate(${x}px, ${y}px) scale(${small.width / from.width})`;
}

export default function NowPlaying(props: Props) {
  const { track, title, artist, next, playing, duration, shuffle, closing, barRef, coverRef } = props;
  const { onClose, onClosed } = props;
  const t = useT();
  const r = useRuby();
  const [queueOpen, setQueueOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const travelRef = useRef<HTMLDivElement>(null);
  const restRef = useRef<HTMLDivElement>(null);
  const handlersRef = useRef({ onClose, onClosed });
  useEffect(() => {
    handlersRef.current = { onClose, onClosed };
  });

  // useLayoutEffect: antes de que se pinte, para que la portada no se vea un instante en su sitio final
  useLayoutEffect(() => {
    const el = travelRef.current!;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const there = reduce ? null : toBar(el, barRef.current);
    if (!closing) {
      if (!there) return;
      const animation = el.animate([{ transform: there }, { transform: "none" }], TRAVEL);
      return () => animation.cancel();
    }
    if (!there) {
      handlersRef.current.onClosed();
      return;
    }
    // fill: se queda en la barra hasta que React quita esta pantalla
    const animation = el.animate([{ transform: "none" }, { transform: there }], { ...TRAVEL, fill: "forwards" });
    animation.onfinish = () => handlersRef.current.onClosed();
    return () => animation.cancel();
  }, [closing, barRef]);

  // Modo reposo: sonando y sin tocar nada, quedan la portada (que se va al centro) y las ondas. Al cambiar de canción
  // vuelve todo unos segundos, para ver cuál es.
  const resting = useRest(playing && !closing && !queueOpen, track.id);
  useLayoutEffect(() => {
    const el = restRef.current!;
    if (!resting) {
      el.style.translate = "";
      return;
    }
    // Se mide el hueco de la portada (travelRef), que no se mueve con el reposo
    const box = travelRef.current!.getBoundingClientRect();
    el.style.translate = `0 ${window.innerHeight / 2 - (box.top + box.height / 2)}px`;
  }, [resting]);

  // La portada siguiente se descarga antes de que haga falta: así el fundido no empieza con un hueco
  const nextCover = next?.cover ? coverSrc(next.id, "large") : null;
  useEffect(() => {
    if (nextCover) new Image().src = nextCover;
  }, [nextCover]);

  // Mientras está abierta: el foco entra aquí, la página de detrás no se desplaza y Escape cierra
  useEffect(() => {
    if (closing) return;
    const bar = barRef.current;
    rootRef.current?.focus({ preventScroll: true });
    const { style } = document.documentElement;
    style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && handlersRef.current.onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      style.overflow = "";
      window.removeEventListener("keydown", onKey);
      bar?.querySelector<HTMLElement>("[data-bar-cover]")?.closest("button")?.focus({ preventScroll: true });
    };
  }, [closing, barRef]);

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal
      aria-label={t.player.nowPlaying}
      tabIndex={-1}
      className={`fixed inset-0 z-30 flex flex-col overflow-x-clip overflow-y-auto text-sm outline-none! ${playing ? "waves-on" : ""} ${closing ? "now-closing pointer-events-none" : ""} ${resting ? "now-resting cursor-none" : ""}`}
    >
      <div className="now-fade mx-auto w-full max-w-2xl px-6 pt-10 pb-4 [@media(min-height:700px)]:sm:pt-20">
        <button onClick={onClose} className="text-neutral-500 hover:text-white">
          {r(t.player.back)}
        </button>
      </div>

      {/* La portada se encoge en ventanas bajas para que quepa todo; los controles, no tanto, que necesitan su ancho */}
      <div className="mx-auto flex w-[min(100vw-3rem,max(18rem,min(46vh,100vh-27rem)))] shrink-0 flex-1 flex-col justify-center gap-7 pb-8">
        <div ref={travelRef} className="relative z-10 mx-auto aspect-square w-[min(100%,max(9rem,min(46vh,100vh-27rem)))]">
          <div ref={restRef} className="now-rest h-full w-full">
            <div ref={coverRef} className="h-full w-full">
              <CoverFade track={track} seconds={props.fade} size="large" className="h-full w-full rounded-lg text-4xl" />
            </div>
          </div>
        </div>

        <div className="now-fade flex flex-col gap-6">
          {/* key: con cada canción, título y artista vuelven a aparecer con su fundido */}
          <div key={track.id} className="animate-fade">
            <p className="line-clamp-2 text-[1.375rem] leading-tight font-medium tracking-tight text-neutral-100">{title}</p>
            <p className="mt-1 truncate text-neutral-500">{artist}</p>
          </div>

          <div>
            <ProgressLine trackId={track.id} duration={duration} onSeek={props.onSeek} />
            <div className="flex justify-between text-xs tabular-nums text-neutral-500">
              <span>
                <CurrentTime />
              </span>
              <span>{clock(duration)}</span>
            </div>
          </div>

          {/* Tres columnas iguales: los botones quedan centrados de verdad, midan lo que midan los lados */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-center">
            <button
              onClick={props.onShuffle}
              className={`w-fit ${shuffle ? "text-accent" : "text-neutral-600 hover:text-neutral-300"}`}
              aria-pressed={shuffle}
              aria-label={t.player.shuffle}
              title={shuffle ? t.player.shuffleOn : t.player.shuffle}
            >
              <ShuffleIcon />
            </button>
            <div className="flex items-center gap-7 text-neutral-400">
              <button onClick={props.onPrevious} className="p-1 hover:text-white" aria-label={t.player.previous}>
                <SkipIcon flip />
              </button>
              <button
                onClick={props.onToggle}
                className="w-8 text-center text-xl text-neutral-100 hover:text-white"
                aria-label={playing ? t.player.pause : t.player.play}
              >
                {playing ? "❚❚" : "▶"}
              </button>
              <button onClick={props.onNext} className="p-1 hover:text-white" aria-label={t.player.next}>
                <SkipIcon />
              </button>
            </div>
            <div className="justify-self-end">
              <VolumeControl volume={props.volume} onVolume={props.onVolume} onMute={props.onMute} />
            </div>
          </div>

          {/* Cuál es la siguiente; al pulsarla, la cola entera */}
          <button
            onClick={() => setQueueOpen(true)}
            className="group/queue flex h-5 items-center gap-3 text-left text-xs text-neutral-600 hover:text-neutral-300"
            aria-expanded={queueOpen}
            title={t.player.queue}
          >
            <span className="min-w-0 flex-1 truncate">
              {next ? (
                <>
                  {r(t.player.upNext)} · <span className="text-neutral-500 group-hover/queue:text-neutral-100">{next.title}</span> · {next.artist}
                </>
              ) : (
                r(t.player.queue)
              )}
            </span>
            <QueueIcon />
          </button>
        </div>
      </div>

      {queueOpen && !closing && (
        <QueuePanel
          tracks={props.queue}
          currentId={track.id}
          playing={playing}
          actions={props.queueActions}
          onClose={() => setQueueOpen(false)}
          className="fixed inset-x-3 bottom-3 z-20"
        />
      )}
    </div>
  );
}
