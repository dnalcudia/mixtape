"use client";
// Fila para crear una carpeta dentro de la lista. Se abre con una animación y, al crear o cancelar,
// se cierra con otra antes de desaparecer.
//
// React quita un elemento en cuanto deja de pintarse, sin esperar a ninguna animación. Para que pueda
// "irse" animado, la fila tiene su propia fase: "open" → "closing" (anima) → avisa al padre (onClosed),
// que entonces sí la quita.

import { useRef, useState } from "react";

type Props = {
  onCreate: (name: string) => void;
  onClosed: () => void;
};

export default function NewFolderRow({ onCreate, onClosed }: Props) {
  const [phase, setPhase] = useState<"open" | "closing">("open");
  const [name, setName] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const clean = name.trim();

  function close() {
    if (phase === "closing") return; // ya se está cerrando: nunca se crea ni se cierra dos veces
    setPhase("closing");
  }

  function create() {
    if (phase === "closing") return;
    if (!clean) return close();
    onCreate(clean);
    close();
  }

  return (
    <li
      className={phase === "open" ? "animate-folder-in" : "animate-folder-out"}
      // Cuando termina la animación de cierre, el padre quita la fila
      onAnimationEnd={(e) => {
        if (phase === "closing" && e.target === e.currentTarget) onClosed();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          create();
        }}
        className="group my-2 flex items-center gap-3 rounded-xl bg-neutral-900/70 py-1.5 pr-1.5 pl-3 ring-1 ring-neutral-800 transition-shadow focus-within:ring-neutral-600 focus-within:shadow-[0_0_0_4px_rgba(255,255,255,0.03)]"
        // Clic en cualquier parte de la fila: el foco va al campo
        onClick={() => inputRef.current?.focus()}
      >
        {/* Icono de carpeta (SVG): se ilumina mientras escribes */}
        <svg
          viewBox="0 0 16 16"
          className={`h-4 w-4 shrink-0 transition-colors ${clean ? "text-neutral-200" : "text-neutral-600"}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.3"
          aria-hidden
        >
          <path d="M1.75 4.25c0-.69.56-1.25 1.25-1.25h3l1.5 1.5H13c.69 0 1.25.56 1.25 1.25v6.5c0 .69-.56 1.25-1.25 1.25H3c-.69 0-1.25-.56-1.25-1.25v-8Z" />
        </svg>

        <input
          ref={inputRef}
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={100}
          placeholder="nombre de la carpeta"
          onKeyDown={(e) => e.key === "Escape" && close()}
          // Clic fuera: con nombre se crea, vacío se cancela
          onBlur={create}
          className="min-w-0 flex-1 bg-transparent py-1 text-neutral-100 outline-none placeholder:text-neutral-600"
          aria-label="Nombre de la carpeta nueva"
        />

        {/* onMouseDown + preventDefault: pulsar los botones no le quita el foco al campo
            (si lo hiciera, el onBlur actuaría antes que el botón) */}
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            e.stopPropagation();
            close();
          }}
          className="flex h-7 w-7 items-center justify-center rounded-lg text-neutral-500 transition-colors hover:bg-neutral-800 hover:text-white"
          aria-label="Cancelar"
          title="Cancelar (Esc)"
        >
          ×
        </button>
        <button
          type="submit"
          onMouseDown={(e) => e.preventDefault()}
          disabled={!clean}
          className="rounded-lg bg-neutral-100 px-3 py-1 text-neutral-900 transition-[background-color,opacity,transform] hover:bg-white active:scale-95 disabled:cursor-default disabled:opacity-25"
          title="Crear (Enter)"
        >
          crear
        </button>
      </form>
    </li>
  );
}
