"use client";
// Piezas que comparten la barra de reproducción y la pantalla "sonando".

import { useState } from "react";
import { useT } from "@/i18n/I18nProvider";
import { usePlaybackSecond, usePlaybackTime } from "./playbackTime";

export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// Iconos dibujados con SVG: los caracteres ⏮ ⏭ se ven como emoji de colores en el Mac.
export function SkipIcon({ flip = false }: { flip?: boolean }) {
  return (
    <svg viewBox="0 0 12 12" className={`h-3 w-3 fill-current ${flip ? "-scale-x-100" : ""}`} aria-hidden>
      <path d="M1 1.5v9l7-4.5z" />
      <rect x="9" y="1.5" width="1.6" height="9" />
    </svg>
  );
}

// Altavoz con 0, 1 o 2 ondas según el volumen (tachado en silencio)
export function VolumeIcon({ volume }: { volume: number }) {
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
export function ShuffleIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>
      <path d="M1.5 4h2.6c1.1 0 2.1.6 2.7 1.5l2.4 5c.6.9 1.6 1.5 2.7 1.5h2.6M1.5 12h2.6c1.1 0 2.1-.6 2.7-1.5M9.2 5.5c.6-.9 1.6-1.5 2.7-1.5h2.6M12.5 2l2 2-2 2M12.5 10l2 2-2 2" />
    </svg>
  );
}

// Icono de la cola: una lista con la que suena arriba
export function QueueIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>
      <path d="M8 4h6.5M1.5 8.5h13M1.5 12.5h13" />
      <path d="M1.5 1.5v5l4-2.5z" fill="currentColor" stroke="none" />
    </svg>
  );
}

// Por dónde va la canción: "1:32"
export function CurrentTime() {
  return clock(usePlaybackSecond());
}

// Línea de progreso, del color de la portada. Se pulsa o se arrastra para saltar a un punto, y al pasar por encima dice
// cuál es. Con el teclado, ← y → (los atiende PlayerProvider en toda la app).
type ProgressProps = { trackId: string; duration: number; onSeek: (seconds: number) => void };
export function ProgressLine({ trackId, duration, onSeek }: ProgressProps) {
  const t = useT();
  const time = usePlaybackTime();
  // Dónde está el puntero (0–1). dragging: de qué canción se está arrastrando; si cambia a mitad, no se salta en la nueva
  const [pointer, setPointer] = useState<number | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const active = dragging === trackId && pointer !== null;
  // Al arrastrar se mueve solo la línea; la canción salta al soltar (saltar a cada paso sonaría a trompicones)
  const progress = active ? pointer : duration ? Math.min(time / duration, 1) : 0;
  const ratio = (e: React.PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
  };

  return (
    <div
      className="group relative h-3 -translate-y-1.5 cursor-pointer touch-none select-none"
      onPointerDown={(e) => {
        if (e.button !== 0 || !e.isPrimary) return;
        e.currentTarget.setPointerCapture(e.pointerId); // sigue aunque el puntero se salga de la línea
        setPointer(ratio(e));
        setDragging(trackId);
      }}
      onPointerMove={(e) => setPointer(ratio(e))}
      onPointerUp={(e) => {
        if (active) onSeek(ratio(e) * duration);
        setDragging(null);
        if (e.pointerType !== "mouse") setPointer(null);
      }}
      onPointerCancel={() => setDragging(null)}
      onLostPointerCapture={() => setDragging(null)}
      onPointerLeave={() => dragging === null && setPointer(null)}
      role="slider"
      aria-label={t.player.position}
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(time)}
      aria-valuetext={clock(time)}
      tabIndex={0}
    >
      {/* La línea crece desde su centro: con height cambiaría de sitio */}
      <div className={`absolute inset-x-0 top-1.5 h-px bg-neutral-800 transition-transform duration-200 group-hover:scale-y-300 ${active ? "scale-y-300" : ""}`}>
        <div className="bg-accent h-full transition-colors duration-500" style={{ width: `${progress * 100}%` }} />
      </div>
      <span
        className={`bg-accent absolute top-1.5 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full transition-[scale,opacity] duration-200 group-hover:scale-100 group-hover:opacity-100 ${active ? "" : "scale-50 opacity-0"}`}
        style={{ left: `${progress * 100}%` }}
        aria-hidden
      />
      {pointer !== null && (
        <span
          className="animate-fade pointer-events-none absolute bottom-full mb-1 -translate-x-1/2 rounded bg-neutral-900 px-1.5 py-0.5 text-xs tabular-nums text-neutral-300"
          style={{ left: `clamp(1.5rem, ${pointer * 100}%, 100% - 1.5rem)` }}
          aria-hidden
        >
          {clock(pointer * duration)}
        </span>
      )}
    </div>
  );
}

// Volumen: el altavoz silencia (o vuelve a sonar) y la barrita ajusta. Mayús+↑ / Mayús+↓ desde el teclado
type VolumeProps = { volume: number; onVolume: (value: number) => void; onMute: () => void; className?: string };
export function VolumeControl({ volume, onVolume, onMute, className = "" }: VolumeProps) {
  const t = useT();
  return (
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
        className={`volume-slider w-16 ${className}`}
        data-own-focus
        // --fill: hasta dónde se pinta la parte "llena" de la barra (ver globals.css)
        style={{ "--fill": `${volume * 100}%` } as React.CSSProperties}
        aria-label={t.player.volume}
        aria-valuetext={`${Math.round(volume * 100)} %`}
      />
    </div>
  );
}
