"use client";
// Asa para ordenar una lista (useDragSort): seis puntos que salen al pasar por la fila (group). touch-none: con el dedo,
// arrastra y no hace scroll.
import { useT } from "@/i18n/I18nProvider";

type Props = {
  title: string; // de la canción que mueve
  onPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => void;
  className: string; // dónde va
};

export default function DragHandle({ title, onPointerDown, onKeyDown, className }: Props) {
  const t = useT();
  return (
    <button
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      className={`drag-handle absolute inset-y-0 flex w-5 cursor-grab touch-none items-center text-neutral-600 opacity-0 group-hover:opacity-100 hover:text-neutral-300 focus-visible:opacity-100 ${className}`}
      aria-label={t.library.move(title)}
      title={t.library.moveHint}
    >
      <svg viewBox="0 0 8 14" className="h-3.5 w-2 fill-current" aria-hidden>
        {[2, 7, 12].flatMap((y) => [1.5, 6.5].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.1" />))}
      </svg>
    </button>
  );
}
