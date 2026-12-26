"use client";
// La cola entera: lo que ya sonó, lo que suena y lo que viene. Se arrastra para ordenar, × quita y pulsar una salta a ella.
// La abren la barra de reproducción y la pantalla "sonando"; cada una le dice dónde ponerse.

import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRuby, useT } from "@/i18n/I18nProvider";
import Cover from "./Cover";
import DragHandle from "./DragHandle";
import type { PlayerTrack } from "./PlayerProvider";
import { clock } from "./playerParts";
import { useDragSort } from "./useDragSort";
import { useStableHandlers } from "./useStableHandlers";

export type QueueActions = {
  move: (from: number, to: number) => void;
  remove: (id: string) => void;
  play: (id: string) => void;
};

type Props = {
  tracks: PlayerTrack[];
  currentId: string;
  playing: boolean;
  actions: QueueActions;
  onClose: () => void;
  className: string;
};

export default function QueuePanel({ tracks, currentId, playing, actions, onClose, className }: Props) {
  const t = useT();
  const r = useRuby();
  const panelRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [moved, setMoved] = useState(""); // aviso para lectores de pantalla
  const index = tracks.findIndex((track) => track.id === currentId);
  const { listRef, onPointerDown, onKeyDown } = useDragSort((from, to) => {
    actions.move(from, to);
    setMoved(t.library.moved(tracks[from].title, to + 1, tracks.length));
  });
  const rowActions = useStableHandlers<RowActions>({
    play: actions.play,
    remove: (id) => {
      panelRef.current?.focus({ preventScroll: true }); // el botón pulsado desaparece con su fila
      actions.remove(id);
    },
    dragStart: onPointerDown,
    dragKey: onKeyDown,
  });

  // Se abre por la que suena, con la anterior asomando encima
  useLayoutEffect(() => {
    const row = listRef.current?.querySelector<HTMLElement>("[aria-current]");
    if (row) scrollerRef.current!.scrollTop = row.offsetTop - row.offsetHeight;
  }, [listRef]);

  // El foco entra en el panel y, al cerrar, vuelve a donde estaba
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const panel = panelRef.current!;
    panel.focus({ preventScroll: true });
    return () => {
      if (panel.contains(document.activeElement) || document.activeElement === document.body) opener?.focus({ preventScroll: true });
    };
  }, []);

  // Se cierra con Escape o pulsando fuera (los controles de quien lo abre no cuentan como fuera)
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    const around = panelRef.current!.parentElement!;
    const onPointer = (e: PointerEvent) => !around.contains(e.target as Node) && onCloseRef.current();
    function onKey(e: KeyboardEvent) {
      // Arrastrando, Escape cancela el arrastre y no cierra
      if (e.key !== "Escape" || panelRef.current?.querySelector("[data-dragging]")) return;
      e.stopPropagation(); // ni cierra "sonando" ni suelta la selección
      onCloseRef.current();
    }
    document.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey, true); // true: antes que los demás atajos
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey, true);
    };
  }, []);

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label={t.player.queue}
      tabIndex={-1}
      className={`animate-pop mx-auto flex max-h-[min(60vh,30rem)] max-w-2xl flex-col rounded-xl border border-neutral-800 bg-neutral-950 text-sm shadow-[0_16px_48px_-12px_rgba(0,0,0,0.9)] outline-none! ${className}`}
    >
      <div className="flex items-baseline justify-between px-6 pt-4 pb-2 text-neutral-500">
        <p>
          {r(t.player.queue)} <span className="ml-2 tabular-nums text-neutral-600">{r(t.player.of(index + 1, tracks.length))}</span>
        </p>
        <button onClick={onClose} className="-mr-1 px-1 hover:text-white" aria-label={t.player.closeQueue}>
          ×
        </button>
      </div>
      <p className="sr-only" aria-live="polite">
        {moved}
      </p>
      {/* relative: las posiciones de las filas se miden desde aquí */}
      <div ref={scrollerRef} data-drag-scroll className="relative overflow-y-auto overscroll-contain px-6 pb-3">
        <ul ref={listRef} className="drag-list flex flex-col">
          {tracks.map((track, i) => (
            <QueueRow
              key={track.id}
              track={track}
              index={i}
              played={i < index}
              isCurrent={i === index}
              isPlaying={i === index && playing}
              movable={tracks.length > 1}
              actions={rowActions}
            />
          ))}
        </ul>
      </div>
    </div>
  );
}

type RowActions = {
  play: (id: string) => void;
  remove: (id: string) => void;
  dragStart: (e: React.PointerEvent<HTMLElement>, index: number) => void;
  dragKey: (e: React.KeyboardEvent<HTMLElement>, index: number) => void;
};

type RowProps = {
  track: PlayerTrack;
  index: number;
  played: boolean; // va antes que la que suena
  isCurrent: boolean;
  isPlaying: boolean;
  movable: boolean;
  actions: RowActions;
};

// memo: al pasar de canción o mover una, solo se repintan las filas que cambian
const QueueRow = memo(function QueueRow({ track, index, played, isCurrent, isPlaying, movable, actions }: RowProps) {
  const t = useT();
  return (
    <li className="group relative flex items-center gap-3 rounded-md py-1.5" aria-current={isCurrent || undefined}>
      {movable && (
        <DragHandle
          title={track.title}
          onPointerDown={(e) => actions.dragStart(e, index)}
          onKeyDown={(e) => actions.dragKey(e, index)}
          className="-left-5 [@media(hover:none)]:opacity-100"
        />
      )}
      <button
        onClick={() => actions.play(track.id)}
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
        aria-label={isPlaying ? t.library.pause(track.title) : t.library.listen(track.title)}
      >
        <span className="relative h-9 w-9 shrink-0">
          <Cover id={track.id} has={track.cover} className={`h-full w-full rounded ${played ? "opacity-50" : ""}`} />
          <span
            className={`absolute inset-0 grid place-items-center rounded bg-black/60 text-xs text-white transition-opacity duration-150 ${isCurrent ? "" : "opacity-0 group-hover:opacity-100"}`}
            aria-hidden
          >
            {isPlaying ? "❚❚" : "▶"}
          </span>
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block truncate ${isCurrent ? "text-accent" : played ? "text-neutral-500" : "text-neutral-100"}`}>{track.title}</span>
          <span className={`block truncate text-xs ${played ? "text-neutral-600" : "text-neutral-500"}`}>{track.artist}</span>
        </span>
      </button>
      {/* La que suena no se quita: para eso están "siguiente" y cerrar */}
      {!isCurrent && (
        <button
          onClick={() => actions.remove(track.id)}
          className="px-1.5 py-1 text-neutral-500 opacity-0 group-hover:opacity-100 hover:text-white focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
          aria-label={t.player.removeFromQueue(track.title)}
        >
          ×
        </button>
      )}
      <span className="w-9 text-right text-xs tabular-nums text-neutral-500">{track.duration === null ? "–" : clock(track.duration)}</span>
    </li>
  );
});
