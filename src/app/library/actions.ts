"use server";
// Server Actions: funciones que viven en el servidor pero que el navegador puede llamar
// como si fueran locales (Next crea por debajo una petición POST).
//
// Como cualquiera que llegue al servidor puede invocarlas, se valida todo lo que reciben.

import path from "node:path";
import { unlink } from "node:fs/promises";
import { refresh } from "next/cache";
import { deleteTrackRow, getTrack, updateTrackInfo } from "@/lib/db";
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
  deleteTrackRow(id);
  refresh();
}
