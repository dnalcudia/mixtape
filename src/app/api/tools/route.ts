// GET  /api/tools → qué herramientas hay y en qué versión
// POST /api/tools → instala o actualiza una: { tool: "yt-dlp" | "ffmpeg", action: "install" | "update" }
//                   La respuesta va llegando a trozos (streaming) con la salida del comando.
import { spawn } from "node:child_process";
import { checkTools, commandFor, toolsPath, type ToolAction, type ToolId } from "@/lib/tools";

const TOOL_IDS: ToolId[] = ["yt-dlp", "ffmpeg"];
const ACTIONS: ToolAction[] = ["install", "update"];

// Una sola instalación a la vez (dos "brew" a la vez se pisan). Se guarda en globalThis
// para sobrevivir a las recargas de next dev, como la cola.
const lock = globalThis as unknown as { mixtapeToolBusy?: boolean };

export async function GET() {
  return Response.json(await checkTools());
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const toolId = TOOL_IDS.find((t) => t === body?.tool);
  const action = ACTIONS.find((a) => a === body?.action);
  if (!toolId || !action) return Response.json({ error: "Petición no válida." }, { status: 400 });
  if (lock.mixtapeToolBusy) return Response.json({ error: "Ya hay una instalación en marcha." }, { status: 409 });

  const report = await checkTools();
  const tool = report.tools.find((t) => t.id === toolId)!;
  const command = commandFor(tool, action, report.brew);
  if (!command) return Response.json({ error: "Esto hay que hacerlo a mano (mira el README)." }, { status: 422 });

  lock.mixtapeToolBusy = true;
  const [file, args] = command;
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(`$ ${path(file)} ${args.join(" ")}\n`));
      const child = spawn(file, args, {
        // HOMEBREW_NO_ENV_HINTS: menos ruido; NONINTERACTIVE: brew nunca se queda esperando una respuesta
        env: { ...process.env, PATH: toolsPath(), HOMEBREW_NO_ENV_HINTS: "1", NONINTERACTIVE: "1" },
      });
      const send = (chunk: Buffer) => controller.enqueue(encoder.encode(chunk.toString()));
      child.stdout.on("data", send);
      child.stderr.on("data", send);
      child.on("error", (error) => {
        lock.mixtapeToolBusy = false;
        controller.enqueue(encoder.encode(`\n✗ ${error.message}\n`));
        controller.close();
      });
      // Si cierras la pestaña, el comando sigue hasta el final: cortar a medias una instalación la rompería
      child.on("close", (code) => {
        lock.mixtapeToolBusy = false;
        controller.enqueue(encoder.encode(code === 0 ? "\n✓ listo\n" : `\n✗ terminó con error (${code})\n`));
        controller.close();
      });
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

// "/opt/homebrew/bin/brew" → "brew" (para mostrar)
function path(file: string): string {
  return file.split("/").pop() ?? file;
}
