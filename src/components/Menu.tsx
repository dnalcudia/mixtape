"use client";
// Menú desplegable de toda la app: un botón y un panel con acciones.
// Se cierra con clic fuera, Escape o al elegir; ↑ y ↓ recorren las opciones. Si no cabe hacia abajo, se abre hacia arriba.

import { useEffect, useRef, useState } from "react";

type Props = {
  trigger: React.ReactNode;
  label?: string; // para lectores de pantalla, si el botón es solo un símbolo
  className?: string; // del botón
  openClassName?: string; // del botón, con el menú abierto
  up?: boolean; // siempre hacia arriba (en el reproductor)
  align?: "left" | "right"; // qué borde del panel coincide con el del botón
  panelClassName?: string;
  children: (close: () => void) => React.ReactNode;
};

const ITEMS = "button:not(:disabled), a[href]";
const ROOM = 300; // sitio que se reserva para abrirlo hacia abajo: el menú más alto y el reproductor

export default function Menu({ trigger, label, className = "", openClassName = "text-white", up = false, align = "right", panelClassName = "", children }: Props) {
  const [open, setOpen] = useState<"up" | "down" | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const close = () => setOpen(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => !rootRef.current?.contains(e.target as Node) && setOpen(null);
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation(); // Escape cierra el menú y nada más (no suelta también las canciones elegidas)
        setOpen(null);
        buttonRef.current?.focus();
      } else if (!e.shiftKey && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
        e.preventDefault();
        const items = [...(panelRef.current?.querySelectorAll<HTMLElement>(ITEMS) ?? [])];
        const at = items.indexOf(document.activeElement as HTMLElement);
        const next = e.key === "ArrowDown" ? at + 1 : at < 0 ? items.length - 1 : at - 1;
        items.at(next % items.length)?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey, true); // true: antes que los demás atajos
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  return (
    <div
      ref={rootRef}
      className="relative"
      onBlur={(e) => {
        // Con Tab se sale del menú: se cierra (relatedTarget null = el foco no fue a ningún otro sitio de la página)
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) close();
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        onClick={(e) => {
          const room = window.innerHeight - e.currentTarget.getBoundingClientRect().bottom;
          setOpen(open ? null : up || room < ROOM ? "up" : "down");
        }}
        className={`${className} ${open ? openClassName : ""}`}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open !== null}
      >
        {trigger}
      </button>
      {open && (
        <div
          ref={panelRef}
          role="menu"
          className={`animate-pop absolute ${align === "left" ? "left-0" : "right-0"} z-30 w-max min-w-44 rounded-xl border border-neutral-800 bg-neutral-950 p-1 text-left shadow-[0_16px_48px_-12px_rgba(0,0,0,0.9)] ${open === "up" ? "bottom-full mb-2 [transform-origin:bottom_right]" : "top-full mt-2 [transform-origin:top_right]"} ${panelClassName}`}
        >
          {children(close)}
        </div>
      )}
    </div>
  );
}

// Una opción del menú. checked: es la elegida de varias (✓)
type ItemProps = {
  onClick: () => void;
  checked?: boolean;
  danger?: boolean;
  mark?: React.ReactNode; // en lugar de ✓
  title?: string;
  children: React.ReactNode;
};
export function MenuItem({ onClick, checked, danger = false, mark = "✓", title, children }: ItemProps) {
  return (
    <button
      type="button"
      role={checked === undefined ? "menuitem" : "menuitemradio"}
      aria-checked={checked}
      onClick={onClick}
      title={title}
      className={`flex w-full items-center justify-between gap-6 rounded-lg px-3 py-1.5 text-left hover:bg-neutral-900 ${danger ? "text-red-400 hover:text-red-300" : checked ? "text-neutral-100" : "text-neutral-400 hover:text-white"}`}
    >
      <span>{children}</span>
      {checked && <span aria-hidden>{mark}</span>}
    </button>
  );
}

// Un dato al pie del menú, no pulsable
export function MenuInfo({ children, title }: { children: React.ReactNode; title?: string }) {
  return (
    <p className="px-3 py-1.5 text-xs tabular-nums text-neutral-600" title={title}>
      {children}
    </p>
  );
}
