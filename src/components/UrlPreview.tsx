"use client";
// "use client" convierte este archivo en un Client Component: se envía al navegador
// y puede usar estado (useState) y eventos (onSubmit, onChange). No puede usar Node.

import { useMemo, useState } from "react";
import { ErrorDetail } from "./DownloadQueue";
import { useQueueJobs } from "./useQueueJobs";
import { useRuby, useT } from "@/i18n/I18nProvider";
import { translateError } from "@/i18n/dictionaries";
import { createOwnedLookup, type OwnedTrack } from "@/lib/owned";
import type { ApiError, Track, UrlInfo } from "@/lib/types";

// Una fila de la vista previa: la canción más lo que el usuario puede cambiar.
type PreviewRow = Track & { selected: boolean; duplicate: boolean };

// Marca como duplicadas las canciones con el mismo título y artista que una anterior
// (p. ej. "Lyric Video" y "Video Oficial" de la misma canción) y las deja desmarcadas.
// En una búsqueda no se marca ninguna: normalmente solo quieres uno de los resultados.
function toRows(tracks: Track[], selectAll: boolean): PreviewRow[] {
  const seen = new Set<string>();
  return tracks.map((track) => {
    const key = `${track.title}|${track.artist}`.toLowerCase();
    const duplicate = seen.has(key);
    seen.add(key);
    return { ...track, selected: selectAll && !duplicate, duplicate };
  });
}

const PLAYLIST_PAGE_SIZE = 25;
const SEARCH_PAGE_SIZE = 10; // YouTube Music trae hasta 20 de golpe: se ven de 10 en 10

// Parte una lista en páginas: { 1: [primeras 25], 2: [siguientes 25], … }
function toPages(rows: PreviewRow[], size: number): Record<number, PreviewRow[]> {
  const pages: Record<number, PreviewRow[]> = {};
  for (let i = 0; i < rows.length; i += size) pages[i / size + 1] = rows.slice(i, i + size);
  return pages;
}

type Status =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "error"; message: string }
  | {
      state: "ready";
      kind: UrlInfo["kind"];
      title: string;
      playlistId?: string;
      source?: UrlInfo["source"]; // búsquedas: YouTube Music o vídeos de YouTube
      fallback?: UrlInfo["fallback"];
    };

