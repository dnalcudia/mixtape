"use client";
// Biblioteca: carpetas, canciones sueltas, búsqueda instantánea, edición en línea, borrado y reproducción.
// Recibe las canciones ya leídas por el servidor; la búsqueda filtra aquí, en el navegador.

import { useOptimistic, useRef, useState, useSyncExternalStore, useTransition, ViewTransition } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  addToPlaylist,
  deletePlaylist,
  deleteTrack,
  newPlaylist,
  removeFromPlaylist,
  renamePlaylist,
  reorderPlaylist,
  updateTrack,
} from "@/app/library/actions";
import { usePlayer } from "./PlayerProvider";
import NewFolderRow from "./NewFolderRow";
import SelectionBar from "./SelectionBar";
import SortControl from "./SortControl";
import KeyAnalyzer from "./KeyAnalyzer";
import KeyBadge from "./KeyBadge";
import { saveSort, useSort } from "./useSort";
import { useDragSort } from "./useDragSort";
import { useLocale, useRuby, useT } from "@/i18n/I18nProvider";
import type { Dictionary } from "@/i18n/dictionaries";
import { matchesQuery, normalize } from "@/lib/search";
import { DEFAULT_SORT, sortTracks } from "@/lib/sortTracks";
import { moveItem } from "@/lib/reorder";

export type LibraryTrack = {
  id: string;
  title: string;
  artist: string;
  originalTitle: string;
  duration: number | null;
  size: number; // bytes
  loudness: number; // LUFS medidos
  codec: string; // "opus" o "aac"
  musicalKey: string | null; // código Camelot ("8A"); null = sin analizar
  keyStrength: number | null; // confianza del análisis, 0–1
  bpm: number | null;
};


function formatDuration(seconds: number | null): string {
  if (seconds == null) return "–";
  const m = Math.floor(seconds / 60);
  return `${m}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

// 28020 → "7 h 47 min" / "7時間47分": las unidades las pone cada idioma
function formatTotal(seconds: number, t: Dictionary): string {
  return t.common.totalTime(Math.floor(seconds / 3600), Math.round((seconds % 3600) / 60));
}

// 3094518 → "3 MB" (o "3.1 MB" con decimals = 1)
function formatSize(bytes: number, decimals = 0): string {
  return bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${(bytes / 1e6).toFixed(decimals)} MB`;
}

// ¿"canciones sueltas" plegada? Se guarda en localStorage para que se recuerde entre visitas.
// useSyncExternalStore lee un dato de fuera de React (aquí, localStorage) sin desajustes entre
// lo que pinta el servidor (que no tiene localStorage: siempre desplegada) y el navegador.
const LOOSE_KEY = "mixtape:loose-collapsed";
const looseListeners = new Set<() => void>();
function subscribeLoose(listener: () => void) {
  looseListeners.add(listener);
  return () => looseListeners.delete(listener);
}
function setLooseCollapsed(collapsed: boolean) {
  localStorage.setItem(LOOSE_KEY, collapsed ? "1" : "0");
  looseListeners.forEach((listener) => listener());
}

// Datos técnicos de cada fila (LUFS, MB): ocultos hasta pasar el ratón o llevar el foco a la fila.
// hidden (y no opacity-0) para que ocultos no ocupen sitio: ese hueco es del título. En ventana estrecha no salen.
const TECH_DETAIL = "hidden sm:group-hover:block sm:group-focus-within:block";

export type LibraryFolder = {
  id: number;
  name: string;
  trackIds: string[]; // en orden
};

type Props = {
  tracks: LibraryTrack[];
  folders: LibraryFolder[];
  folderId: number | null; // carpeta abierta (de ?carpeta=…), o null en la raíz
};

