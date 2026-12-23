"use client";
// Un resultado del buscador. Pulsar la portada o el título lo reproduce (30 s); ↓ lo descarga. Lo demás, en el menú "⋯".
// Con el teclado: ↑ ↓ cambian de fila (lo hace la lista), espacio escucha y Enter descarga.

import { memo, useEffect, useRef, useState } from "react";
import { translateError } from "@/i18n/dictionaries";
import { useRuby, useT } from "@/i18n/I18nProvider";
import type { OwnedTrack } from "@/lib/owned";
import type { QueueJob, Track } from "@/lib/types";
import { cancelDownload, retryDownload } from "./DownloadQueue";
import Menu, { MenuItem } from "./Menu";
import { usePreviewProgress } from "./playbackTime";
import { clock } from "./playerParts";

export type PreviewRow = Track & { selected: boolean; duplicate: boolean };
export type RowActions = {
  change: (id: string, changes: Partial<PreviewRow>) => void;
  listen: (row: PreviewRow) => void;
  download: (tracks: Track[]) => void;
};

type Props = {
  row: PreviewRow;
  job?: QueueJob;
  owned: OwnedTrack | null; // la que ya tienes en la biblioteca, si es esta canción
  choosing: boolean; // se ven las casillas
  dimmed: boolean;
  preview: "loading" | "playing" | "missing" | null;
  sending: boolean;
  actions: RowActions;
};

