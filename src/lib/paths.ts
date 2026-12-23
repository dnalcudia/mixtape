// Dónde guarda Mixtape sus datos: dentro del proyecto, en /data (ignorado por Git).
import path from "node:path";
import { mkdirSync } from "node:fs";

export const DATA_DIR = path.join(process.cwd(), "data");
export const AUDIO_DIR = path.join(DATA_DIR, "audio"); // originales: <id>.opus / <id>.m4a
export const COVERS_DIR = path.join(DATA_DIR, "covers"); // portadas: <id>.jpg y <id>-s.jpg (pequeña)
export const DB_PATH = path.join(DATA_DIR, "mixtape.db");
export const EXPORT_DIR = path.join(DATA_DIR, "exports"); // destino "carpeta local"

mkdirSync(AUDIO_DIR, { recursive: true });
mkdirSync(COVERS_DIR, { recursive: true });
mkdirSync(EXPORT_DIR, { recursive: true });
