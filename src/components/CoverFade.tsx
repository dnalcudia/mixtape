"use client";
// Portada de lo que suena: al cambiar de canción, la nueva aparece encima de la anterior mientras el audio hace su fundido.
import { useState } from "react";
import Cover from "./Cover";

type Track = { id: string; cover: boolean | null };
type Props = {
  track: Track;
  seconds: number; // lo que dura el fundido del audio (0 = cambio sin fundido)
  size?: "small" | "large";
  className?: string;
};

const MIN = 0.45; // aunque el audio cambie de golpe, la portada no
const MAX_LAYERS = 3; // saltando muchas canciones seguidas no se acumulan

export default function CoverFade({ track, seconds, size = "small", className = "" }: Props) {
  // Capas de abajo arriba. Cada una con su número, por si la misma canción vuelve antes de terminar el fundido
  const [layers, setLayers] = useState([{ n: 0, track }]);
  const top = layers[layers.length - 1];
  // Cambiar el estado mientras se pinta: React lo permite para reaccionar a una prop y repinta antes de enseñar nada
  if (top.track.id !== track.id) setLayers([...layers.slice(1 - MAX_LAYERS), { n: top.n + 1, track }]);

  return (
    <span className={`relative block ${className}`}>
      {layers.map((layer, i) => (
        <span
          key={layer.n}
          className={`absolute inset-0 rounded-[inherit] ${layer.n > 0 ? "cover-in" : ""}`}
          style={{ animationDuration: `${Math.max(seconds, MIN)}s` }}
          // La de arriba ya tapa todo: las demás sobran
          onAnimationEnd={() => i === layers.length - 1 && setLayers([layer])}
        >
          <Cover
            id={layer.track.id}
            has={layer === top ? track.cover : layer.track.cover}
            size={size}
            className={`h-full w-full rounded-[inherit] ${size === "large" && !layer.track.cover ? "border border-neutral-800" : ""}`}
          />
        </span>
      ))}
    </span>
  );
}
