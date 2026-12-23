// POST /api/covers → busca las portadas de una tanda de canciones que aún no la tienen.
// Responde { done, remaining }: el navegador lo repite hasta que no quede ninguna.
import { findMissingCovers, type CoverBatch } from "@/lib/covers";

export async function POST() {
  return Response.json((await findMissingCovers()) satisfies CoverBatch);
}
