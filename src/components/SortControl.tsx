"use client";
// "ordenar por: añadidas · título · artista · duración · tono  ↑"
// Pulsar otra columna la elige; pulsar la que ya está elegida (o la flecha) invierte el sentido.

import type { Sort, SortKey } from "@/lib/sortTracks";

type Props = {
  sort: Sort;
  addedLabel: string; // "añadidas" en la biblioteca, "carpeta" dentro de una carpeta
  onChange: (sort: Sort) => void;
};

export default function SortControl({ sort, addedLabel, onChange }: Props) {
  const options: [SortKey, string][] = [
    ["added", addedLabel],
    ["title", "título"],
    ["artist", "artista"],
    ["duration", "duración"],
    ["key", "tono"],
  ];
  const flip = () => onChange({ ...sort, direction: sort.direction === "asc" ? "desc" : "asc" });

  return (
    <div className="flex items-baseline gap-3 text-neutral-600" role="group" aria-label="Ordenar canciones">
      <span>ordenar por</span>
      {options.map(([key, label]) => (
        <button
          key={key}
          onClick={() => (key === sort.key ? flip() : onChange({ key, direction: "asc" }))}
          className={`transition-colors ${key === sort.key ? "text-neutral-100" : "hover:text-neutral-300"}`}
          aria-pressed={key === sort.key}
        >
          {label}
        </button>
      ))}
      {/* La flecha gira media vuelta al invertir: ↑ = normal (A→Z, corta→larga), ↓ = al revés */}
      <button
        onClick={flip}
        className="inline-block text-neutral-300 transition-transform duration-300 hover:text-white"
        style={{ transform: sort.direction === "desc" ? "rotate(180deg)" : "none" }}
        aria-label={
          sort.direction === "asc" ? "Invertir el orden (ahora: normal)" : "Invertir el orden (ahora: al revés)"
        }
        title="Invertir el orden"
      >
        ↑
      </button>
    </div>
  );
}
