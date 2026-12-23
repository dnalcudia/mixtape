"use server";
// Server Actions: funciones que viven en el servidor pero que el navegador puede llamar
// como si fueran locales (Next crea por debajo una petición POST).
//
// Como cualquiera que llegue al servidor puede invocarlas, se valida todo lo que reciben.

import path from "node:path";
import { unlink } from "node:fs/promises";
import { refresh } from "next/cache";
import {
  addTracksToPlaylist,
  createPlaylist,
  deletePlaylistRow,
  deleteTrackRow,
  getTrack,
  playlistExists,
  removeTracksFromPlaylist,
  renamePlaylistRow,
  setPlaylistOrder,
  updateTrackInfo,
} from "@/lib/db";
import { deleteCover } from "@/lib/covers";
import { AUDIO_DIR } from "@/lib/paths";

const YOUTUBE_ID = /^[\w-]{11}$/;

export async function updateTrack(id: string, title: string, artist: string): Promise<void> {
  const cleanTitle = title.trim().slice(0, 300);
  if (!YOUTUBE_ID.test(id) || !cleanTitle) return;

  updateTrackInfo(id, cleanTitle, artist.trim().slice(0, 300));
  refresh(); // vuelve a pintar la página con los datos nuevos
}

export async function deleteTrack(id: string): Promise<void> {
  if (!YOUTUBE_ID.test(id)) return;
  const track = getTrack(id);
  if (!track) return;

  // Solo se borran archivos que estén dentro de data/audio
  const file = path.resolve(track.filePath);
  if (path.dirname(file) === AUDIO_DIR) {
    await unlink(file).catch(() => {}); // si ya no existe, da igual
  }
  await deleteCover(id);
  deleteTrackRow(id);
  refresh();
}

// ── Carpetas ──────────────────────────────────────────────────────────────

// Nombre de carpeta: texto de 1 a 100 caracteres
function cleanName(name: unknown): string | null {
  if (typeof name !== "string") return null;
  const clean = name.trim().replace(/\s+/g, " ").slice(0, 100);
  return clean || null;
}

// Id de carpeta: entero positivo que exista
function validPlaylist(id: unknown): id is number {
  return Number.isSafeInteger(id) && (id as number) > 0 && playlistExists(id as number);
}

// Lista de ids de canciones: solo ids de YouTube válidos, sin repetir, como mucho 5000
function cleanTrackIds(ids: unknown): string[] {
  if (!Array.isArray(ids)) return [];
  return [...new Set(ids.filter((id): id is string => typeof id === "string" && YOUTUBE_ID.test(id)))].slice(0, 5000);
}

// Crea una carpeta (opcionalmente ya con canciones) y devuelve su id
export async function newPlaylist(name: string, trackIds: string[] = []): Promise<number | null> {
  const clean = cleanName(name);
  if (!clean) return null;
  const id = createPlaylist(clean);
  const ids = cleanTrackIds(trackIds);
  if (ids.length) addTracksToPlaylist(id, ids);
  refresh();
  return id;
}

export async function renamePlaylist(id: number, name: string): Promise<void> {
  const clean = cleanName(name);
  if (!validPlaylist(id) || !clean) return;
  renamePlaylistRow(id, clean);
  refresh();
}

// Borra la carpeta; las canciones siguen en la biblioteca
export async function deletePlaylist(id: number): Promise<void> {
  if (!validPlaylist(id)) return;
  deletePlaylistRow(id);
  refresh();
}

export async function addToPlaylist(id: number, trackIds: string[]): Promise<void> {
  const ids = cleanTrackIds(trackIds);
  if (!validPlaylist(id) || ids.length === 0) return;
  addTracksToPlaylist(id, ids);
  refresh();
}

export async function removeFromPlaylist(id: number, trackIds: string[]): Promise<void> {
  const ids = cleanTrackIds(trackIds);
  if (!validPlaylist(id) || ids.length === 0) return;
  removeTracksFromPlaylist(id, ids);
  refresh();
}

// Orden manual: los ids de la carpeta en el orden nuevo
export async function reorderPlaylist(id: number, trackIds: string[]): Promise<void> {
  const ids = cleanTrackIds(trackIds);
  if (!validPlaylist(id) || ids.length === 0) return;
  setPlaylistOrder(id, ids);
  refresh();
}
