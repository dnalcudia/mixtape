"use client";
// "guardar en: usb": a qué carpeta van las canciones que se descargan. Se recuerda en localStorage.
import { useState, useSyncExternalStore } from "react";
import { newPlaylist } from "@/app/library/actions";
import { useRuby, useT } from "@/i18n/I18nProvider";
import Menu, { MenuItem } from "./Menu";

export type SaveFolder = { id: number; name: string };

const KEY = "mixtape:save-to";
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function choose(id: number | null) {
  localStorage.setItem(KEY, String(id ?? ""));
  listeners.forEach((listener) => listener());
}

// La carpeta elegida, o null (canciones sueltas). Si se borró, también null.
export function useSaveFolder(folders: SaveFolder[]): SaveFolder | null {
  const saved = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(KEY),
    () => null,
  );
  return folders.find((folder) => String(folder.id) === saved) ?? null;
}

export default function SaveTo({ folders }: { folders: SaveFolder[] }) {
  const t = useT();
  const r = useRuby();
  const current = useSaveFolder(folders);
  const [name, setName] = useState("");

  async function create(close: () => void) {
    const id = await newPlaylist(name);
    if (id) choose(id);
    setName("");
    close();
  }

  return (
    <Menu
      align="left"
      trigger={
        <span className="block max-w-[60vw] truncate sm:max-w-xs">
          {r(t.download.saveTo)} <span className="text-neutral-300">{current ? current.name : r(t.library.looseSongs)}</span>
        </span>
      }
      className="text-neutral-500 hover:text-white"
    >
      {(close) => (
        <>
          {[null, ...folders].map((folder) => (
            <MenuItem
              key={folder?.id ?? "loose"}
              checked={folder?.id === current?.id}
              onClick={() => {
                choose(folder?.id ?? null);
                close();
              }}
            >
              {folder ? folder.name : r(t.library.looseSongs)}
            </MenuItem>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) void create(close);
            }}
          >
            <input
              data-own-focus
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={100}
              placeholder={t.selection.newFolder}
              aria-label={t.selection.newFolderLabel}
              className="w-full bg-transparent px-3 py-1.5 outline-none placeholder:text-neutral-600"
            />
          </form>
        </>
      )}
    </Menu>
  );
}
