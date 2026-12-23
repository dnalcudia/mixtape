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
import Cover from "./Cover";
import CoverFinder from "./CoverFinder";
import Menu, { MenuInfo, MenuItem } from "./Menu";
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
  cover: boolean | null; // null = sin buscar todavía
  coverHue: number | null;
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
  const [choosing, setChoosing] = useState(false); // "elegir canciones": se ven las casillas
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
  const selecting = choosing || selected.length > 0;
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
    setChoosing(false);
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
      clearSelection();
    });
  }

  // Carpeta nueva (desde <NewFolderRow />). Se recuerda su id para que su fila aparezca con animación.
  function createFolder(name: string) {
    startTransition(async () => {
      const id = await newPlaylist(name);
      if (id) setNewFolderId(id);
    });
  }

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

  // Piezas que cambian de sitio según se esté en la raíz o dentro de una carpeta
  const summary = (
    <p className="tabular-nums text-neutral-500">
      {r(t.common.songs(visible.length))} · {r(formatTotal(totalDuration, t))}
    </p>
  );
  const searchField = (placeholder: string, className: string) => (
    <input
      type="search"
      value={query}
      onChange={(e) => setQuery(e.target.value)}
      placeholder={placeholder}
      data-own-focus
      className={`bg-transparent outline-none placeholder:text-neutral-600 ${className}`}
      aria-label={t.library.searchLabel}
    />
  );
  const listMenu = (
    <Menu trigger="⋯" label={t.library.listOptions} className="px-1 hover:text-white">
      {(close) => (
        <>
          {visible.length > 0 && (
            <MenuItem
              onClick={() => {
                setChoosing(true);
                close();
              }}
            >
              {r(t.library.chooseSongs)}
            </MenuItem>
          )}
          {folder && (
            <ConfirmItem label={t.library.deleteFolder} question={t.library.confirmDeleteFolder} onConfirm={removeFolder} />
          )}
          {visible.length > 0 && <MenuInfo title={t.library.sizeHint}>{formatSize(totalSize)}</MenuInfo>}
        </>
      )}
    </Menu>
  );

  return (
    <section className={`flex flex-col gap-10 ${pending ? "opacity-60" : ""}`}>
      {folder ? (
        <div className="flex flex-col gap-6">
          <div className="flex items-baseline justify-between gap-6">
            <Link href="/library" transitionTypes={["nav-back"]} className="shrink-0 text-neutral-500 hover:text-white">
              {r(t.library.back)}
            </Link>
            {searchField(t.library.searchIn(folder.name), "min-w-0 flex-1 text-right")}
          </div>
          <div>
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
                className="min-w-24 max-w-full bg-transparent text-[1.75rem] leading-tight font-medium tracking-tight text-neutral-100 outline-none [field-sizing:content]"
                aria-label={t.library.folderName}
              />
            </ViewTransition>
            {summary}
          </div>
        </div>
      ) : (
        searchField(
          t.library.searchAll,
          "border-b border-neutral-800 py-3 focus:border-neutral-500",
        )
      )}

      {/* Tonalidad (fase 14): cuántas canciones de toda la biblioteca faltan por analizar */}
      <div className="-mt-6 flex flex-col gap-2 empty:hidden">
        <CoverFinder missing={tracks.filter((t) => t.cover === null).length} />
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
              {!folder && visible.length > 0 && summary}
              {visible.length > 0 && (
                <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2 text-neutral-500">
                  <button
                    onClick={() => player.startQueue(visible, null, false)}
                    className="text-neutral-100 hover:text-white"
                  >
                    {r(t.library.play)}
                  </button>
                  <button onClick={() => player.startQueue(visible, null, true)} className="hover:text-white">
                    {r(t.library.shuffle)}
                  </button>
                  {folder && (
                    <Link
                      href={`/export?carpeta=${folder.id}`}
                      transitionTypes={["nav-forward"]}
                      className="hover:text-white"
                    >
                      {r(t.library.exportFolder)}
                    </Link>
                  )}
                  <div className="ml-auto flex items-baseline gap-5">
                    {visible.length > 1 && (
                      <SortControl
                        sort={sort}
                        inFolder={folder !== null}
                        onChange={saveSort}
                        onSaveOrder={
                          canSaveOrder
                            ? () => {
                                saveOrder(visible.map((track) => track.id));
                                saveSort(DEFAULT_SORT);
                              }
                            : undefined
                        }
                      />
                    )}
                    {listMenu}
                  </div>
                </div>
              )}
              {folder && visible.length === 0 && !q && <div className="w-fit">{listMenu}</div>}

              {/* Eligiendo canciones: "todas" y cómo salir */}
              {selecting && visible.length > 0 && (
                <div className="animate-pop flex items-center justify-between text-neutral-500">
                  <label className="flex cursor-pointer items-center gap-3 hover:text-neutral-300">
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
                    {r(t.common.all)}
                  </label>
                  <button onClick={clearSelection} className="hover:text-white">
                    {r(t.library.doneChoosing)}
                  </button>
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
                    selecting={selecting}
                    onSelect={(on) => toggleSelected(track.id, on)}
                    isCurrent={track.id === player.currentId}
                    isPlaying={track.id === player.currentId && player.playing}
                    onPlay={() => play(track)}
                    onDelete={() => player.removeTrack(track.id)}
                    onRemoveHere={folder ? () => startTransition(() => removeFromPlaylist(folder.id, [track.id])) : undefined}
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
  selecting: boolean; // eligiendo canciones: se ven las casillas
  onSelect: (on: boolean) => void;
  isCurrent: boolean;
  isPlaying: boolean;
  onPlay: () => void;
  onDelete: () => void;
  onRemoveHere?: () => void; // solo dentro de una carpeta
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
  onRemoveHere,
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

  const titleRef = useRef<HTMLInputElement>(null);

  function remove() {
    onDelete();
    startTransition(() => deleteTrack(track.id));
  }

  return (
    <li className={`group relative flex items-center gap-3.5 rounded-md py-2 ${pending ? "opacity-40" : ""}`}>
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
      {selecting && (
        <input
          type="checkbox"
          checked={selected}
          onChange={(e) => onSelect(e.target.checked)}
          aria-label={t.library.choose(track.title)}
        />
      )}
      {/* La portada es el botón de reproducir */}
      <button
        onClick={onPlay}
        className="relative h-11 w-11 shrink-0"
        aria-label={isPlaying ? t.library.pause(track.title) : t.library.listen(track.title)}
      >
        <Cover id={track.id} has={track.cover} className="h-full w-full rounded" />
        <span
          className={`absolute inset-0 grid place-items-center rounded bg-black/60 text-xs text-white transition-opacity duration-150 ${isCurrent ? "" : "opacity-0 group-hover:opacity-100 [button:focus-visible>&]:opacity-100"}`}
          aria-hidden
        >
          {isPlaying ? "❚❚" : "▶"}
        </span>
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
          ref={titleRef}
          name="title"
          defaultValue={track.title}
          title={t.library.originalTitle(track.originalTitle)}
          className={`truncate bg-transparent text-[0.9375rem] outline-none transition-colors duration-500 ${isCurrent ? "text-accent" : "text-neutral-100"}`}
          aria-label={t.common.title}
        />
        <input
          name="artist"
          defaultValue={track.artist}
          className="truncate bg-transparent text-[0.8125rem] text-neutral-500 outline-none"
          aria-label={t.common.artist}
        />
        <button type="submit" hidden />
      </form>
      {duplicate && <span className="text-xs text-neutral-500">{r(t.common.duplicate)}</span>}
      {/* Lo que se usa poco, en un menú. En pantallas táctiles no hay "pasar por encima": el botón se ve siempre */}
      <Menu
        trigger="⋯"
        label={t.library.more(track.title)}
        className="px-1.5 py-1 text-neutral-500 opacity-0 group-hover:opacity-100 hover:text-white focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
        openClassName="text-white opacity-100!"
      >
        {(close) => (
          <>
            <MenuItem
              onClick={() => {
                close();
                titleRef.current?.select();
              }}
            >
              {r(t.library.editName)}
            </MenuItem>
            {/* Queda elegida y sale la barra con las carpetas; se pueden marcar más antes de añadirlas */}
            <MenuItem
              onClick={() => {
                onSelect(true);
                close();
              }}
            >
              {r(t.library.addToFolder)}
            </MenuItem>
            {onRemoveHere && (
              <MenuItem
                onClick={() => {
                  onRemoveHere();
                  close();
                }}
              >
                {r(t.selection.removeHere)}
              </MenuItem>
            )}
            <ConfirmItem
              label={t.library.delete}
              question={t.library.confirmDelete}
              hint={t.library.deleteHint}
              onConfirm={() => {
                close();
                remove();
              }}
            />
            <MenuInfo title={t.library.loudnessHint}>
              {track.loudness.toFixed(1)} LUFS · {formatSize(track.size, 1)}
            </MenuInfo>
          </>
        )}
      </Menu>
      {/* Tonalidad en la rueda de Camelot; el detalle, al pasar el ratón por el código */}
      <span className="hidden w-8 text-right text-[0.8125rem] sm:block">
        {track.musicalKey && <KeyBadge code={track.musicalKey} bpm={track.bpm} strength={track.keyStrength} />}
      </span>
      <span className="w-10 text-right text-[0.8125rem] tabular-nums text-neutral-500">{formatDuration(track.duration)}</span>
    </li>
  );
}

// Opción de menú que borra algo, en dos pasos: "borrar" → "¿borrar? sí / no". Al cerrar el menú se olvida.
type ConfirmProps = { label: string; question: string; hint?: string; onConfirm: () => void };
function ConfirmItem({ label, question, hint, onConfirm }: ConfirmProps) {
  const t = useT();
  const r = useRuby();
  const [confirming, setConfirming] = useState(false);
  if (!confirming) return <MenuItem onClick={() => setConfirming(true)}>{r(label)}</MenuItem>;
  return (
    <div className="flex items-baseline gap-3 px-3 py-1.5" title={hint}>
      <span className="text-neutral-500">{r(question)}</span>
      <button onClick={onConfirm} className="text-red-400 hover:text-red-300">
        {r(t.common.yes)}
      </button>
      <button onClick={() => setConfirming(false)} className="text-neutral-400 hover:text-white">
        {r(t.common.no)}
      </button>
    </div>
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
