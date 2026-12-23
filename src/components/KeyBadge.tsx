"use client";
// Código de la rueda de Camelot ("8A") con su detalle al pasar el ratón: "la menor · 124 bpm · 86 % seguro",
// en el idioma de la interfaz.
//
// Antes el detalle iba en el atributo title, pero el navegador tarda ~1 s en enseñarlo y a veces no sale.
// Esta etiqueta es CSS puro: "group/key" nombra el grupo y "group-hover/key:" muestra la etiqueta
// solo al pasar por el código (no por toda la fila).
import { keyName } from "@/lib/camelot";
import { useLocale, useT } from "@/i18n/I18nProvider";

type Props = { code: string; bpm: number | null; strength: number | null };

export default function KeyBadge({ code, bpm, strength }: Props) {
  const t = useT();
  const locale = useLocale();
  const unsure = strength !== null && strength < 0.5;
  const detail = [
    keyName(code, locale),
    bpm ? `${Math.round(bpm)} bpm` : null,
    strength !== null ? t.keys.sure(Math.round(strength * 100)) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <span className="group/key relative cursor-default tabular-nums">
      {/* Con poca confianza, más tenue */}
      <span className={unsure ? "text-neutral-600" : "text-neutral-500"}>{code}</span>
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full right-0 z-10 mb-1.5 whitespace-nowrap border border-neutral-800 bg-[#0a0a0a] px-2 py-1 text-xs text-neutral-300 opacity-0 transition-opacity group-hover/key:opacity-100"
      >
        {detail}
      </span>
    </span>
  );
}
