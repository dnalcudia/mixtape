// Route Handler: responde a GET /api/info?url=...
// Es el "backend" de la vista previa: el navegador lo llama con fetch y recibe JSON.
import { fetchInfo, YoutubeError } from "@/lib/youtube";
import type { ApiError, UrlInfo } from "@/lib/types";

export async function GET(request: Request) {
  const url = new URL(request.url).searchParams.get("url");

  if (!url) {
    return Response.json({ error: "Falta el parámetro url." } satisfies ApiError, { status: 400 });
  }

  try {
    const info = await fetchInfo(url);
    return Response.json(info satisfies UrlInfo);
  } catch (err) {
    if (err instanceof YoutubeError) {
      return Response.json({ error: err.message } satisfies ApiError, { status: 422 });
    }
    console.error(err);
    return Response.json({ error: "Error inesperado en el servidor." } satisfies ApiError, { status: 500 });
  }
}
