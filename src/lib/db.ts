// Base de datos SQLite. Solo servidor.
import Database from "better-sqlite3";
import { DB_PATH } from "./paths";
import type { Loudness } from "./audio";
import { mergeOrder } from "./reorder";

export type StoredTrack = {
  id: string;
  title: string;
  artist: string;
  originalTitle: string;
  duration: number | null;
  filePath: string;
  codec: string;
  loudness: Loudness;
  createdAt: string;
  // Fase 14: tonalidad (código Camelot, "8A"), confianza del análisis (0–1) y tempo. null = sin analizar
  musicalKey: string | null;
  keyStrength: number | null;
  bpm: number | null;
  // Fase 18: ¿tiene portada en data/covers? null = sin buscar. coverHue = su color (tono 0–359), null = sin color
  cover: boolean | null;
  coverHue: number | null;
};

// En desarrollo, Next recarga los módulos al guardar. Guardamos la conexión en globalThis
// para no abrir una nueva en cada recarga.
const globalForDb = globalThis as unknown as { mixtapeDb?: Database.Database };

function open(): Database.Database {
  const db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL"); // lecturas y escrituras simultáneas sin bloquearse
  db.pragma("foreign_keys = ON"); // SQLite no comprueba las claves foráneas si no se activa

  db.exec(`
    CREATE TABLE IF NOT EXISTS tracks (
      id              TEXT PRIMARY KEY,   -- id de YouTube
      title           TEXT NOT NULL,
      artist          TEXT NOT NULL,
      original_title  TEXT NOT NULL,
      duration        INTEGER,
      file_path       TEXT NOT NULL,
      codec           TEXT NOT NULL,      -- opus / aac
      loudness        TEXT NOT NULL,      -- mediciones de ffmpeg (JSON)
      created_at      TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Carpetas (playlists). source_id = id de la playlist de YouTube si vino de una descarga.
    CREATE TABLE IF NOT EXISTS playlists (
      id          INTEGER PRIMARY KEY,
      name        TEXT NOT NULL,
      source_id   TEXT UNIQUE,
      created_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Qué canciones hay en cada carpeta (relación "muchos a muchos": una canción puede estar en varias).
    -- ON DELETE CASCADE: al borrar una carpeta o una canción, sus filas aquí se borran solas.
    CREATE TABLE IF NOT EXISTS playlist_tracks (
      playlist_id  INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
      track_id     TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
      position     INTEGER NOT NULL,
      PRIMARY KEY (playlist_id, track_id)
    );
  `);

  // Migración: columnas añadidas después de crear la tabla. CREATE TABLE IF NOT EXISTS no toca una tabla
  // que ya existe, así que en bibliotecas antiguas se añaden aquí, una sola vez.
  const columns = new Set((db.prepare("PRAGMA table_info(tracks)").all() as { name: string }[]).map((c) => c.name));
  if (!columns.has("musical_key")) db.exec("ALTER TABLE tracks ADD COLUMN musical_key TEXT"); // "8A"
  if (!columns.has("key_strength")) db.exec("ALTER TABLE tracks ADD COLUMN key_strength REAL");
  if (!columns.has("bpm")) db.exec("ALTER TABLE tracks ADD COLUMN bpm REAL");
  if (!columns.has("cover")) db.exec("ALTER TABLE tracks ADD COLUMN cover INTEGER"); // 1 = guardada, 0 = no hay
  if (!columns.has("cover_hue")) db.exec("ALTER TABLE tracks ADD COLUMN cover_hue INTEGER");
  return db;
}

export const db = (globalForDb.mixtapeDb ??= open());

export function hasTrack(id: string): boolean {
  return db.prepare("SELECT 1 FROM tracks WHERE id = ?").get(id) !== undefined;
}

export function saveTrack(track: Omit<StoredTrack, "createdAt" | "musicalKey" | "keyStrength" | "bpm" | "cover" | "coverHue">): void {
  db.prepare(
    // "Upsert": si ya existe, se actualiza. (INSERT OR REPLACE borraría la fila y, con el borrado
    // en cascada, la canción desaparecería de todas sus carpetas.)
    `INSERT INTO tracks (id, title, artist, original_title, duration, file_path, codec, loudness)
     VALUES (@id, @title, @artist, @originalTitle, @duration, @filePath, @codec, @loudness)
     ON CONFLICT(id) DO UPDATE SET
       title = excluded.title, artist = excluded.artist, original_title = excluded.original_title,
       duration = excluded.duration, file_path = excluded.file_path, codec = excluded.codec,
       loudness = excluded.loudness`,
  ).run({ ...track, loudness: JSON.stringify(track.loudness) });
}

// Fila tal como está en SQLite (columnas en snake_case)
type TrackRow = {
  id: string;
  title: string;
  artist: string;
  original_title: string;
  duration: number | null;
  file_path: string;
  codec: string;
  loudness: string;
  created_at: string;
  musical_key: string | null;
  key_strength: number | null;
  bpm: number | null;
  cover: number | null;
  cover_hue: number | null;
};

function fromRow(row: TrackRow): StoredTrack {
  return {
    id: row.id,
    title: row.title,
    artist: row.artist,
    originalTitle: row.original_title,
    duration: row.duration,
    filePath: row.file_path,
    codec: row.codec,
    loudness: JSON.parse(row.loudness),
    createdAt: row.created_at,
    musicalKey: row.musical_key,
    keyStrength: row.key_strength,
    bpm: row.bpm,
    cover: row.cover === null ? null : row.cover === 1,
    coverHue: row.cover_hue,
  };
}

