"use client";
// Barra de reproducción fija abajo. No tiene estado propio: la controla <Library /> (componente "controlado").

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
  onCrossfade: () => void; // pasa a la siguiente opción: 0 → 3 → 6 → 10 → 0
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

export default function Player(props: Props) {
  const { title, artist, playing, time, duration, position, queueLength, shuffle, crossfade } = props;
  const { onToggle, onNext, onPrevious, onShuffle, onCrossfade, onSeek, onClose } = props;
  const progress = duration ? Math.min(time / duration, 1) : 0;

  return (
    <div
      style={{ viewTransitionName: "player" }} // capa propia en las transiciones: siempre por encima del contenido
      className="fixed inset-x-0 bottom-0 z-20 border-t border-neutral-900 bg-[#0a0a0a] text-sm"
    >
      {/* Línea de progreso: clic para saltar a ese punto */}
      <div
        className="group h-3 -translate-y-1.5 cursor-pointer"
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          onSeek(((e.clientX - box.left) / box.width) * duration);
        }}
        role="slider"
        aria-label="Posición"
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
          <button onClick={onPrevious} className="hover:text-white" aria-label="Anterior">
            <SkipIcon flip />
          </button>
          <button
            onClick={onToggle}
            className="w-5 text-center text-neutral-200 hover:text-white"
            aria-label={playing ? "Pausa" : "Reproducir"}
          >
            {playing ? "❚❚" : "▶"}
          </button>
          <button onClick={onNext} className="hover:text-white" aria-label="Siguiente">
            <SkipIcon />
          </button>
        </div>
        <span className="min-w-0 flex-1 truncate">
          <span className="text-neutral-100">{title}</span>
          <span className="text-neutral-500"> · {artist}</span>
        </span>
        <button
          onClick={onCrossfade}
          className={`tabular-nums ${crossfade ? "text-neutral-300 hover:text-white" : "text-neutral-600 hover:text-neutral-300"}`}
          title="Fundido entre canciones: pulsa para cambiar (sin / 3 / 6 / 10 s)"
        >
          {crossfade ? `fundido ${crossfade} s` : "sin fundido"}
        </button>
        <button
          onClick={onShuffle}
          className={shuffle ? "text-neutral-100" : "text-neutral-600 hover:text-neutral-300"}
          aria-pressed={shuffle}
        >
          aleatorio
        </button>
        {queueLength > 1 && (
          <span className="tabular-nums text-neutral-600" title="Posición en la cola">
            {position} de {queueLength}
          </span>
        )}
        <span className="tabular-nums text-neutral-500">
          {clock(time)} / {clock(duration)}
        </span>
        <button onClick={onClose} className="text-neutral-600 hover:text-neutral-300" aria-label="Cerrar reproductor">
          ×
        </button>
      </div>
    </div>
  );
}