export default memo(function ResultRow({ row, job, owned, choosing, dimmed, preview, sending, actions }: Props) {
  const t = useT();
  const r = useRuby();
  const [editing, setEditing] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (editing) titleRef.current?.select();
  }, [editing]);

  const active = job !== undefined && ["queued", "downloading", "measuring"].includes(job.status);
  const failed = job?.status === "error";
  const saved = job?.status === "done" || job?.status === "skipped" || owned?.id === row.id;
  const canDownload = !sending && !active && !saved;
  const service = row.source ? "YouTube Music" : "YouTube";
  const listening = preview === "playing" || preview === "loading";
  const listenLabel = listening ? t.library.pause(row.title) : t.library.listen(row.title);

  return (
    <li
      data-row
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return; // dentro de un botón o un campo, la tecla es suya
        if (e.code === "Space") actions.listen(row);
        else if (e.key === "Enter" && canDownload) actions.download([row]);
        else return;
        e.preventDefault();
        e.stopPropagation(); // que el espacio no pause además lo que suena
      }}
      className={`group relative flex items-center gap-3.5 rounded-md py-2 ${dimmed ? "opacity-40" : ""}`}
    >
      {choosing && (
        <input
          type="checkbox"
          checked={row.selected && !active}
          disabled={active}
          onChange={(e) => actions.change(row.id, { selected: e.target.checked })}
          aria-label={t.download.select(row.title)}
        />
      )}
      <button
        onClick={() => actions.listen(row)}
        className="relative grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded bg-neutral-900 text-neutral-600"
        aria-label={listenLabel}
        title={t.download.previewHint}
      >
        {row.cover ? (
          // Viene directa de Google, como el resultado; no-referrer: sin decirle desde qué página se pide
          // eslint-disable-next-line @next/next/no-img-element
          <img src={row.cover} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
        ) : (
          <span aria-hidden>♪</span>
        )}
        <span
          className={`absolute inset-0 grid place-items-center bg-black/60 text-xs text-white transition-opacity duration-150 ${listening ? "" : "opacity-0 group-hover:opacity-100 group-focus:opacity-100"}`}
          aria-hidden
        >
          <span className={preview === "loading" ? "animate-pulse" : ""}>{preview === "playing" ? "❚❚" : "▶"}</span>
        </span>
        {preview === "playing" && <PreviewLine />}
      </button>

      {editing ? (
        <form
          className="flex min-w-0 flex-1 flex-col"
          onSubmit={(e) => {
            e.preventDefault();
            setEditing(false);
          }}
          onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setEditing(false)}
          onKeyDown={(e) => e.key === "Escape" && setEditing(false)}
        >
          <input
            ref={titleRef}
            value={row.title}
            onChange={(e) => actions.change(row.id, { title: e.target.value })}
            className="bg-transparent text-[0.9375rem] text-neutral-100 outline-none"
            aria-label={t.common.title}
          />
          <input
            value={row.artist}
            onChange={(e) => actions.change(row.id, { artist: e.target.value })}
            className="bg-transparent text-[0.8125rem] text-neutral-500 outline-none"
            aria-label={t.common.artist}
          />
          <button type="submit" hidden />
        </form>
      ) : (
        // El título repite el botón de la portada: fuera del tabulador y de los lectores de pantalla lo que sobra
        <button
          onClick={() => actions.listen(row)}
          tabIndex={-1}
          className="min-w-0 flex-1 text-left"
          title={row.originalTitle}
        >
          <span className="block truncate text-[0.9375rem] text-neutral-100">{row.title}</span>
          <span className="block truncate text-[0.8125rem] text-neutral-500">{row.artist}</span>
        </button>
      )}

      {/* Una sola nota por fila, la más importante */}
      {preview === "missing" ? (
        <span className="animate-fade shrink-0 text-xs text-neutral-500">{r(t.download.previewMissing)}</span>
      ) : failed ? (
        <span className="shrink-0 text-xs text-red-400" title={translateError(t, job.error ?? "").replace("%tools%", t.common.tools)}>
          {r(t.status.error)}
        </span>
      ) : active ? (
        <span className="shrink-0 text-xs tabular-nums text-neutral-400">
          {r(job.status === "downloading" ? `${Math.round(job.progress)}%` : t.status[job.status])}
        </span>
      ) : owned && !job ? (
        <span className="shrink-0 text-xs text-neutral-500 max-sm:sr-only" title={t.download.ownedAs(owned.title, owned.artist)}>
          {r(t.download.owned)}
        </span>
      ) : (
        row.duplicate && <span className="shrink-0 text-xs text-neutral-500">{r(t.common.duplicate)}</span>
      )}

      <Menu
        trigger="⋯"
        label={t.library.more(row.title)}
        className="px-1.5 py-1 text-neutral-500 opacity-0 group-hover:opacity-100 group-focus:opacity-100 hover:text-white focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
        openClassName="text-white opacity-100!"
      >
        {(close) => (
          <>
            {!active && !saved && (
              <MenuItem
                onClick={() => {
                  setEditing(true);
                  close();
                }}
              >
                {r(t.library.editName)}
              </MenuItem>
            )}
            <MenuItem
              onClick={() => {
                // noopener: esa pestaña no puede controlar la app; noreferrer: YouTube no sabe desde dónde llegaste
                const host = row.source ? "music.youtube.com" : "www.youtube.com";
                window.open(`https://${host}/watch?v=${encodeURIComponent(row.id)}`, "_blank", "noopener,noreferrer");
                close();
              }}
            >
              {r(t.download.openOn(service))} ↗
            </MenuItem>
          </>
        )}
      </Menu>
      <span className="w-10 text-right text-[0.8125rem] tabular-nums text-neutral-500">
        {row.duration === null ? "–" : clock(row.duration)}
      </span>

      {/* El mismo sitio cuenta toda la historia: ↓ → × (cancelar) → ✓, o ↻ si falló */}
      {saved ? (
        <span className="animate-fade w-6 text-center text-neutral-400" role="img" aria-label={t.download.owned}>
          ✓
        </span>
      ) : (
        <button
          onClick={() => (active ? cancelDownload(row.id) : failed ? retryDownload(row.id) : actions.download([row]))}
          disabled={sending && !active}
          className="w-6 py-1 text-center text-base leading-none text-neutral-400 transition-colors hover:text-white disabled:text-neutral-700"
          {...labelled(active ? t.download.cancel(row.title) : failed ? t.download.retry : t.download.downloadOne(row.title))}
        >
          {active ? "×" : failed ? "↻" : "↓"}
        </button>
      )}

      {(job?.status === "downloading" || job?.status === "measuring") && (
        <span
          className="absolute bottom-0 left-0 h-px bg-neutral-300 transition-all duration-300"
          style={{ width: `${job.progress}%` }}
        />
      )}
    </li>
  );
});

// Por dónde va el avance. Sigue al audio de verdad: si la fila se vuelve a pintar (al cambiar de página de resultados y
// volver), la línea sigue en su sitio. El audio avisa cada 0,25 s; la transición rellena el hueco entre avisos.
function PreviewLine() {
  const progress = usePreviewProgress();
  return (
    <span
      className="preview-line absolute inset-x-0 bottom-0 h-0.5 origin-left bg-white transition-transform duration-250 ease-linear"
      style={{ transform: `scaleX(${progress})` }}
      aria-hidden
    />
  );
}

const labelled = (text: string) => ({ "aria-label": text, title: text });
