// Dónde guarda Mixtape sus datos: dentro del proyecto, en /data (ignorado por Git).
import path from "node:path";
import { mkdirSync } from "node:fs";

export const DATA_DIR = path.join(process.cwd(), "data");
export const AUDIO_DIR = path.join(DATA_DIR, "audio"); // originales: <id>.opus / <id>.m4a
export const DB_PATH = path.join(DATA_DIR, "mixtape.db");

mkdirSync(AUDIO_DIR, { recursive: true });
