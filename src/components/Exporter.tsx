"use client";
// Pantalla de exportación: elegir canciones, formato y destino, y ver el progreso.

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { estimateBytes, type ExportFormat } from "@/lib/exportFormat";
import type { Destination, ExportEvent } from "@/lib/exporter"; // solo tipos: no arrastra código de servidor
import { filterByQuery } from "@/lib/search";
import { compatibleTransitions, harmonicOrder, wheelOrder } from "@/lib/camelot";
import Cover from "./Cover";
import KeyBadge from "./KeyBadge";
import { useSort } from "./useSort";
import { libraryOrder, sortTracks } from "@/lib/sortTracks";
import { useLocale, useRuby, useT } from "@/i18n/I18nProvider";
import { translateError } from "@/i18n/dictionaries";
import { revealFolder } from "@/app/export/actions";
import { EmptyLibrary } from "./Library";

type ExportTrack = {
  id: string;
  title: string;
  artist: string;
  duration: number | null;
  musicalKey: string | null; // tonalidad (código Camelot), null = sin analizar
  bpm: number | null;
  strength: number | null; // confianza del análisis
  cover: boolean | null;
};

// Orden de exportación:
// - "list": el que tiene ahora la carpeta (o la biblioteca) en su pantalla
// - "harmonic": los menos saltos de tonalidad posibles (junta las de tonalidad igual o parecida)
// - "wheel": recorre la rueda de Camelot hora a hora (la tonalidad va cambiando poco a poco)
type Order = "list" | "harmonic" | "wheel";

type Progress =
  | { state: "idle" }
  | { state: "running"; done: number; total: number; title: string; folder?: string }
  | { state: "done"; total: number; folder: string; failed: string[] }
  | { state: "cancelled"; folder: string } // folder vacío = no se guardó ninguna
  | { state: "error"; message: string };

const FORMATS: ExportFormat[] = ["mp3", "m4a"]; // su pista ("usb · coche", "ipod") la pone cada idioma

