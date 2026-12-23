"use client";
// Barra de reproducción fija abajo. La controla <PlayerProvider /> (componente "controlado");
// su único estado propio es si el menú ⋯ está abierto.

import { useEffect, useRef, useState } from "react";
import { useRuby, useT } from "@/i18n/I18nProvider";

type Props = {
  title: string;
  artist: string;
  playing: boolean;
  time: number; // segundos
  duration: number;
  position: number; // 3 → "3 de 12"
  queueLength: number;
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

function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// Iconos dibujados con SVG: los caracteres ⏮ ⏭ se ven como emoji de colores en el Mac.
function SkipIcon({ flip = false }: { flip?: boolean }) {
  return (
    <svg viewBox="0 0 12 12" className={`h-3 w-3 fill-current ${flip ? "-scale-x-100" : ""}`} aria-hidden>
      <path d="M1 1.5v9l7-4.5z" />
      <rect x="9" y="1.5" width="1.6" height="9" />
    </svg>
  );
}

// Altavoz con 0, 1 o 2 ondas según el volumen (tachado en silencio)
function VolumeIcon({ volume }: { volume: number }) {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>
      <path d="M2 6h2.5L8 3v10L4.5 10H2z" fill="currentColor" stroke="none" />
      {volume === 0 ? (
        <path d="M10.5 6l4 4M14.5 6l-4 4" />
      ) : (
        <>
          <path d="M10.5 5.8a3 3 0 0 1 0 4.4" />
          {volume > 0.5 && <path d="M12.6 3.8a6 6 0 0 1 0 8.4" />}
        </>
      )}
    </svg>
  );
}

// Icono de aleatorio: dos flechas que se cruzan
function ShuffleIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>
      <path d="M1.5 4h2.6c1.1 0 2.1.6 2.7 1.5l2.4 5c.6.9 1.6 1.5 2.7 1.5h2.6M1.5 12h2.6c1.1 0 2.1-.6 2.7-1.5M9.2 5.5c.6-.9 1.6-1.5 2.7-1.5h2.6M12.5 2l2 2-2 2M12.5 10l2 2-2 2" />
    </svg>
  );
}

export default function Player(props: Props) {
  const { title, artist, playing, time, duration, position, queueLength, shuffle, crossfade, crossfadeOptions } = props;
  const { onToggle, onNext, onPrevious, onShuffle, onCrossfade, onSeek, onClose, volume, onVolume, onMute } = props;
  const t = useT();
  const r = useRuby();
  const progress = duration ? Math.min(time / duration, 1) : 0;
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Menú ⋯ abierto: se cierra con clic fuera o Escape
  useEffect(() => {
    if (!menuOpen) return;
    const onPointer = (e: PointerEvent) => !menuRef.current?.contains(e.target as Node) && setMenuOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  return (
    <div
      style={{ viewTransitionName: "player" }} // capa propia en las transiciones: siempre por encima del contenido
      className="group/player fixed inset-x-0 bottom-0 z-20 border-t border-neutral-900 bg-[#0a0a0a] text-sm"
    >
      {/* Línea de progreso: clic para saltar a ese punto */}
      <div
        className="group h-3 -translate-y-1.5 cursor-pointer"
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          onSeek(((e.clientX - box.left) / box.width) * duration);
        }}
        role="slider"
        aria-label={t.player.position}
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(time)}
        tabIndex={-1}
      >
        <div className="mt-1.5 h-px bg-neutral-800 group-hover:h-0.5">
          <div className="h-full bg-neutral-300" style={{ width: `${progress * 100}%` }} />
        </div>
      </div>

      <div className="mx-auto flex max-w-2xl items-center gap-4 px-6 pb-4">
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
        <span className="min-w-0 flex-1 truncate">
          <span className="text-neutral-100">{title}</span>
          <span className="text-neutral-500"> · {artist}</span>
        </span>
        {/* Posición en la cola: solo al pasar el ratón por el reproductor */}
        {queueLength > 1 && (
          <span className="max-w-0 overflow-hidden whitespace-nowrap tabular-nums text-neutral-600 opacity-0 transition-all duration-300 group-hover/player:max-w-24 group-hover/player:opacity-100 group-focus-within/player:max-w-24 group-focus-within/player:opacity-100">
            {r(t.player.of(position, queueLength))}
          </span>
        )}
        <span className="tabular-nums text-neutral-500">
          {clock(time)} / {clock(duration)}
        </span>
        {/* Volumen: el altavoz silencia (o vuelve a sonar) y la barrita ajusta. Mayús+↑ / Mayús+↓ desde el teclado */}
        <div className="flex items-center gap-2">
          <button
            onClick={onMute}
            className={volume === 0 ? "text-neutral-300 hover:text-white" : "text-neutral-600 hover:text-neutral-300"}
            aria-label={volume === 0 ? t.player.unmute : t.player.mute}
          >
            <VolumeIcon volume={volume} />
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={volume}
            onChange={(e) => onVolume(Number(e.target.value))}
            className="volume-slider hidden w-16 sm:block" // en ventana estrecha queda el altavoz y Mayús+↑ / ↓
            data-own-focus
            // --fill: hasta dónde se pinta la parte "llena" de la barra (ver globals.css)
            style={{ "--fill": `${volume * 100}%` } as React.CSSProperties}
            aria-label={t.player.volume}
            aria-valuetext={`${Math.round(volume * 100)} %`}
          />
        </div>
        <button
          onClick={onShuffle}
          className={shuffle ? "text-neutral-100" : "text-neutral-600 hover:text-neutral-300"}
          aria-pressed={shuffle}
          aria-label={t.player.shuffle}
          title={shuffle ? t.player.shuffleOn : t.player.shuffle}
        >
          <ShuffleIcon />
        </button>
        {/* Menú ⋯ con los ajustes que se tocan poco (por ahora, el fundido entre canciones) */}
        <div ref={menuRef} className="relative">
          <button
            onClick={() => setMenuOpen((open) => !open)}
            className={menuOpen ? "text-white" : "text-neutral-600 hover:text-neutral-300"}
            aria-label={t.player.more}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
          >
            ⋯
          </button>
          {menuOpen && (
            <div
              role="menu"
              className="animate-pop absolute right-0 bottom-full mb-3 w-44 rounded-xl border border-neutral-800 bg-neutral-950/95 p-1 shadow-[0_16px_48px_-12px_rgba(0,0,0,0.9)] backdrop-blur-md [transform-origin:bottom_right]"
            >
              <p className="px-3 pt-1.5 pb-1 text-xs text-neutral-600">{r(t.player.crossfade)}</p>
              {crossfadeOptions.map((seconds) => (
                <button
                  key={seconds}
                  role="menuitemradio"
                  aria-checked={seconds === crossfade}
                  onClick={() => {
                    onCrossfade(seconds);
                    setMenuOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left hover:bg-neutral-900 ${seconds === crossfade ? "text-neutral-100" : "text-neutral-400"}`}
                >
                  {r(seconds ? `${seconds} s` : t.player.noCrossfade)}
                  {seconds === crossfade && <span aria-hidden>✓</span>}
                </button>
              ))}
            </div>
          )}
        </div>
        <button onClick={onClose} className="text-neutral-600 hover:text-neutral-300" aria-label={t.player.close}>
          ×
        </button>
      </div>
    </div>
  );
}
