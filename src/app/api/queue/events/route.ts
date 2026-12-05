// GET /api/queue/events → Server-Sent Events con el estado de la cola.
//
// La respuesta no termina: queda abierta y cada cambio se envía como un mensaje
// con el formato de SSE ("data: ...\n\n"). En el navegador se lee con `new EventSource(url)`.
import { queue } from "@/lib/queue";
import type { QueueJob } from "@/lib/types";

export async function GET(request: Request) {
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      const send = (jobs: QueueJob[]) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(jobs)}\n\n`));
      };

      send(queue.snapshot()); // estado inicial al conectarse
      queue.events.on("change", send);

      // Un comentario cada 25 s evita que algo corte la conexión por inactividad.
      const keepAlive = setInterval(() => controller.enqueue(encoder.encode(": ping\n\n")), 25_000);

      // Cuando el navegador cierra la pestaña o se desconecta, dejamos de escuchar.
      request.signal.addEventListener("abort", () => {
        queue.events.off("change", send);
        clearInterval(keepAlive);
        try {
          controller.close();
        } catch {
          // ya estaba cerrado
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
