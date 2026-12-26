"use client";
// Barra de reproducción fija abajo. La controla <PlayerProvider /> (componente "controlado"); lo único suyo es si la cola
// está abierta.

import { useState } from "react";
import { useRuby, useT } from "@/i18n/I18nProvider";
import Menu, { MenuInfo, MenuItem } from "./Menu";
import type { PlayerTrack } from "./PlayerProvider";
import QueuePanel, { type QueueActions } from "./QueuePanel";
import { clock, CurrentTime, ProgressLine, QueueIcon, ShuffleIcon, SkipIcon, VolumeControl } from "./playerParts";

type Props = {
  ref: React.Ref<HTMLDivElement>;
  cover: React.ReactNode;
  hidden: boolean; // con la pantalla "sonando" abierta, la barra baja y se esconde
  onExpand: () => void;
  trackId: string;
  title: string;
  artist: string;
  playing: boolean;
  duration: number;
  position: number; // 3 → "3 de 12"
  queue: PlayerTrack[];
  queueActions: QueueActions;
  notice: { id: string; title: string } | null; // recién añadida "a continuación": se dice un momento
  shuffle: boolean;
  crossfade: number; // segundos (0 = sin fundido)
  crossfadeOptions: number[];
  onCrossfade: (seconds: number) => void;
  volume: number; // 0–1 (0 = en silencio)
  onVolume: (value: number) => void;
  onMute: () => void;
  onToggle: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onShuffle: () => void;
  onSeek: (seconds: number) => void;
  onClose: () => void;
};

export default function Player({ ref, ...props }: Props) {
  const { cover, title, artist, playing, duration, position, queue, notice, shuffle, crossfade, crossfadeOptions } = props;
  const { onToggle, onNext, onPrevious, onShuffle, onCrossfade, onSeek, onClose, volume, onVolume, onMute, hidden, onExpand } = props;
  const t = useT();
  const r = useRuby();
  const [queueOpen, setQueueOpen] = useState(false);

  return (
    <div
      style={{ viewTransitionName: "player" }} // capa propia en las transiciones: siempre por encima del contenido
      ref={ref}
      inert={hidden}
      className={`group/player animate-slide-up fixed inset-x-0 bottom-0 z-20 border-t border-neutral-900 bg-[#0a0a0a] text-sm transition-transform duration-[420ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none ${hidden ? "translate-y-full" : ""}`}
    >
      {queueOpen && !hidden && (
        <QueuePanel
          tracks={queue}
          currentId={props.trackId}
          playing={playing}
          actions={props.queueActions}
          onClose={() => setQueueOpen(false)}
          className="absolute inset-x-3 bottom-full mb-3"
        />
      )}
      <p className="sr-only" aria-live="polite">
        {notice && `${t.player.upNext}: ${notice.title}`}
      </p>

      <ProgressLine trackId={props.trackId} duration={duration} onSeek={onSeek} />

      <div className="mx-auto flex max-w-2xl items-center gap-4 px-6 pb-4">
        {/* Portada y título abren la pantalla "sonando" */}
        <button
          onClick={onExpand}
          className="group/open flex min-w-0 flex-1 items-center gap-4 text-left"
          aria-label={t.player.expand}
          title={t.player.expand}
        >
          {cover}
          <span className="block min-w-0 flex-1">
            <span className="block truncate text-neutral-100 group-hover/open:text-white">{title}</span>
            {/* key: al cambiar entre el artista y el aviso, aparece con un fundido */}
            <span key={notice?.id} className="animate-fade block truncate text-xs text-neutral-500">
              {notice ? (
                <>
                  {r(t.player.upNext)} · {notice.title}
                </>
              ) : (
                artist
              )}
            </span>
          </span>
        </button>
        <div className="flex items-center gap-3 text-neutral-400">
          <button onClick={onPrevious} className="hover:text-white" aria-label={t.player.previous}>
            <SkipIcon flip />
          </button>
          <button
            onClick={onToggle}
            className="w-5 text-center text-neutral-200 hover:text-white"
            aria-label={playing ? t.player.pause : t.player.play}
          >
            {playing ? "❚❚" : "▶"}
          </button>
          <button onClick={onNext} className="hover:text-white" aria-label={t.player.next}>
            <SkipIcon />
          </button>
        </div>
        {/* Posición en la cola: solo al pasar el ratón por el reproductor (con la cola abierta ya lo dice ella) */}
        {queue.length > 1 && !queueOpen && (
          <span className="max-w-0 overflow-hidden whitespace-nowrap tabular-nums text-neutral-600 opacity-0 transition-all duration-300 group-hover/player:max-w-24 group-hover/player:opacity-100 group-focus-within/player:max-w-24 group-focus-within/player:opacity-100">
            {r(t.player.of(position, queue.length))}
          </span>
        )}
        <span className="hidden tabular-nums text-neutral-500 sm:block">
          <CurrentTime /> / {clock(duration)}
        </span>
        {/* En ventana estrecha queda el altavoz y Mayús+↑ / ↓ */}
        <VolumeControl volume={volume} onVolume={onVolume} onMute={onMute} className="hidden sm:block" />
        <button
          onClick={onShuffle}
          className={shuffle ? "text-neutral-100" : "text-neutral-600 hover:text-neutral-300"}
          aria-pressed={shuffle}
          aria-label={t.player.shuffle}
          title={shuffle ? t.player.shuffleOn : t.player.shuffle}
        >
          <ShuffleIcon />
        </button>
        {/* En ventana estrecha no cabe sin comerse el título: la cola se abre desde el menú ⋯ */}
        <button
          onClick={() => setQueueOpen(!queueOpen)}
          className={`hidden sm:block ${queueOpen ? "text-neutral-100" : "text-neutral-600 hover:text-neutral-300"}`}
          aria-expanded={queueOpen}
          aria-label={t.player.queue}
          title={t.player.queue}
        >
          <QueueIcon />
        </button>
        {/* Menú ⋯ con los ajustes que se tocan poco (por ahora, el fundido entre canciones) */}
        <Menu up trigger="⋯" label={t.player.more} className="text-neutral-600 hover:text-neutral-300">
          {(close) => (
            <>
              <div className="sm:hidden">
                <MenuItem
                  onClick={() => {
                    setQueueOpen(true);
                    close();
                  }}
                >
                  {r(t.player.queue)}
                </MenuItem>
              </div>
              <MenuInfo>{r(t.player.crossfade)}</MenuInfo>
              {crossfadeOptions.map((seconds) => (
                <MenuItem
                  key={seconds}
                  checked={seconds === crossfade}
                  onClick={() => {
                    onCrossfade(seconds);
                    close();
                  }}
                >
                  {r(seconds ? `${seconds} s` : t.player.noCrossfade)}
                </MenuItem>
              ))}
            </>
          )}
        </Menu>
        <button onClick={onClose} className="text-neutral-600 hover:text-neutral-300" aria-label={t.player.close}>
          ×
        </button>
      </div>
    </div>
  );
}
