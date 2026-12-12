"use client";
// Barra flotante con lo elegido en la biblioteca: añadir a una carpeta, quitar de la actual o soltar la selección.
// Aparece abajo, centrada, subiendo con una animación; si el reproductor está abierto, se coloca encima.

import { useEffect, useRef, useState } from "react";
import { useRuby, useT } from "@/i18n/I18nProvider";

type Folder = { id: number; name: string };

type Props = {
  count: number;
  folders: Folder[]; // carpetas a las que se puede añadir (sin la abierta)
  inFolder: boolean; // ¿estamos dentro de una carpeta? (permite "quitar")
  raised: boolean; // reproductor abierto
  onAdd: (folderId: number) => void;
  onCreate: (name: string) => void;
  onRemove: () => void;
  onClear: () => void;
};

export default function SelectionBar({ count, folders, inFolder, raised, onAdd, onCreate, onRemove, onClear }: Props) {
  const t = useT();
  const r = useRuby();
  const [menuOpen, setMenuOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const menuRef = useRef<HTMLDivElement>(null);

  function closeMenu() {
    setMenuOpen(false);
    setCreating(false);
    setNewName("");
  }

  // Clic fuera del menú o Escape: se cierra. Escape sin menú abierto: suelta la selección.
  useEffect(() => {
    function onPointer(e: PointerEvent) {
      if (!menuRef.current?.contains(e.target as Node)) closeMenu();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      if (menuOpen) closeMenu();
      else onClear();
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen, onClear]);

  function create() {
    const name = newName.trim();
    if (!name) return;
    onCreate(name);
    closeMenu();
  }

  return (
    <div
      className={`animate-rise fixed left-1/2 z-30 -translate-x-1/2 transition-[bottom] duration-300 ${raised ? "bottom-24" : "bottom-8"}`}
      role="toolbar"
      aria-label={t.selection.toolbar}
    >
      <div className="flex items-center gap-1 rounded-full border border-neutral-800 bg-neutral-950/85 p-1 pl-4 shadow-[0_12px_40px_-12px_rgba(0,0,0,0.9)] backdrop-blur-md">
        <span className="pr-2 tabular-nums text-neutral-100">
          {count} <span className="text-neutral-500">{r(t.selection.chosen(count))}</span>
        </span>

        <span className="h-4 w-px bg-neutral-800" aria-hidden />

        {/* Menú "añadir a": se abre hacia arriba */}
        <div ref={menuRef} className="relative">
          <button
            onClick={() => (menuOpen ? closeMenu() : setMenuOpen(true))}
            className={`rounded-full px-3 py-1.5 transition-colors ${menuOpen ? "bg-neutral-800 text-white" : "text-neutral-300 hover:bg-neutral-900 hover:text-white"}`}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
          >
            {r(t.selection.addTo)}
          </button>

          {menuOpen && (
            <div
              className="animate-pop absolute bottom-full left-0 mb-2 w-60 overflow-hidden rounded-2xl border border-neutral-800 bg-neutral-950/95 p-1 shadow-[0_16px_48px_-12px_rgba(0,0,0,0.9)] backdrop-blur-md"
              role="menu"
            >
              {folders.length > 0 && (
                <div className="max-h-56 overflow-y-auto">
                  {folders.map((f) => (
                    <button
                      key={f.id}
                      role="menuitem"
                      onClick={() => {
                        onAdd(f.id);
                        closeMenu();
                      }}
                      className="block w-full truncate rounded-xl px-3 py-2 text-left text-neutral-300 hover:bg-neutral-900 hover:text-white"
                    >
                      {f.name}
                    </button>
                  ))}
                </div>
              )}
              {folders.length > 0 && <div className="mx-2 my-1 h-px bg-neutral-900" />}
              {creating ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    create();
                  }}
                  className="flex items-center gap-2 px-2 py-1"
                >
                  <input
                    data-own-focus
                    autoFocus
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder={t.selection.folderName}
                    maxLength={100}
                    className="min-w-0 flex-1 rounded-lg bg-neutral-900 px-2 py-1.5 text-neutral-100 outline-none placeholder:text-neutral-600"
                    aria-label={t.selection.newFolderLabel}
                  />
                  <button
                    type="submit"
                    disabled={!newName.trim()}
                    className="px-1 text-neutral-200 hover:text-white disabled:text-neutral-700"
                    aria-label={t.selection.createFolder}
                  >
                    ↵
                  </button>
                </form>
              ) : (
                <button
                  role="menuitem"
                  onClick={() => setCreating(true)}
                  className="block w-full rounded-xl px-3 py-2 text-left text-neutral-500 hover:bg-neutral-900 hover:text-white"
                >
                  {r(t.selection.newFolder)}
                </button>
              )}
            </div>
          )}
        </div>

        {inFolder && (
          <button
            onClick={onRemove}
            className="rounded-full px-3 py-1.5 text-neutral-400 transition-colors hover:bg-neutral-900 hover:text-white"
          >
            {r(t.selection.removeHere)}
          </button>
        )}

        <button
          onClick={onClear}
          className="flex h-8 w-8 items-center justify-center rounded-full text-neutral-500 transition-colors hover:bg-neutral-900 hover:text-white"
          aria-label={t.selection.clear}
          title={t.selection.clearHint}
        >
          ×
        </button>
      </div>
    </div>
  );
}