// Todas las canciones, las más recientes primero.
export function listTracks(): StoredTrack[] {
  const rows = db.prepare("SELECT * FROM tracks ORDER BY created_at DESC, rowid DESC").all() as TrackRow[];
  return rows.map(fromRow);
}

export function getTrack(id: string): StoredTrack | null {
  const row = db.prepare("SELECT * FROM tracks WHERE id = ?").get(id) as TrackRow | undefined;
  return row ? fromRow(row) : null;
}

export function updateTrackInfo(id: string, title: string, artist: string): void {
  // Con otro título quizá sí aparezca la portada que no se encontró: se vuelve a buscar
  db.prepare("UPDATE tracks SET title = ?, artist = ?, cover = NULLIF(cover, 0) WHERE id = ?").run(title, artist, id);
}

export function saveTrackCover(id: string, found: boolean, hue: number | null): void {
  db.prepare("UPDATE tracks SET cover = ?, cover_hue = ? WHERE id = ?").run(found ? 1 : 0, hue, id);
}

export function tracksWithoutCover(): StoredTrack[] {
  return (db.prepare("SELECT * FROM tracks WHERE cover IS NULL ORDER BY created_at DESC").all() as TrackRow[]).map(fromRow);
}

export function saveTrackKey(id: string, key: string, strength: number, bpm: number): void {
  db.prepare("UPDATE tracks SET musical_key = ?, key_strength = ?, bpm = ? WHERE id = ?").run(key, strength, bpm, id);
}

export function deleteTrackRow(id: string): void {
  db.prepare("DELETE FROM tracks WHERE id = ?").run(id);
}

// ── Carpetas ──────────────────────────────────────────────────────────────

export type StoredPlaylist = {
  id: number;
  name: string;
  sourceId: string | null; // id de la playlist de YouTube
  trackIds: string[]; // en orden
};

// Todas las carpetas, por nombre, con los ids de sus canciones.
export function listPlaylists(): StoredPlaylist[] {
  const playlists = db.prepare("SELECT id, name, source_id FROM playlists ORDER BY name COLLATE NOCASE").all() as {
    id: number;
    name: string;
    source_id: string | null;
  }[];
  const links = db
    .prepare("SELECT playlist_id, track_id FROM playlist_tracks ORDER BY position, rowid")
    .all() as { playlist_id: number; track_id: string }[];
  return playlists.map((p) => ({
    id: p.id,
    name: p.name,
    sourceId: p.source_id,
    trackIds: links.filter((l) => l.playlist_id === p.id).map((l) => l.track_id),
  }));
}

export function playlistExists(id: number): boolean {
  return db.prepare("SELECT 1 FROM playlists WHERE id = ?").get(id) !== undefined;
}

export function createPlaylist(name: string): number {
  return Number(db.prepare("INSERT INTO playlists (name) VALUES (?)").run(name).lastInsertRowid);
}

// Carpeta de una playlist de YouTube: la misma si ya se descargó antes (aunque la hayas renombrado).
export function ensureSourcePlaylist(sourceId: string, name: string): number {
  const row = db.prepare("SELECT id FROM playlists WHERE source_id = ?").get(sourceId) as { id: number } | undefined;
  if (row) return row.id;
  return Number(db.prepare("INSERT INTO playlists (name, source_id) VALUES (?, ?)").run(name, sourceId).lastInsertRowid);
}

export function renamePlaylistRow(id: number, name: string): void {
  db.prepare("UPDATE playlists SET name = ? WHERE id = ?").run(name, id);
}

export function deletePlaylistRow(id: number): void {
  db.prepare("DELETE FROM playlists WHERE id = ?").run(id); // las canciones no se tocan
}

// Siguiente posición libre al final de una carpeta
export function nextPosition(playlistId: number): number {
  const row = db.prepare("SELECT MAX(position) AS max FROM playlist_tracks WHERE playlist_id = ?").get(playlistId) as {
    max: number | null;
  };
  return (row.max ?? -1) + 1;
}

// Añade canciones al final (las que ya estaban se quedan donde estaban).
// Una transacción: o entran todas o ninguna, y es mucho más rápido que una a una.
export const addTracksToPlaylist = db.transaction((playlistId: number, trackIds: string[], start?: number) => {
  let position = start ?? nextPosition(playlistId);
  const insert = db.prepare(
    "INSERT OR IGNORE INTO playlist_tracks (playlist_id, track_id, position) SELECT ?, id, ? FROM tracks WHERE id = ?",
  );
  for (const id of trackIds) insert.run(playlistId, position++, id);
});

// Guarda el orden de una carpeta. Leer y escribir van en la misma transacción: nada puede cambiar en medio.
export const setPlaylistOrder = db.transaction((playlistId: number, trackIds: string[]) => {
  const rows = db
    .prepare("SELECT track_id FROM playlist_tracks WHERE playlist_id = ? ORDER BY position, rowid")
    .all(playlistId) as { track_id: string }[];
  const update = db.prepare("UPDATE playlist_tracks SET position = ? WHERE playlist_id = ? AND track_id = ?");
  mergeOrder(rows.map((row) => row.track_id), trackIds).forEach((id, position) => update.run(position, playlistId, id));
});

export const removeTracksFromPlaylist = db.transaction((playlistId: number, trackIds: string[]) => {
  const remove = db.prepare("DELETE FROM playlist_tracks WHERE playlist_id = ? AND track_id = ?");
  for (const id of trackIds) remove.run(playlistId, id);
});
