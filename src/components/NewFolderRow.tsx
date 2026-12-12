"use client";
// Fila para crear una carpeta dentro de la lista. Se abre con una animación y, al crear o cancelar,
// se cierra con otra antes de desaparecer.
//
// React quita un elemento en cuanto deja de pintarse, sin esperar a ninguna animación. Para que pueda
// "irse" animado, la fila tiene su propia fase: "open" → "closing" (anima) → avisa al padre (onClosed),
// que entonces sí la quita.

import { useRef, useState } from "react";
import { useRuby, useT } from "@/i18n/I18nProvider";

type Props = {
  onCreate: (name: string) => void;
  onClosed: () => void;
};

export default function NewFolderRow({ onCreate, onClosed }: Props) {
  const t = useT();
  const r = useRuby();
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
      {/* Minimalista: sin tarjeta, solo una línea fina debajo (como el buscador) que se aclara al escribir */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          create();
        }}
        className="group relative flex items-center gap-4 py-2.5"
      >
        {/* La línea de abajo se dibuja de izquierda a derecha al abrir y se recoge al cerrar */}
        <span
          aria-hidden
          className={`absolute inset-x-0 bottom-0 h-px origin-left bg-neutral-600 transition-colors group-focus-within:bg-neutral-300 ${phase === "open" ? "animate-line-in" : "animate-line-out"}`}
        />
        <input
          data-own-focus
          ref={inputRef}
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={100}
          placeholder={t.selection.folderName}
          onKeyDown={(e) => e.key === "Escape" && close()}
          // Clic fuera: con nombre se crea, vacío se cancela
          onBlur={create}
          className="animate-fade-right min-w-0 flex-1 bg-transparent text-neutral-100 outline-none placeholder:text-neutral-600"
          aria-label={t.selection.newFolderLabel}
        />

        {/* onMouseDown + preventDefault: pulsar los botones no le quita el foco al campo
            (si lo hiciera, el onBlur actuaría antes que el botón) */}
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={close}
          className="text-neutral-600 transition-colors hover:text-neutral-300"
          title={t.newFolder.cancelHint}
        >
          {r(t.common.cancel)}
        </button>
        <button
          type="submit"
          onMouseDown={(e) => e.preventDefault()}
          disabled={!clean}
          className="text-neutral-100 transition-colors hover:text-white disabled:cursor-default disabled:text-neutral-700"
          title={t.newFolder.createHint}
        >
          {r(t.common.create)}
        </button>
      </form>
    </li>
  );
}
