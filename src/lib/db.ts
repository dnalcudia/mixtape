// Base de datos SQLite. Solo servidor.
import Database from "better-sqlite3";
import { DB_PATH } from "./paths";
import type { Loudness } from "./audio";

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
};

// En desarrollo, Next recarga los módulos al guardar. Guardamos la conexión en globalThis
// para no abrir una nueva en cada recarga.
const globalForDb = globalThis as unknown as { mixtapeDb?: Database.Database };

function open(): Database.Database {
  const db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL"); // lecturas y escrituras simultáneas sin bloquearse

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
    )
  `);
  return db;
}

export const db = (globalForDb.mixtapeDb ??= open());

export function hasTrack(id: string): boolean {
  return db.prepare("SELECT 1 FROM tracks WHERE id = ?").get(id) !== undefined;
}

export function saveTrack(track: Omit<StoredTrack, "createdAt">): void {
  db.prepare(
    `INSERT OR REPLACE INTO tracks (id, title, artist, original_title, duration, file_path, codec, loudness)
     VALUES (@id, @title, @artist, @originalTitle, @duration, @filePath, @codec, @loudness)`,
  ).run({ ...track, loudness: JSON.stringify(track.loudness) });
}
