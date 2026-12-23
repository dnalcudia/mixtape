"use client";
// "ordenar por: añadidas · título · artista · duración · tono  ↑"
// Pulsar otra columna la elige; pulsar la que ya está elegida (o la flecha) invierte el sentido.

import type { Sort, SortKey } from "@/lib/sortTracks";
import { useRuby, useT } from "@/i18n/I18nProvider";

type Props = {
  sort: Sort;
  inFolder: boolean; // "añadidas" en la biblioteca, "carpeta" dentro de una carpeta
  onChange: (sort: Sort) => void;
};

export default function SortControl({ sort, inFolder, onChange }: Props) {
  const t = useT();
  const r = useRuby();
  const options: [SortKey, string][] = [
    ["added", inFolder ? t.sort.folder : t.sort.added],
    ["title", t.sort.title],
    ["artist", t.sort.artist],
    ["duration", t.sort.duration],
    ["key", t.sort.key],
  ];
  const flip = () => onChange({ ...sort, direction: sort.direction === "asc" ? "desc" : "asc" });

  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-neutral-600" role="group" aria-label={t.sort.label}>
      <span className="whitespace-nowrap">{r(t.sort.by)}</span>
      {options.map(([key, label]) => (
        <button
          key={key}
          onClick={() => (key === sort.key ? flip() : onChange({ key, direction: "asc" }))}
          className={`transition-colors ${key === sort.key ? "text-neutral-100" : "hover:text-neutral-300"}`}
          aria-pressed={key === sort.key}
        >
          {r(label)}
        </button>
      ))}
      {/* La flecha gira media vuelta al invertir: ↑ = normal (A→Z, corta→larga), ↓ = al revés */}
      <button
        onClick={flip}
        className="inline-block text-neutral-300 transition-transform duration-300 hover:text-white"
        style={{ transform: sort.direction === "desc" ? "rotate(180deg)" : "none" }}
        aria-label={sort.direction === "asc" ? t.sort.flipAsc : t.sort.flipDesc}
        title={t.sort.flip}
      >
        ↑
      </button>
    </div>
  );
}
