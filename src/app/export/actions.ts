"use server";

import { spawn } from "node:child_process";
import { stat } from "node:fs/promises";
import path from "node:path";
import { EXPORT_DIR } from "@/lib/paths";

// Abre una carpeta exportada en Finder. Solo carpetas dentro de data/exports o de una unidad en /Volumes.
export async function revealFolder(folder: string): Promise<void> {
  const dir = path.resolve(folder);
  const allowed = dir.startsWith(EXPORT_DIR + path.sep) || dir.startsWith("/Volumes/");
  if (!allowed) return;
  if (!(await stat(dir).catch(() => null))?.isDirectory()) return;
  spawn("open", [dir], { detached: true, stdio: "ignore" }).unref();
}