// 177 → "2:57"
function formatDuration(seconds: number | null): string {
  if (seconds == null) return "–";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(Math.floor(seconds % 60)).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

export default function UrlPreview({ library }: { library: OwnedTrack[] }) {
  const t = useT();
  const r = useRuby();
  const findOwned = useMemo(() => createOwnedLookup(library), [library]);
  const [url, setUrl] = useState("");
  const [status, setStatus] = useState<Status>({ state: "idle" });
  // Las páginas ya cargadas se guardan por número: al volver a una no se pide de nuevo
  // y conserva lo que marcaste o editaste. Una canción suelta es siempre la página 1.
  const [pages, setPages] = useState<Record<number, PreviewRow[]>>({});
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingPage, setLoadingPage] = useState(false);
  const [sending, setSending] = useState(false);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [closing, setClosing] = useState(false); // × pulsado: los resultados están desapareciendo
  // Estado de cada canción en la cola de descargas, por id: así cada resultado muestra si se está bajando
  const queue = useQueueJobs();
  const jobs = new Map(queue.map((job) => [job.id, job]));
  // Solo se bloquean las que ya están en la cola; las demás se pueden añadir mientras se descargan otras
  const inQueue = new Set(
    queue.filter((job) => ["queued", "downloading", "measuring"].includes(job.status)).map((job) => job.id),
  );

  const isSearch = status.state === "ready" && status.kind === "search";
  const isPlaylist = status.state === "ready" && status.kind === "playlist";
  const source = status.state === "ready" ? status.source : undefined;
  const pageCount = Object.keys(pages).length;
  // YouTube Music llega en una sola página; los vídeos y las playlists largas se paginan
  const showPagination = (isSearch && source === "youtube") || pageCount > 1;
  // Si todas las páginas ya están cargadas se sabe cuántas hay ("página 1 de 2"); con vídeos, no
  const knownTotal = isPlaylist || source === "youtube-music";

  const rows = pages[page] ?? [];
  const allRows = Object.values(pages).flat();
  // Lo seleccionado en todas las páginas (sin repetir si un video sale en dos)
  const selected = [...new Map(allRows.filter((r) => r.selected && !inQueue.has(r.id)).map((r) => [r.id, r])).values()];
  // "todas" mira la página actual en una búsqueda y la lista entera en una playlist
  const scope = (isSearch ? rows : allRows).filter((r) => !inQueue.has(r.id));
  const allSelected = scope.length > 0 && scope.every((r) => r.selected);
  const totalDuration = selected.reduce((sum, r) => sum + (r.duration ?? 0), 0);

  // × : primero se anima la salida y, al terminar (onAnimationEnd), se vacía todo.
  // Con "reducir movimiento" no hay animación (y onAnimationEnd nunca llegaría): se vacía al momento.
  function dismiss() {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) clear();
    else setClosing(true);
  }

  // Vuelve al estado inicial: sin resultados y con el campo vacío.
  function clear() {
    setClosing(false);
    setPages({});
    setPage(1);
    setHasMore(false);
    setUrl("");
    setQueueError(null);
    setStatus({ state: "idle" });
  }

  // Pide una página al Route Handler (src/app/api/info/route.ts)
  // videos = true: buscar directamente en los vídeos de YouTube, sin pasar por YouTube Music
  async function fetchPage(query: string, pageNumber: number, videos = false): Promise<UrlInfo | ApiError> {
    const from = videos ? "&fuente=youtube" : "";
    try {
      const response = await fetch(`/api/info?q=${encodeURIComponent(query)}&page=${pageNumber}${from}`);
      return await response.json();
    } catch {
      // fetch solo falla si no hay respuesta: el servidor de mixtape está parado (o contestó algo que no es JSON)
      return { error: "serverDown" };
    }
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); // evita que el formulario recargue la página
    load(url);
  }

  // Carga la página 1 de un enlace o una búsqueda (en YouTube Music, o en vídeos si videos = true)
  async function load(query: string, videos = false) {
    setClosing(false);
    setStatus({ state: "loading" });
    setPages({});
    setPage(1);
    setQueueError(null);

    const data = await fetchPage(query, 1, videos);
    if ("error" in data) {
      setStatus({ state: "error", message: data.error });
      return;
    }
    // Una playlist llega entera: se divide aquí en páginas (los duplicados se buscan en toda la lista).
    // Una búsqueda llega página a página desde el servidor.
    const loaded = toRows(data.tracks, data.kind !== "search");
    // Las de YouTube Music también llegan todas juntas y se reparten aquí; los vídeos llegan página a página
    setPages(
      data.kind === "playlist"
        ? toPages(loaded, PLAYLIST_PAGE_SIZE)
        : data.source === "youtube-music"
          ? toPages(loaded, SEARCH_PAGE_SIZE)
          : { 1: loaded },
    );
    setHasMore(data.hasMore ?? false);
    setStatus({
      state: "ready",
      kind: data.kind,
      title: data.title,
      playlistId: data.playlistId,
      source: data.source,
      fallback: data.fallback,
    });
  }

  async function goToPage(target: number) {
    if (status.state !== "ready") return;
    if (pages[target]) {
      setPage(target); // ya cargada
      return;
    }
    setLoadingPage(true);
    const data = await fetchPage(status.title, target, source === "youtube");
    setLoadingPage(false);
    if ("error" in data) {
      if (data.error !== "serverDown") setHasMore(false); // p. ej. "No hay más resultados."
      setQueueError(data.error);
      return;
    }
    setPages((current) => ({ ...current, [target]: toRows(data.tracks, false) }));
    setHasMore(data.hasMore ?? false);
    setPage(target);
  }

  // Cambia un campo de una fila de la página actual sin modificar el estado en el sitio.
  function updateRow(id: string, changes: Partial<PreviewRow>) {
    setPages((current) => ({
      ...current,
      [page]: (current[page] ?? []).map((r) => (r.id === id ? { ...r, ...changes } : r)),
    }));
  }

  // En una búsqueda, "todas" marca la página actual; en una playlist, la playlist entera.
  function selectAll(on: boolean) {
    setPages((current) => {
      const next = { ...current };
      for (const n of isSearch ? [page] : Object.keys(current).map(Number)) {
        next[n] = (current[n] ?? []).map((r) => (inQueue.has(r.id) ? r : { ...r, selected: on }));
      }
      return next;
    });
  }

  // Manda canciones: las elegidas, o una sola con el botón ↓ de su fila (con los títulos ya editados) a la cola del servidor.
  // El progreso no se sigue aquí: lo muestra <DownloadQueue />, que escucha al servidor por su cuenta.
  async function download(tracks: Track[]) {
    setSending(true);
    setQueueError(null);
    // Sin respuesta (servidor parado): null. Las elegidas siguen marcadas para volver a intentarlo
    const response = await fetch("/api/queue", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // De una playlist: el servidor las guarda también en una carpeta con su nombre
      body: JSON.stringify({
        tracks,
        playlist:
          status.state === "ready" && status.playlistId ? { id: status.playlistId, name: status.title } : undefined,
      }),
    }).catch(() => null);
    setSending(false);

    if (!response?.ok) {
      const data: ApiError = (await response?.json().catch(() => null)) ?? { error: "serverDown" };
      setQueueError(data.error);
      return;
    }
    const sent = new Set(tracks.map((track) => track.id));
    // Los resultados se quedan: solo se desmarcan las enviadas, y cada canción enviada muestra su progreso en su fila
    setPages((current) =>
      Object.fromEntries(
        Object.entries(current).map(([n, list]) => [n, list.map((r) => (sent.has(r.id) ? { ...r, selected: false } : r))]),
      ),
    );
  }

  return (
    <section className="flex flex-col gap-10">
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-4 border-b border-neutral-800 focus-within:border-neutral-500"
      >
        <input
          data-own-focus
          data-search
          type="text"
          required
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder={t.download.placeholder}
          className="flex-1 bg-transparent py-3 outline-none placeholder:text-neutral-600"
          aria-label={t.download.inputLabel}
        />
        <button
          type="submit"
          disabled={status.state === "loading"}
          className="text-neutral-400 hover:text-white disabled:text-neutral-600"
        >
          {r(status.state === "loading" ? t.download.searching : t.download.view)}
        </button>
      </form>

      {status.state === "error" && (
        <p className="flex justify-between gap-4 text-red-400">
          <ErrorDetail message={status.message} />
          <button onClick={clear} className="text-neutral-600 hover:text-neutral-300">
            {r(t.download.remove)}
          </button>
        </p>
      )}

      {status.state === "ready" && (
        <div
          className={`flex flex-col gap-4 ${closing ? "animate-results-out pointer-events-none" : ""}`}
          onAnimationEnd={(e) => {
            if (closing && e.target === e.currentTarget) clear();
          }}
        >
          <div className="flex items-baseline justify-between gap-4 text-neutral-500">
            <span className="truncate">
              {status.kind === "playlist" ? status.title : isSearch ? t.download.query(status.title) : r(t.download.song)}
            </span>
            {/* Minimalista: solo lo que se puede hacer ahora. Sin nada elegido, solo × */}
            <span className="flex shrink-0 items-baseline gap-5 tabular-nums">
              {sending ? (
                <span>{r(t.download.sending)}</span>
              ) : selected.length > 0 ? (
                <button onClick={() => download(selected)} className="text-neutral-100 transition-colors hover:text-white">
                  {r(t.download.downloadButton(selected.length, formatDuration(totalDuration)))}
                </button>
              ) : (
                inQueue.size > 0 && <span>{r(t.download.downloadingLeft(inQueue.size))}</span>
              )}
              <button
                onClick={dismiss}
                className="-my-1 px-1 text-base leading-none text-neutral-600 transition-colors hover:text-neutral-200"
                aria-label={t.download.dismiss}
                title={t.download.dismiss}
              >
                ×
              </button>
            </span>
          </div>

          {queueError && <p className="-mt-2 text-xs text-red-400">{r(translateError(t, queueError))}</p>}
          {isPlaylist && <p className="-mt-2 text-xs text-neutral-600">{r(t.download.savedInFolder(status.title))}</p>}

          {/* De dónde salen los resultados de una búsqueda */}
          {isSearch && source === "youtube" && (
            <p className="-mt-2 text-xs text-neutral-600">
              {status.fallback === "not-found"
                ? r(t.download.notOnMusic)
                : status.fallback === "unavailable"
                  ? r(t.download.musicDown)
                  : ""}
              {r(t.download.youtubeVideos)}
            </p>
          )}

          {rows.length > 1 && (
            <label
              className={`flex w-fit items-center gap-3 text-neutral-500 ${scope.length === 0 ? "" : "cursor-pointer hover:text-neutral-300"}`}
            >
              <input
                type="checkbox"
                checked={allSelected}
                disabled={scope.length === 0}
                onChange={(e) => selectAll(e.target.checked)}
              />
              {r(isSearch ? t.download.allOnPage : t.common.all)}
            </label>
          )}

          <ul className={`flex flex-col ${loadingPage ? "opacity-40" : ""}`}>
            {rows.map((row) => {
              const job = jobs.get(row.id);
              const owned = findOwned(row);
              const busy = inQueue.has(row.id);
              return (
                <li
                  key={row.id}
                  // En una playlist empiezan todas elegidas: se atenúan las que quitas. En una búsqueda es al revés, y todas se leen bien
                  className={`relative flex items-center gap-3.5 border-t border-neutral-900 py-2 ${isPlaylist && !row.selected && !job ? "opacity-40" : ""}`}
                >
                  <input
                    type="checkbox"
                    checked={row.selected && !busy}
                    disabled={busy}
                    onChange={(e) => updateRow(row.id, { selected: e.target.checked })}
                    aria-label={t.download.select(row.title)}
                  />
                  <span className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded bg-neutral-900 text-neutral-600">
                    {row.cover ? (
                      // Viene directa de Google, como el resultado; no-referrer: sin decirle desde qué página se pide
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={row.cover} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                    ) : (
                      <span aria-hidden>♪</span>
                    )}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <input
                      value={row.title}
                      onChange={(e) => updateRow(row.id, { title: e.target.value })}
                      title={`YouTube: ${row.originalTitle}`} // título original al pasar el ratón
                      className="truncate bg-transparent text-[0.9375rem] text-neutral-100 outline-none"
                      aria-label={t.common.title}
                    />
                    <input
                      value={row.artist}
                      onChange={(e) => updateRow(row.id, { artist: e.target.value })}
                      className="truncate bg-transparent text-[0.8125rem] text-neutral-500 outline-none"
                      aria-label={t.common.artist}
                    />
                  </div>
                  {/* Estado en la cola: en cola · 45 % · analizando · lista · ya estaba · error */}
                  {job ? (
                    <span
                      className={`text-xs tabular-nums ${job.status === "error" ? "text-red-400" : job.status === "done" || job.status === "skipped" ? "text-neutral-300" : "text-neutral-400"}`}
                      title={job.error && translateError(t, job.error).replace("%tools%", t.common.tools)}
                    >
                      {r(job.status === "downloading" ? `${Math.round(job.progress)}%` : t.status[job.status])}
                    </span>
                  ) : owned ? (
                    <span className="shrink-0 text-xs text-neutral-500" title={t.download.ownedAs(owned.title, owned.artist)}>
                      {/* En ventana estrecha, solo ✓ (el texto queda para lectores de pantalla): si no, no cabe el título */}
                      <span className="sm:hidden" aria-hidden>
                        ✓
                      </span>
                      <span className="sr-only sm:not-sr-only">{r(t.download.owned)}</span>
                    </span>
                  ) : (
                    row.duplicate && <span className="text-xs text-neutral-500">{r(t.common.duplicate)}</span>
                  )}
                  {/* Al buscar por nombre: abrir el vídeo en YouTube para escucharlo antes de decidir.
                    target="_blank" abre otra pestaña; rel="noopener noreferrer" impide que esa pestaña
                    controle la app y que YouTube sepa desde dónde llegaste. */}
                  {isSearch && (
                    <a
                      href={
                        row.source
                          ? `https://music.youtube.com/watch?v=${encodeURIComponent(row.id)}`
                          : `https://www.youtube.com/watch?v=${encodeURIComponent(row.id)}`
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-1 text-neutral-600 transition-colors hover:text-neutral-200"
                      title={t.download.openIn(row.source ? "YouTube Music" : "YouTube", row.originalTitle)}
                      aria-label={t.download.openIn(row.source ? "YouTube Music" : "YouTube", row.title)}
                    >
                      ↗
                    </a>
                  )}
                  <span className="w-10 text-right text-[0.8125rem] tabular-nums text-neutral-500">{formatDuration(row.duration)}</span>
                  {/* Descargar solo esta, sin marcar nada. Si ya la tienes (el mismo vídeo) queda el hueco, para que todo siga alineado */}
                  <button
                    onClick={() => download([row])}
                    disabled={sending || busy}
                    className={`-mr-2 px-2 py-1 text-base leading-none text-neutral-400 transition-colors hover:text-white disabled:text-neutral-700 ${owned?.id === row.id ? "invisible" : ""}`}
                    aria-label={t.download.downloadOne(row.title)}
                    title={t.download.downloadOne(row.title)}
                  >
                    ↓
                  </button>
                  {/* Línea de progreso de 1 px sobre el separador, como en la lista de descargas */}
                  {(job?.status === "downloading" || job?.status === "measuring") && (
                    <span
                      className="absolute top-[-1px] left-0 h-px bg-neutral-300 transition-all"
                      style={{ width: `${job.progress}%` }}
                    />
                  )}
                </li>
              );
            })}
          </ul>

          {(showPagination || (isSearch && source === "youtube-music")) && (
            <div className="flex items-center justify-between gap-4 border-t border-neutral-900 pt-4">
              {/* Paginación (solo búsquedas) */}
              {showPagination ? (
                <span className="flex gap-4 tabular-nums text-neutral-500">
                  <button
                    onClick={() => goToPage(page - 1)}
                    disabled={page === 1 || loadingPage}
                    className="hover:text-neutral-300 disabled:text-neutral-800"
                  >
                    ←
                  </button>
                  <span>{r(loadingPage ? "…" : knownTotal ? t.download.pageOf(page, pageCount) : t.download.page(page))}</span>
                  <button
                    onClick={() => goToPage(page + 1)}
                    disabled={(!hasMore && !pages[page + 1]) || loadingPage}
                    className="hover:text-neutral-300 disabled:text-neutral-800"
                  >
                    →
                  </button>
                </span>
              ) : (
                <span />
              )}
              {isSearch && source === "youtube-music" && (
                // ¿Buscas un directo, un remix o algo que no está en YouTube Music?
                <button
                  onClick={() => status.state === "ready" && load(status.title, true)}
                  className="text-neutral-600 transition-colors hover:text-neutral-300"
                >
                  {r(t.download.searchVideos)}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
