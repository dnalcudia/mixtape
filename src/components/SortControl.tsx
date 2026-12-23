"use client";
// "orden: carpeta ⌄": un menú con las columnas. Elegir otra la usa; elegir la que ya está invierte el sentido (↑ / ↓).
// Dentro de una carpeta ordenada de otra forma ofrece, además, guardar lo que se ve como el orden de la carpeta.

import { useState } from "react";
import type { Sort, SortKey } from "@/lib/sortTracks";
import { useRuby, useT } from "@/i18n/I18nProvider";
import Menu, { MenuItem } from "./Menu";

type Props = {
  sort: Sort;
  inFolder: boolean; // "añadidas" en la biblioteca, "carpeta" dentro de una carpeta
  onChange: (sort: Sort) => void;
  onSaveOrder?: () => void; // sin él, no se ofrece
};

export default function SortControl({ sort, inFolder, onChange, onSaveOrder }: Props) {
  const t = useT();
  const r = useRuby();
  const options: [SortKey, string][] = [
    ["added", inFolder ? t.sort.folder : t.sort.added],
    ["title", t.sort.title],
    ["artist", t.sort.artist],
    ["duration", t.sort.duration],
    ["key", t.sort.key],
  ];
  const arrow = sort.direction === "asc" ? "↑" : "↓";
  const current = options.find(([key]) => key === sort.key)![1];

  return (
    <Menu
      className="hover:text-white"
      trigger={
        <>
          {r(t.sort.current(current))} {sort.direction === "desc" && "↓ "}
          <span aria-hidden>⌄</span>
        </>
      }
    >
      {(close) => (
        <>
          {options.map(([key, label]) => (
            <MenuItem
              key={key}
              checked={key === sort.key}
              mark={arrow}
              title={key === sort.key ? t.sort.flip : undefined}
              onClick={() => {
                // Al invertir, el menú sigue abierto: se ve girar la flecha y se puede deshacer
                if (key === sort.key) return onChange({ key, direction: sort.direction === "asc" ? "desc" : "asc" });
                onChange({ key, direction: "asc" });
                close();
              }}
            >
              {r(label)}
            </MenuItem>
          ))}
          {onSaveOrder && (
            <SaveOrder
              onSave={() => {
                onSaveOrder();
                close();
              }}
            />
          )}
        </>
      )}
    </Menu>
  );
}

// En dos pasos: el orden que tenía la carpeta se pierde
function SaveOrder({ onSave }: { onSave: () => void }) {
  const t = useT();
  const r = useRuby();
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="mt-1 border-t border-neutral-900 pt-1">
      {confirming ? (
        <div className="flex items-baseline gap-3 px-3 py-1.5">
          <span className="text-neutral-500">{r(t.library.confirmSaveOrder)}</span>
          <button onClick={onSave} className="text-neutral-100 hover:text-white">
            {r(t.common.yes)}
          </button>
          <button onClick={() => setConfirming(false)} className="text-neutral-400 hover:text-white">
            {r(t.common.no)}
          </button>
        </div>
      ) : (
        <MenuItem onClick={() => setConfirming(true)}>{r(t.library.saveOrder)}</MenuItem>
      )}
    </div>
  );
}
