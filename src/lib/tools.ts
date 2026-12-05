// Herramientas externas que necesita Mixtape: yt-dlp (descargar) y ffmpeg (convertir y medir volumen).
// Aquí se comprueba si están, qué versión tienen y cómo instalarlas o actualizarlas. Solo servidor.
//
// Por seguridad, los comandos son FIJOS: el navegador solo elige "qué herramienta" y "qué acción"
// de una lista cerrada; nunca manda texto que acabe en la línea de comandos.

import { spawn } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import path from "node:path";

export type ToolId = "yt-dlp" | "ffmpeg";
export type ToolAction = "install" | "update";

export type ToolStatus = {
  id: ToolId;
  purpose: string;
  installed: boolean;
  version: string | null;
  manager: "brew" | "self" | "manual" | null; // cómo se actualiza: Homebrew, "yt-dlp -U", o a mano
};

export type ToolsReport = { tools: ToolStatus[]; brew: string | null; platform: NodeJS.Platform };

const TOOLS: Record<ToolId, { purpose: string; versionArgs: string[]; parse: (out: string) => string | null }> = {
  "yt-dlp": { purpose: "descarga el audio de YouTube", versionArgs: ["--version"], parse: (o) => o.trim() || null },
  ffmpeg: {
    purpose: "convierte a MP3 / M4A y mide el volumen",
    versionArgs: ["-version"],
    parse: (o) => o.match(/ffmpeg version (\S+)/)?.[1] ?? null,
  },
};

// Lugares habituales de Homebrew (Mac con Apple Silicon, Mac Intel, Linux). Si la app se abrió
// desde fuera de la terminal, puede que el PATH no los incluya.
const BREW_CANDIDATES = ["/opt/homebrew/bin/brew", "/usr/local/bin/brew", "/home/linuxbrew/.linuxbrew/bin/brew"];

export function findBrew(): string | null {
  return BREW_CANDIDATES.find((p) => existsSync(p)) ?? null;
}

// Un PATH que incluye la carpeta de Homebrew, para encontrar lo recién instalado
export function toolsPath(): string {
  const brew = findBrew();
  const extra = brew ? [path.dirname(brew)] : [];
  return [...extra, process.env.PATH ?? ""].join(path.delimiter);
}

// Ejecuta un comando y devuelve su salida (o null si no existe o falla). Con tiempo máximo.
function run(command: string, args: string[], timeoutMs = 10_000): Promise<string | null> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { env: { ...process.env, PATH: toolsPath() }, timeout: timeoutMs });
    let out = "";
    child.stdout.on("data", (c: Buffer) => (out += c.toString()));
    child.on("error", () => resolve(null));
    child.on("close", (code) => resolve(code === 0 ? out : null));
  });
}

// ¿Dónde está el ejecutable? (como el comando "which")
function locate(command: string): string | null {
  for (const dir of toolsPath().split(path.delimiter)) {
    const candidate = path.join(dir, command);
    if (dir && existsSync(candidate)) return candidate;
  }
  return null;
}

export async function checkTools(): Promise<ToolsReport> {
  const brew = findBrew();
  const brewPrefix = brew ? path.dirname(path.dirname(brew)) : null; // /opt/homebrew
  const tools = await Promise.all(
    (Object.keys(TOOLS) as ToolId[]).map(async (id): Promise<ToolStatus> => {
      const { purpose, versionArgs, parse } = TOOLS[id];
      const output = await run(id, versionArgs);
      const version = output ? parse(output) : null;
      const location = locate(id);
      let manager: ToolStatus["manager"] = null;
      if (location) {
        const real = realpathSync(location); // los de Homebrew son enlaces a su "Cellar"
        if (brewPrefix && real.startsWith(brewPrefix)) manager = "brew";
        else if (id === "yt-dlp")
          manager = "self"; // el ejecutable oficial se actualiza solo con -U
        else manager = "manual";
      } else if (brew) manager = "brew"; // no está, pero se puede instalar con Homebrew
      return { id, purpose, installed: version !== null, version, manager };
    }),
  );
  return { tools, brew, platform: process.platform };
}

// El comando exacto para cada caso. null = no se puede hacer desde la app (hay que hacerlo a mano).
export function commandFor(tool: ToolStatus, action: ToolAction, brew: string | null): [string, string[]] | null {
  if (tool.manager === "brew" && brew) return [brew, [action === "install" ? "install" : "upgrade", tool.id]];
  if (tool.manager === "self" && action === "update") return [locate("yt-dlp")!, ["-U"]];
  return null;
}
