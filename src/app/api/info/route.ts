// Route Handler: responde a GET /api/info?q=...&page=2&fuente=youtube (un enlace de YouTube o un texto para buscar)
// Es el "backend" de la vista previa: el navegador lo llama con fetch y recibe JSON.
import { fetchInfo, MAX_SEARCH_PAGES, YoutubeError } from "@/lib/youtube";
import type { ApiError, UrlInfo } from "@/lib/types";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const q = params.get("q");
  // Página de resultados (solo búsquedas): entero entre 1 y MAX_SEARCH_PAGES
  const page = Math.min(Math.max(Math.trunc(Number(params.get("page"))) || 1, 1), MAX_SEARCH_PAGES);

  // fuente=youtube: buscar directamente en los vídeos (sin pasar por YouTube Music). Cualquier otro valor se ignora.
  const source = params.get("fuente") === "youtube" ? "youtube" : undefined;

  if (!q) {
    return Response.json({ error: "Falta el parámetro q." } satisfies ApiError, { status: 400 });
  }

  try {
    const info = await fetchInfo(q, page, source);
    return Response.json(info satisfies UrlInfo);
  } catch (err) {
    if (err instanceof YoutubeError) {
      return Response.json({ error: err.message } satisfies ApiError, { status: 422 });
    }
    console.error(err);
    return Response.json({ error: "Error inesperado en el servidor." } satisfies ApiError, { status: 500 });
  }
}