function formatDuration(seconds: number | null): string {
  if (seconds == null) return "–";
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

function formatSize(bytes: number): string {
  return bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`;
}

type ExportFolder = { id: number; name: string; trackIds: string[] };

type Props = {
  tracks: ExportTrack[];
  folders: ExportFolder[];
  initialFolderId: number | null; // de ?carpeta=… (enlace "exportar" de una carpeta)
  destinations: Destination[];
};

export default function Exporter({ tracks, folders, initialFolderId, destinations }: Props) {
  const t = useT();
  const r = useRuby();
  const router = useRouter();
  const byId = new Map(tracks.map((t) => [t.id, t]));
  const locale = useLocale();
  const { key: sortKey, direction } = useSort(); // el orden elegido en la biblioteca
  // "Desde": toda la biblioteca (null) o una carpeta, con sus canciones en el orden en que se ven allí
  const listFor = (folderId: number | null): ExportTrack[] => {
    const folder = folders.find((f) => f.id === folderId);
    const sort = { key: sortKey, direction };
    return folder
      ? sortTracks(folder.trackIds.flatMap((id) => byId.get(id) ?? []), sort, locale)
      : libraryOrder(tracks, folders, sort, locale);
  };
  const initialFolder = folders.find((f) => f.id === initialFolderId) ?? null;
  const [sourceId, setSourceId] = useState<number | null>(initialFolder?.id ?? null);
  // Memorizada: así el orden armónico (abajo) no se recalcula al escribir el nombre del mix
  // eslint-disable-next-line react-hooks/exhaustive-deps -- listFor solo depende de estos datos
  const source = useMemo(() => listFor(sourceId), [sourceId, tracks, folders, sortKey, direction, locale]);
  const [name, setName] = useState(initialFolder?.name ?? "mixtape");
  // ¿Lo escribió la persona? Entonces cambiar el origen ya no lo pisa (si vacía el campo, vuelve a ser automático)
  const [nameEdited, setNameEdited] = useState(false);
  const [format, setFormat] = useState<ExportFormat>("mp3");
  // Si hay un USB conectado, se propone como destino
  const [destinationId, setDestinationId] = useState(destinations.find((d) => d.id !== "local")?.id ?? "local");
  const [normalizeVolume, setNormalizeVolume] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(listFor(initialFolder?.id ?? null).map((t) => t.id)),
  );
  const [query, setQuery] = useState("");
  const [order, setOrder] = useState<Order>("list");
  const [progress, setProgress] = useState<Progress>({ state: "idle" });
  const abortRef = useRef<AbortController | null>(null); // para el botón "cancelar"

  const destination = destinations.find((d) => d.id === destinationId) ?? destinations[0];
  // El orden de exportación es el de la lista (el de la carpeta, si se exporta una) o el armónico.
  // useMemo: el orden armónico se recalcula solo si cambian las elegidas o el modo, no en cada tecla del nombre
  const chosen = useMemo(() => {
    const inList = source.filter((t) => selected.has(t.id));
    if (order === "harmonic") return harmonicOrder(inList);
    if (order === "wheel") return wheelOrder(inList);
    return inList;
  }, [source, selected, order]);
  // Ordenada por tono, la lista se ve ya en el orden de exportación; las no elegidas, debajo
  const ordered = order !== "list" ? [...chosen, ...source.filter((t) => !selected.has(t.id))] : source;
  const visible = filterByQuery(ordered, (t) => `${t.title} ${t.artist}`, query);
  const transitions = compatibleTransitions(chosen);
  const unanalyzed = chosen.filter((t) => !t.musicalKey).length;
  const totalSeconds = chosen.reduce((sum, t) => sum + (t.duration ?? 0), 0);
  const estimated = estimateBytes(totalSeconds, format);
  const tooBig = estimated > destination.free;
  const strip = chosen.filter((t) => t.cover).slice(0, 9); // unas portadas, para reconocer de un vistazo qué se lleva
  const running = progress.state === "running";

  // Cambiar el origen marca todas sus canciones y, si es una carpeta, propone su nombre para el mix
  // (solo si no has escrito uno tú)
  function changeSource(folderId: number | null) {
    setSourceId(folderId);
    setSelected(new Set(listFor(folderId).map((t) => t.id)));
    if (!nameEdited) setName(folders.find((f) => f.id === folderId)?.name ?? "mixtape");
  }

  function toggle(id: string, on: boolean) {
    setSelected((current) => {
      const next = new Set(current); // nuevo Set: el estado de React no se modifica en el sitio
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function handleExport() {
    setProgress({ state: "running", done: 0, total: chosen.length, title: chosen[0].title });
    // Cancelar = cortar la petición: el servidor lo nota (request.signal) y para la conversión
    const controller = new AbortController();
    abortRef.current = controller;
    let folder = "";
    let saved = 0;

    try {
      const response = await fetch("/api/export", {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ids: chosen.map((t) => t.id),
          name,
          format,
          destination: destination.id,
          normalize: normalizeVolume,
        }),
      });

      if (!response.ok || !response.body) {
        const data = await response.json().catch(() => ({ error: "serverDown" }));
        setProgress({ state: "error", message: data.error });
        return;
      }

      // Leer la respuesta a trozos: cada línea completa es un evento JSON
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finished = false; // ¿llegó el evento final ("done" o "error")?
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines.filter(Boolean)) {
          const event: ExportEvent = JSON.parse(line);
          if (event.type === "done" || event.type === "error") finished = true;
          if (event.type === "start") folder = event.folder;
          if (event.type === "progress") {
            saved = event.saved;
            setProgress({ state: "running", ...event, folder });
          }
          if (event.type === "done") setProgress({ state: "done", ...event });
          if (event.type === "error") setProgress({ state: "error", message: event.message });
        }
      }
      if (!finished) throw new Error("respuesta cortada");
    } catch {
      if (controller.signal.aborted) {
        setProgress({ state: "cancelled", folder: saved > 0 ? folder : "" });
        router.refresh();
        return;
      }
      // El servidor se paró antes o durante la exportación: sin esto se quedaría en "exportando…" para siempre
      setProgress({ state: "error", message: "serverDown" });
      return; // sin servidor, refrescar la página acabaría en la pantalla de error del navegador
    }
    router.refresh(); // actualiza el espacio libre del destino
  }

  if (tracks.length === 0) {
    return <EmptyLibrary />;
  }

  return (
    <section className="flex flex-col gap-8">
      {/* Nombre del mix y qué se va a llevar */}
      <div>
        <input
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setNameEdited(e.target.value.trim() !== "");
          }}
          placeholder={t.export.mixName}
          className="w-full bg-transparent text-[1.75rem] leading-tight font-medium tracking-tight text-neutral-100 outline-none placeholder:text-neutral-600"
          aria-label={t.export.mixNameLabel}
        />
        <p className="tabular-nums text-neutral-500">
          {r(t.common.songs(chosen.length))} · ~{formatSize(estimated)}
        </p>
      </div>

      {strip.length > 0 && (
        <div className="flex gap-1.5 overflow-hidden" aria-hidden>
          {strip.map((track) => (
            <Cover key={track.id} id={track.id} has size="large" className="h-16 w-16 rounded" />
          ))}
        </div>
      )}

      {/* Lo imprescindible: desde dónde y a dónde */}
      <div className="flex flex-col gap-3 text-neutral-500">
        {folders.length > 0 && (
          <div className="flex items-baseline gap-6">
            <span className="w-20 text-neutral-600">{r(t.export.from)}</span>
            <select
              value={sourceId ?? ""}
              onChange={(e) => changeSource(e.target.value ? Number(e.target.value) : null)}
              className="bg-transparent text-neutral-100 outline-none"
              aria-label={t.export.fromLabel}
            >
              <option value="" className="bg-neutral-900">
                {t.export.wholeLibrary}
              </option>
              {folders.map((f) => (
                <option key={f.id} value={f.id} className="bg-neutral-900">
                  {t.export.folderOption(f.name)}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="flex items-baseline gap-6">
          <span className="w-20 text-neutral-600">{r(t.export.destination)}</span>
          <select
            value={destination.id}
            onChange={(e) => setDestinationId(e.target.value)}
            className="min-w-0 bg-transparent text-neutral-100 outline-none"
            aria-label={t.export.destinationLabel}
          >
            {destinations.map((d) => (
              <option key={d.id} value={d.id} className="bg-neutral-900">
                {d.id === "local" ? t.export.localFolder : d.label} — {t.export.free(formatSize(d.free))}
              </option>
            ))}
          </select>
          {/* Vuelve a pedir la página al servidor: detecta un USB recién conectado */}
          <button onClick={() => router.refresh()} className="text-neutral-600 hover:text-neutral-300">
            {r(t.export.refresh)}
          </button>
        </div>
      </div>

      {/* La acción y, debajo, solo si hace falta: no cabe, progreso, listo o error */}
      <div className="flex flex-col gap-3">
        {running ? (
          <span className="flex items-baseline gap-5 text-[0.9375rem] text-neutral-500">
            {r(t.export.exporting)}
            <button onClick={() => abortRef.current?.abort()} className="hover:text-white">
              {r(t.export.cancel)}
            </button>
          </span>
        ) : (
          <button
            onClick={handleExport}
            disabled={tooBig || chosen.length === 0}
            className="w-fit text-[0.9375rem] text-neutral-100 transition-colors hover:text-white disabled:text-neutral-600"
          >
            {r(t.export.action)}
          </button>
        )}

        {tooBig && (
          <span className="text-xs text-red-400">
            {r(t.export.tooBig(formatSize(estimated), formatSize(destination.free)))}
          </span>
        )}

        {progress.state === "running" && (
          <div className="flex flex-col gap-2 text-neutral-500">
            <span className="truncate tabular-nums">
              {progress.done}/{progress.total} {progress.title && `· ${progress.title}`}
            </span>
            <span className="h-px bg-neutral-800">
              <span
                className="block h-px bg-neutral-300 transition-all"
                style={{ width: `${(progress.done / progress.total) * 100}%` }}
              />
            </span>
          </div>
        )}

        {progress.state === "done" && (
          <div className="flex flex-col gap-2 text-neutral-500">
            <span>
              {r(t.export.done(progress.total))}{" "}
              <span className="text-neutral-300">{progress.folder}</span>
            </span>
            {progress.failed.length > 0 && (
              <span className="text-red-400">
                {r(t.export.failed(progress.failed.length))} {progress.failed.join(" · ")}
              </span>
            )}
            {format === "m4a" && (
              <span className="text-neutral-600">
                {r(t.export.ipodHint)}
              </span>
            )}
            <button onClick={() => revealFolder(progress.folder)} className="w-fit hover:text-neutral-300">
              {r(t.export.reveal)}
            </button>
          </div>
        )}

        {progress.state === "cancelled" && (
          <div className="flex flex-col gap-2 text-neutral-500">
            <span>
              {r(progress.folder ? t.export.cancelledKept : t.export.cancelled)}{" "}
              <span className="text-neutral-300">{progress.folder}</span>
            </span>
            {progress.folder && (
              <button onClick={() => revealFolder(progress.folder)} className="w-fit hover:text-neutral-300">
                {r(t.export.reveal)}
              </button>
            )}
          </div>
        )}

        {progress.state === "error" && <span className="text-red-400">{r(translateError(t, progress.message))}</span>}
      </div>

      {/* Lo que casi nunca se cambia, plegado */}
      <div className="flex flex-col gap-4">
        <details>
          <summary className="text-neutral-500 hover:text-white">
            <span aria-hidden>›</span> {r(t.export.options)}
          </summary>
          <div className="flex flex-col gap-3 pt-5 pb-4 text-neutral-500">
            <div className="flex items-baseline gap-6">
              <span className="w-20 text-neutral-600">{r(t.export.format)}</span>
              {FORMATS.map((f) => (
                <button
                  key={f}
                  onClick={() => setFormat(f)}
                  className={format === f ? "text-neutral-100" : "hover:text-neutral-300"}
                >
                  {f} <span className="text-neutral-600">· {r(t.export.formatHints[f])}</span>
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-baseline gap-6">
                <span className="w-20 text-neutral-600">{r(t.export.order)}</span>
                {(
                  [
                    ["list", sourceId === null ? t.export.orderLibrary : t.export.orderFolder],
                    ["harmonic", t.export.orderHarmonic],
                    ["wheel", t.export.orderWheel],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    onClick={() => setOrder(value)}
                    className={order === value ? "text-neutral-100" : "hover:text-neutral-300"}
                  >
                    {r(label)}
                  </button>
                ))}
              </div>
              {/* Qué hace el orden elegido y cómo quedó: cuántos cambios suenan en armonía y qué falta por analizar.
                  "En armonía" = de una canción a la siguiente la tonalidad es la misma o vecina en la rueda */}
              {order === "list" && (
                <span className="pl-[6.5rem] text-xs text-neutral-600">
                  {r(
                    t.export.sameAsLibrary(
                      sortKey === "added" ? (folders.length > 0 ? t.sort.folder : t.sort.added) : t.sort[sortKey],
                    ),
                  )}{" "}
                  {direction === "asc" ? "↑" : "↓"}
                </span>
              )}
              {order !== "list" && (
                <span className="flex flex-col pl-[6.5rem] text-xs text-neutral-600">
                  <span>{r(order === "harmonic" ? t.export.harmonicHint : t.export.wheelHint)}</span>
                  {transitions.total > 0 && (
                    <span>
                      {r(t.export.inHarmony(transitions.compatible, transitions.total))}
                    </span>
                  )}
                  {unanalyzed > 0 && (
                    <span>
                      {r(t.export.unanalyzed(unanalyzed))}
                      <Link href="/library" className="text-neutral-400 hover:text-white">
                        {r(t.export.analyzeInLibrary)}
                      </Link>
                    </span>
                  )}
                </span>
              )}
            </div>

            <label className="flex w-fit cursor-pointer items-baseline gap-6">
              <span className="w-20 text-neutral-600">{r(t.export.volume)}</span>
              <span className="flex items-center gap-3">
                <input type="checkbox" checked={normalizeVolume} onChange={(e) => setNormalizeVolume(e.target.checked)} />
                <span className={normalizeVolume ? "text-neutral-100" : ""}>{r(t.export.normalize)}</span>
              </span>
            </label>
          </div>
        </details>

        <details>
          <summary className="text-neutral-500 hover:text-white">
            <span aria-hidden>›</span> {r(t.export.chooseSongs)}
          </summary>
          <div className="flex flex-col gap-4 pt-5">
            <div className="flex items-baseline justify-between gap-4 text-neutral-500">
              <label className="flex cursor-pointer items-center gap-3 hover:text-neutral-300">
                <input
                  type="checkbox"
                  checked={source.length > 0 && chosen.length === source.length}
                  onChange={(e) => setSelected(new Set(e.target.checked ? source.map((t) => t.id) : []))}
                />
                {r(t.common.all)}
              </label>
              <input
                type="search"
                data-search
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.export.search}
                className="w-40 bg-transparent text-right outline-none placeholder:text-neutral-600"
                aria-label={t.export.searchLabel}
              />
            </div>

            <ul className="flex flex-col">
              {visible.map((track) => (
                <li key={track.id} className={`${selected.has(track.id) ? "" : "opacity-40"}`}>
                  <label className="flex cursor-pointer items-center gap-3 py-1.5">
                    <input
                      type="checkbox"
                      checked={selected.has(track.id)}
                      onChange={(e) => toggle(track.id, e.target.checked)}
                    />
                    <Cover id={track.id} has={track.cover} className="h-8 w-8 rounded-sm" />
                    <span className="min-w-0 flex-1 truncate text-neutral-100">
                      {track.title} <span className="text-neutral-500">· {track.artist}</span>
                    </span>
                    {track.musicalKey && <KeyBadge code={track.musicalKey} bpm={track.bpm} strength={track.strength} />}
                    <span className="w-10 text-right tabular-nums text-neutral-500">{formatDuration(track.duration)}</span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        </details>
      </div>
    </section>
  );
}
