// Lo que se guarda en el navegador para seguir donde estabas al recargar: la cola (solo ids) y el segundo de la canción.
// Los títulos, el volumen o si la canción aún existe se le preguntan al servidor al volver: pueden haber cambiado.
// Van en dos claves porque la posición se guarda cada segundo y la cola, solo cuando cambia.
import type { PlayQueue } from "./playQueue";

export const QUEUE_KEY = "mixtape:queue";
export const POSITION_KEY = "mixtape:position";

export type SavedQueue = {
  queue: string[];
  order: string[];
  listed: string[];
  shuffled: boolean;
  edited: boolean;
  currentId: string;
  source: string | null;
};

const isIds = (value: unknown): value is string[] => Array.isArray(value) && value.every((id) => typeof id === "string");

function parse(json: string | null): Record<string, unknown> | null {
  try {
    const value = JSON.parse(json ?? "null");
    return typeof value === "object" ? value : null;
  } catch {
    return null;
  }
}

export function serializeQueue(q: PlayQueue<{ id: string }>, currentId: string, source: string | null): string {
  const ids = (items: { id: string }[]) => items.map((item) => item.id);
  const { listed, shuffled, edited } = q;
  return JSON.stringify({ queue: ids(q.queue), order: ids(q.order), listed, shuffled, edited, currentId, source } satisfies SavedQueue);
}

// null si no hay nada guardado o no se entiende (otra versión de la app, o tocado a mano)
export function parseQueue(json: string | null): SavedQueue | null {
  const { queue, order, listed, shuffled, edited, currentId, source } = parse(json) ?? {};
  if (!isIds(queue) || !isIds(order) || !isIds(listed) || typeof currentId !== "string") return null;
  return {
    queue,
    order,
    listed,
    shuffled: shuffled === true,
    edited: edited === true,
    currentId,
    source: typeof source === "string" ? source : null,
  };
}

// Vuelve a montar la cola con las canciones que siguen en la biblioteca. Si la que sonaba se borró, toca la que iba detrás.
export function restoreQueue<T extends { id: string }>(saved: SavedQueue, tracks: T[]): { queue: PlayQueue<T>; current: T } | null {
  const byId = new Map(tracks.map((track) => [track.id, track]));
  const existing = (ids: string[]) => ids.flatMap((id) => byId.get(id) ?? []);
  const queue = existing(saved.queue);
  const following = existing(saved.queue.slice(Math.max(0, saved.queue.indexOf(saved.currentId))));
  const current = following[0] ?? queue[0];
  if (!current) return null;
  const { listed, shuffled, edited } = saved;
  return { queue: { queue, order: existing(saved.order), listed, shuffled, edited }, current };
}

export function serializePosition(id: string, seconds: number): string {
  return JSON.stringify({ id, seconds });
}

// Segundo guardado, solo si es de esa canción
export function parsePosition(json: string | null, id: string): number {
  const saved = parse(json);
  return saved?.id === id && typeof saved.seconds === "number" && saved.seconds > 0 ? saved.seconds : 0;
}