export default function Library({ tracks: serverTracks, folders, folderId }: Props) {
  const t = useT();
  const r = useRuby();
  const locale = useLocale();
  // Lo que se va analizando se ve al momento, sin esperar a que el servidor vuelva a pintar la página
  const [analyzed, setAnalyzed] = useState<Map<string, Pick<LibraryTrack, "musicalKey" | "keyStrength" | "bpm">>>(
    new Map(),
  );
  const tracks = serverTracks.map((t) => {
    const a = analyzed.get(t.id);
    return a ? { ...t, ...a } : t;
  });
  const [query, setQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const player = usePlayer();
  const looseRef = useRef<HTMLDivElement>(null);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderId, setNewFolderId] = useState<number | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const looseCollapsed = useSyncExternalStore(
    subscribeLoose,
    () => localStorage.getItem(LOOSE_KEY) === "1", // en el navegador
    () => false, // en el servidor
  );

  const sort = useSort();

  const byId = new Map(tracks.map((t) => [t.id, t]));
  const folder = folderId === null ? null : (folders.find((f) => f.id === folderId) ?? null);
  // Orden manual: la lista cambia en cuanto sueltas la fila (useOptimistic) mientras el servidor lo guarda.
  // Tiene su propia transición para no atenuar la página entera, como hacen los demás cambios.
  const [folderIds, setFolderIds] = useOptimistic(folder?.trackIds ?? []);
  const [, startReorder] = useTransition();
  const [moved, setMoved] = useState(""); // aviso para lectores de pantalla
  const [confirmingOrder, setConfirmingOrder] = useState(false);
  // Canciones que no están en ninguna carpeta
  const inSomeFolder = new Set(folders.flatMap((f) => f.trackIds));
  const loose = tracks.filter((t) => !inSomeFolder.has(t.id));

  // Qué lista se ve: la de la carpeta abierta (en su orden), o en la raíz las sueltas.
  // Al buscar en la raíz se busca en TODA la biblioteca.
  const q = query.trim();
  const matches = (t: LibraryTrack) => matchesQuery(`${t.title} ${t.artist}`, q);
  const base = folder ? folderIds.flatMap((id) => byId.get(id) ?? []) : q ? tracks : loose;
  // Lo que se ve, ya ordenado: "reproducir", "aleatorio" y "todas" usan este mismo orden
  const visible = sortTracks(q ? base.filter(matches) : base, sort, locale);
  const showFolders = !folder && !q;
  // Se puede arrastrar cuando lo que se ve es el orden de la carpeta, entero
  const manual = folder !== null && !q && sort.key === "added" && sort.direction === "asc" && visible.length > 1;
  // Ordenada de otra forma: se ofrece guardar lo que se ve como orden de la carpeta
  const canSaveOrder =
    folder !== null && !q && !manual && visible.length > 1 && visible.some((track, i) => track.id !== folderIds[i]);

  function saveOrder(ids: string[]) {
    if (!folder) return;
    startReorder(async () => {
      setFolderIds(ids);
      await reorderPlaylist(folder.id, ids);
    });
  }
  const { listRef, onPointerDown, onKeyDown } = useDragSort((from, to) => {
    saveOrder(moveItem(visible.map((track) => track.id), from, to));
    setMoved(t.library.moved(visible[from].title, to + 1, visible.length));
  });

  // Canciones con el mismo título y artista que otra (para poder limpiar duplicados)
  const counts = new Map<string, number>();
  for (const t of tracks) {
    const key = normalize(`${t.title}|${t.artist}`);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const isDuplicate = (t: LibraryTrack) => (counts.get(normalize(`${t.title}|${t.artist}`)) ?? 0) > 1;

  const totalDuration = visible.reduce((sum, t) => sum + (t.duration ?? 0), 0);
  const totalSize = visible.reduce((sum, t) => sum + t.size, 0);
  const selected = visible.filter((t) => selectedIds.has(t.id)).map((t) => t.id);
  const allSelected = visible.length > 0 && selected.length === visible.length;
  // Solo la lista de sueltas (en la raíz, sin buscar) se puede plegar
  const collapsed = showFolders && looseCollapsed;

  // Plegar / desplegar "canciones sueltas" con animación.
  // La lista puede medir miles de píxeles, pero solo se ve lo que cabe en pantalla: si se animara el alto
  // entero, la parte visible desaparecería en un instante. Por eso se anima solo desde (o hasta) el alto visible.
  // element.animate() es la Web Animations API: animaciones de CSS lanzadas desde JavaScript.
  function toggleLoose() {
    const el = looseRef.current;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!el || reduceMotion) {
      setLooseCollapsed(!looseCollapsed);
      return;
    }
    el.getAnimations().forEach((a) => a.cancel()); // por si se pulsa a mitad de una animación
    const visibleHeight = () =>
      Math.max(0, Math.min(el.scrollHeight, window.innerHeight - el.getBoundingClientRect().top));
    const timing = { duration: 380, easing: "cubic-bezier(0.32, 0.72, 0, 1)" }; // rápida al principio, suave al final

    if (!looseCollapsed) {
      const from = visibleHeight();
      const animation = el.animate(
        [
          { height: `${from}px`, opacity: 1, overflow: "clip" },
          { height: "0px", opacity: 0, overflow: "clip" },
        ],
        { ...timing, fill: "forwards" }, // se queda en el estado final hasta que React pinta "plegada"
      );
      animation.onfinish = () => {
        setLooseCollapsed(true);
        animation.cancel();
      };
    } else {
      // flushSync: React pinta ya la lista desplegada, para poder medir cuánto ocupará
      flushSync(() => setLooseCollapsed(false));
      const to = visibleHeight();
      el.animate(
        [
          { height: "0px", opacity: 0, overflow: "clip", transform: "translateY(-6px)" },
          { height: `${to}px`, opacity: 1, overflow: "clip", transform: "translateY(0)" },
        ],
        timing,
      );
    }
  }

  // "todas": marca o desmarca todo lo visible (lo elegido fuera de la vista no se toca)
  function selectAll(on: boolean) {
    setSelectedIds((current) => {
      const next = new Set(current);
      for (const t of visible) {
        if (on) next.add(t.id);
        else next.delete(t.id);
      }
      return next;
    });
  }

  // ▶ de una fila: si ya suena, pausa / sigue; si no, cola nueva con la lista visible desde esa canción.
  function play(track: LibraryTrack) {
    if (track.id === player.currentId) player.toggle();
    else player.startQueue(visible, track, player.shuffleOn);
  }

  function toggleSelected(id: string, on: boolean) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function clearSelection() {
    setSelectedIds(new Set());
  }

  function addSelectedTo(folderId: number) {
    const ids = selected;
    startTransition(async () => {
      await addToPlaylist(folderId, ids);
      clearSelection();
    });
  }

  function createWithSelected(name: string) {
    const ids = selected;
    startTransition(async () => {
      await newPlaylist(name, ids);
      clearSelection();
    });
  }

  function removeSelectedFromFolder() {
    if (!folder) return;
    const ids = selected;
    startTransition(async () => {
      await removeFromPlaylist(folder.id, ids);
      setSelectedIds(new Set());
    });
  }

  // Carpeta nueva (desde <NewFolderRow />). Se recuerda su id para que su fila aparezca con animación.
  function createFolder(name: string) {
    startTransition(async () => {
      const id = await newPlaylist(name);
      if (id) setNewFolderId(id);
    });
  }

  // Borrar carpeta en dos pasos dentro de la página: "borrar carpeta" → "¿seguro? sí / no"
  function removeFolder() {
    if (!folder) return;
    startTransition(async () => {
      await deletePlaylist(folder.id);
      router.push("/library", { transitionTypes: ["nav-back"] });
    });
  }

  if (tracks.length === 0 && folders.length === 0) return <EmptyLibrary />;
  if (folderId !== null && !folder) {
    return (
      <p className="text-neutral-600">
        {r(t.library.folderGone)} ·{" "}
        <Link href="/library" transitionTypes={["nav-back"]} className="text-neutral-400 hover:text-white">
          {r(t.library.backToLibrary)}
        </Link>
      </p>
    );
  }

  return (
    <section className={`flex flex-col gap-10 ${pending ? "opacity-60" : ""}`}>
      {folder && (
        <div className="flex flex-col gap-3">
          <Link href="/library" transitionTypes={["nav-back"]} className="w-fit text-neutral-500 hover:text-white">
            {r(t.library.back)}
          </Link>
          <div className="flex items-baseline justify-between gap-4">
            {/* Mismo name que la fila de la lista: el navegador anima el nombre de un sitio a otro ("morph").
                key: si cambia el nombre en el servidor, el campo se vuelve a crear con el valor nuevo */}
            <ViewTransition name={`folder-${folder.id}`} share="morph" default="none">
              <input
                key={folder.name}
                defaultValue={folder.name}
                onBlur={(e) => {
                  const name = e.currentTarget.value.trim();
                  if (name && name !== folder.name) startTransition(() => renamePlaylist(folder.id, name));
                }}
                onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                // field-sizing: content → el campo mide lo que su texto (para que el "morph" no estire el nombre)
                className="min-w-24 max-w-full bg-transparent text-base text-neutral-100 outline-none [field-sizing:content]"
                aria-label={t.library.folderName}
              />
            </ViewTransition>
            {confirmingDelete ? (
              <span className="animate-pop flex items-baseline gap-3">
                <span className="text-neutral-500">{r(t.library.confirmDeleteFolder)}</span>
                <button onClick={removeFolder} className="text-red-400 hover:text-red-300">
                  {r(t.common.yes)}
                </button>
                <button onClick={() => setConfirmingDelete(false)} className="text-neutral-400 hover:text-white">
                  {r(t.common.no)}
                </button>
              </span>
            ) : (
              <span className="flex shrink-0 items-baseline gap-6">
                <Link
                  href={`/export?carpeta=${folder.id}`}
                  transitionTypes={["nav-forward"]}
                  className="text-neutral-400 hover:text-white"
                >
                  {r(t.library.exportFolder)}
                </Link>
                <button onClick={() => setConfirmingDelete(true)} className="text-neutral-600 hover:text-red-400">
                  {r(t.library.deleteFolder)}
                </button>
              </span>
            )}
          </div>
        </div>
      )}

      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={folder ? t.library.searchIn(folder.name) : t.library.searchAll}
        data-own-focus
        className="border-b border-neutral-800 bg-transparent py-3 outline-none placeholder:text-neutral-600 focus:border-neutral-500"
        aria-label={t.library.searchLabel}
      />

      {/* Tonalidad (fase 14): cuántas canciones de toda la biblioteca faltan por analizar */}
      <div className="-mt-6 empty:hidden">
        <KeyAnalyzer
          pending={tracks.filter((t) => !t.musicalKey).map(({ id, title }) => ({ id, title }))}
          onResult={(id, { key, strength, bpm }) =>
            setAnalyzed((current) => new Map(current).set(id, { musicalKey: key, keyStrength: strength, bpm }))
          }
          onFinish={() => router.refresh()}
        />
      </div>

      {showFolders && (
        <div className="flex flex-col gap-4">
          <div className="flex items-baseline justify-between">
            <p className="text-neutral-500">{r(t.library.folders)}</p>
            <button
              onClick={() => setCreatingFolder(true)}
              disabled={creatingFolder}
              className="text-neutral-500 hover:text-white disabled:text-neutral-700"
            >
              {r(t.library.newFolder)}
            </button>
          </div>
          {folders.length === 0 && !creatingFolder ? (
            <p className="text-neutral-600">{r(t.library.noFolders)}</p>
          ) : (
            <ul className="flex flex-col">
              {creatingFolder && <NewFolderRow onCreate={createFolder} onClosed={() => setCreatingFolder(false)} />}
              {folders.map((f) => {
                const duration = f.trackIds.reduce((sum, id) => sum + (byId.get(id)?.duration ?? 0), 0);
                return (
                  <li
                    key={f.id}
                    className={`border-t border-neutral-900 ${f.id === newFolderId ? "animate-folder-in" : ""}`}
                  >
                    <Link
                      href={`/library?carpeta=${f.id}`}
                      transitionTypes={["nav-forward"]}
                      className="group flex items-baseline gap-3 py-2.5"
                    >
                      <span className="min-w-0 flex-1 truncate">
                        <ViewTransition name={`folder-${f.id}`} share="morph" default="none">
                          <span className="text-neutral-100">{f.name}</span>
                        </ViewTransition>
                      </span>
                      <span className="tabular-nums text-neutral-600">
                        {r(t.common.songs(f.trackIds.length))} · {r(formatTotal(duration, t))}
                      </span>
                      <span className="text-neutral-600 group-hover:text-white">→</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* En la raíz sin canciones sueltas, la sección entera sobra */}
      {!(showFolders && loose.length === 0) && (
        <div className="flex flex-col gap-4">
          {showFolders && (
            <button
              onClick={toggleLoose}
              className="group flex w-fit items-center gap-2 text-neutral-500 hover:text-neutral-200"
              aria-expanded={!looseCollapsed}
            >
              {/* La flecha gira 90° al desplegar */}
              <span
                className={`inline-block text-neutral-600 transition-transform duration-300 ease-out group-hover:text-neutral-300 motion-reduce:transition-none ${looseCollapsed ? "" : "rotate-90"}`}
              >
                ›
              </span>
              {r(t.library.looseSongs)}
              {/* Plegada: el número se ve en el título, porque la cabecera de la lista queda oculta */}
              <span
                className={`tabular-nums text-neutral-600 transition-opacity duration-300 ${looseCollapsed ? "opacity-100" : "opacity-0"}`}
              >
                {loose.length}
              </span>
            </button>
          )}

          {/* Plegada: alto 0. overflow-clip recorta el contenido sin crear un contenedor de scroll
            (así la barra "sticky" de elegidas sigue funcionando). La animación la hace toggleLoose. */}
          <div
            ref={looseRef}
            className={collapsed ? "h-0 overflow-clip opacity-0" : ""}
            inert={collapsed} // plegada: no se puede llegar a ella con el tabulador
          >
            <div className="flex flex-col gap-4">
              {visible.length > 1 && (
                <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
                  <SortControl
                    sort={sort}
                    inFolder={folder !== null}
                    onChange={(next) => {
                      setConfirmingOrder(false);
                      saveSort(next);
                    }}
                  />
                  {/* En dos pasos: el orden que tenía la carpeta se pierde */}
                  {canSaveOrder &&
                    (confirmingOrder ? (
                      <span className="animate-pop flex items-baseline gap-3">
                        <span className="text-neutral-500">{r(t.library.confirmSaveOrder)}</span>
                        <button
                          onClick={() => {
                            saveOrder(visible.map((track) => track.id));
                            saveSort(DEFAULT_SORT);
                            setConfirmingOrder(false);
                          }}
                          className="text-neutral-100 hover:text-white"
                        >
                          {r(t.common.yes)}
                        </button>
                        <button onClick={() => setConfirmingOrder(false)} className="text-neutral-400 hover:text-white">
                          {r(t.common.no)}
                        </button>
                      </span>
                    ) : (
                      <button onClick={() => setConfirmingOrder(true)} className="text-neutral-500 hover:text-white">
                        {r(t.library.saveOrder)}
                      </button>
                    ))}
                </div>
              )}
              {visible.length > 0 && (
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
                  <label className="flex items-center gap-3 tabular-nums text-neutral-500">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      // Algunas elegidas, no todas: guion. "indeterminate" solo existe como propiedad, no como atributo HTML
                      ref={(el) => {
                        if (el) el.indeterminate = selected.length > 0 && !allSelected;
                      }}
                      onChange={(e) => selectAll(e.target.checked)}
                      aria-label={t.library.selectAll}
                    />
                    <span>
                      {r(t.common.songs(visible.length))} · {r(formatTotal(totalDuration, t))} ·{" "}
                      {formatSize(totalSize)}
                    </span>
                  </label>
                  {
                    <div className="flex gap-5">
                      <button
                        onClick={() => player.startQueue(visible, null, false)}
                        className="text-neutral-300 hover:text-white"
                      >
                        {r(t.library.play)}
                      </button>
                      <button
                        onClick={() => player.startQueue(visible, null, true)}
                        className="text-neutral-500 hover:text-white"
                      >
                        {r(t.library.shuffle)}
                      </button>
                    </div>
                  }
                </div>
              )}

              <p className="sr-only" aria-live="polite">
                {moved}
              </p>
              <ul ref={listRef} className="drag-list flex flex-col">
                {visible.map((track, i) => (
                  <TrackRow
                    key={track.id}
                    track={track}
                    duplicate={isDuplicate(track)}
                    selected={selectedIds.has(track.id)}
                    selecting={selected.length > 0}
                    onSelect={(on) => toggleSelected(track.id, on)}
                    isCurrent={track.id === player.currentId}
                    isPlaying={track.id === player.currentId && player.playing}
                    onPlay={() => play(track)}
                    onDelete={() => player.removeTrack(track.id)}
                    onDragStart={manual ? (e) => onPointerDown(e, i) : undefined}
                    onDragKey={(e) => onKeyDown(e, i)}
                  />
                ))}
              </ul>

              {visible.length === 0 && (
                <p className="text-neutral-600">
                  {r(q ? t.library.noResults : t.library.emptyFolder)}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {selected.length > 0 && (
        <SelectionBar
          count={selected.length}
          folders={folders.filter((f) => f.id !== folder?.id)}
          inFolder={folder !== null}
          raised={player.currentId !== null}
          onAdd={addSelectedTo}
          onCreate={createWithSelected}
          onRemove={removeSelectedFromFolder}
          onClear={clearSelection}
        />
      )}
    </section>
  );
}

type RowProps = {
  track: LibraryTrack;
  duplicate: boolean;
  selected: boolean;
  selecting: boolean; // hay alguna elegida: las casillas se ven siempre
  onSelect: (on: boolean) => void;
  isCurrent: boolean;
  isPlaying: boolean;
  onPlay: () => void;
  onDelete: () => void;
  onDragStart?: (e: React.PointerEvent<HTMLElement>) => void; // sin él, la fila no se puede mover
  onDragKey: (e: React.KeyboardEvent<HTMLElement>) => void;
};

function TrackRow({
  track,
  duplicate,
  selected,
  selecting,
  onSelect,
  isCurrent,
  isPlaying,
  onPlay,
  onDelete,
  onDragStart,
  onDragKey,
}: RowProps) {
  const t = useT();
  const r = useRuby();
  // useTransition: marca la llamada al servidor como "en curso" sin bloquear la interfaz.
  const [pending, startTransition] = useTransition();

  // Guarda al salir del campo o con Enter, solo si cambió algo.
  function save(form: HTMLFormElement) {
    const data = new FormData(form);
    const title = String(data.get("title") ?? "");
    const artist = String(data.get("artist") ?? "");
    if (title === track.title && artist === track.artist) return;
    startTransition(() => updateTrack(track.id, title, artist));
  }

  // Borrar en dos clics: el primero pide confirmación ("¿borrar?"), el segundo borra.
  // Si sacas el ratón de la fila, se olvida.
  const [confirming, setConfirming] = useState(false);
  function remove() {
    if (!confirming) {
      setConfirming(true);
      return;
    }
    onDelete();
    startTransition(() => deleteTrack(track.id));
  }

  return (
    <li
      onMouseLeave={() => setConfirming(false)}
      className={`group relative flex items-center gap-3 border-t border-neutral-900 py-2.5 ${pending ? "opacity-40" : ""}`}
    >
      {/* Asa para arrastrar, en el margen izquierdo: no le quita sitio a nada. touch-none: con el dedo, arrastra y no hace scroll */}
      {onDragStart && (
        <button
          onPointerDown={onDragStart}
          onKeyDown={onDragKey}
          className="drag-handle absolute inset-y-0 -left-5 flex w-5 cursor-grab touch-none items-center text-neutral-600 opacity-0 group-hover:opacity-100 hover:text-neutral-300 focus-visible:opacity-100"
          aria-label={t.library.move(track.title)}
          title={t.library.moveHint}
        >
          <svg viewBox="0 0 8 14" className="h-3.5 w-2 fill-current" aria-hidden>
            {[2, 7, 12].flatMap((y) => [1.5, 6.5].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.1" />))}
          </svg>
        </button>
      )}
      <input
        type="checkbox"
        checked={selected}
        onChange={(e) => onSelect(e.target.checked)}
        className={`shrink-0 ${selected || selecting ? "" : "opacity-0 group-hover:opacity-100 focus:opacity-100"}`}
        aria-label={t.library.choose(track.title)}
      />
      <button
        onClick={onPlay}
        className={`w-4 shrink-0 text-xs ${isCurrent ? "text-neutral-200" : "text-neutral-600 opacity-0 group-hover:opacity-100 focus:opacity-100"} hover:text-white`}
        aria-label={isPlaying ? t.library.pause(track.title) : t.library.listen(track.title)}
      >
        {isPlaying ? "❚❚" : "▶"}
      </button>
      <form
        className="flex min-w-0 flex-1 flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          save(e.currentTarget);
          (document.activeElement as HTMLElement | null)?.blur();
        }}
        onBlur={(e) => {
          // onBlur burbujea desde los inputs; solo guardamos si el foco sale del formulario entero
          if (!e.currentTarget.contains(e.relatedTarget)) save(e.currentTarget);
        }}
      >
        <input
          name="title"
          defaultValue={track.title}
          title={t.library.originalTitle(track.originalTitle)}
          className="truncate bg-transparent text-neutral-100 outline-none"
          aria-label={t.common.title}
        />
        <input
          name="artist"
          defaultValue={track.artist}
          className="truncate bg-transparent text-neutral-500 outline-none"
          aria-label={t.common.artist}
        />
        <button type="submit" hidden />
      </form>
      {duplicate && <span className="text-xs text-neutral-500">{r(t.common.duplicate)}</span>}
      <button
        onClick={remove}
        onBlur={() => setConfirming(false)}
        disabled={pending}
        className={
          confirming
            ? "text-red-400 hover:text-red-300"
            : // w-0: oculto no le quita sitio al título, pero se sigue llegando con el tabulador
              "w-0 overflow-hidden whitespace-nowrap text-neutral-600 opacity-0 group-hover:w-auto group-hover:opacity-100 hover:text-red-400 focus:w-auto focus:opacity-100"
        }
        title={confirming ? t.library.deleteHint : undefined}
      >
        {r(confirming ? t.library.confirmDelete : t.library.delete)}
      </button>
      {/* Volumen medido, peso del archivo y duración, en columnas de ancho fijo para que se alineen.
          Volumen y peso son datos técnicos: solo se ven al pasar el ratón (o con el foco en la fila). */}
      <span
        className={`w-[4.5rem] whitespace-nowrap text-right tabular-nums text-neutral-600 ${TECH_DETAIL}`}
        title={t.library.loudnessHint}
      >
        {track.loudness.toFixed(1)} LUFS
      </span>
      <span className={`w-14 text-right tabular-nums text-neutral-600 ${TECH_DETAIL}`} title={t.library.sizeHint}>
        {formatSize(track.size, 1)}
      </span>
      {/* Tonalidad en la rueda de Camelot; el detalle, al pasar el ratón por el código */}
      <span className="w-8 text-right">
        {track.musicalKey && <KeyBadge code={track.musicalKey} bpm={track.bpm} strength={track.keyStrength} />}
      </span>
      <span className="w-10 text-right tabular-nums text-neutral-500">{formatDuration(track.duration)}</span>
    </li>
  );
}

// Primera vez (biblioteca vacía): una sola frase que dice qué hacer
export function EmptyLibrary() {
  const t = useT();
  const r = useRuby();
  return (
    <div className="flex flex-col gap-2">
      <p className="text-neutral-300">{r(t.library.emptyTitle)}</p>
      <p className="text-neutral-600">
        {r(t.library.emptyHint)}{" "}
        <Link href="/" transitionTypes={["nav-back"]} className="text-neutral-300 hover:text-white">
          {r(t.library.emptyLink)}
        </Link>
      </p>
    </div>
  );
}
