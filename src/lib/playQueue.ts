// La cola de reproducción: seguir a la lista de la que salió, y los cambios hechos a mano (mover, quitar, "a continuación").
// La que suena no se interrumpe nunca. Sin efectos: cada función devuelve una cola nueva.
import { moveItem } from "./reorder";

type Item = { id: string };

export type PlayQueue<T extends Item> = {
  queue: T[]; // en el orden en que van a sonar
  order: T[]; // las mismas, en el orden al que se vuelve al quitar el aleatorio
  // Ids que tenía la lista de origen la última vez que se miró. Comparando con ella se sabe qué ha cambiado en la lista y qué
  // ha cambiado a mano: una canción quitada de la cola no vuelve a entrar, y una añadida a mano no se va.
  listed: string[];
  shuffled: boolean;
  edited: boolean; // tocada a mano: conserva su orden aunque se reordene la lista
};

const idsOf = (items: Item[]) => items.map((item) => item.id);

export function newQueue<T extends Item>(queue: T[], order: T[], shuffled: boolean): PlayQueue<T> {
  return { queue, order, listed: idsOf(order), shuffled, edited: false };
}

// Orden de la lista. Si la que suena ya no está en ella, se queda en el hueco donde estaba para poder seguir desde ahí.
export function syncOrder<T extends Item>(order: T[], list: T[], currentId: string | null): T[] {
  const at = order.findIndex((item) => item.id === currentId);
  if (at < 0 || list.some((item) => item.id === currentId)) return list;
  const positions = new Map(list.map((item, i) => [item.id, i]));
  // Justo antes de la primera que iba detrás de ella y sigue en la lista; si no queda ninguna, al final
  const following = order.slice(at + 1).find((item) => positions.has(item.id));
  const place = following ? positions.get(following.id)! : list.length;
  return [...list.slice(0, place), order[at], ...list.slice(place)];
}

// Con aleatorio o cambios a mano se respeta el orden que ya había: salen las quitadas de la lista y las nuevas van al final.
export function syncKeepingOrder<T extends Item>(items: T[], listed: string[], list: T[], currentId: string | null): T[] {
  const before = new Set(listed);
  const fresh = new Map(list.map((item) => [item.id, item]));
  const kept = items.flatMap((item) => fresh.get(item.id) ?? (before.has(item.id) && item.id !== currentId ? [] : item));
  const known = new Set(idsOf(kept));
  return [...kept, ...list.filter((item) => !before.has(item.id) && !known.has(item.id))];
}

// La lista de la que salió la cola cambió (se movió una canción, se ordenó, entró o se quitó alguna)
export function followList<T extends Item>(q: PlayQueue<T>, list: T[], currentId: string | null): PlayQueue<T> {
  const keepOrder = (items: T[]) => syncKeepingOrder(items, q.listed, list, currentId);
  const order = q.edited ? keepOrder(q.order) : syncOrder(q.order, list, currentId);
  // Si la que suena salió de la lista, se recuerda que era de ella: cuando deje de sonar, saldrá también de la cola
  const leaving = q.listed.filter((id) => id === currentId && !list.some((item) => item.id === id));
  return { ...q, order, queue: q.shuffled ? keepOrder(q.queue) : order, listed: [...idsOf(list), ...leaving] };
}

// ── Cambios a mano ──

export function moveInQueue<T extends Item>(q: PlayQueue<T>, from: number, to: number): PlayQueue<T> {
  const queue = moveItem(q.queue, from, to);
  // Con aleatorio solo cambia la baraja: al quitarlo se vuelve al orden de la lista
  return q.shuffled ? { ...q, queue } : { ...q, queue, order: queue, edited: true };
}

// Una canción borrada de la biblioteca
export function dropFromQueue<T extends Item>(q: PlayQueue<T>, id: string): PlayQueue<T> {
  const others = (items: T[]) => items.filter((item) => item.id !== id);
  return { ...q, queue: others(q.queue), order: others(q.order) };
}

export function removeFromQueue<T extends Item>(q: PlayQueue<T>, id: string): PlayQueue<T> {
  return { ...dropFromQueue(q, id), edited: true };
}

// Justo detrás de la que suena. Si ya estaba en la cola se mueve: una canción nunca está dos veces.
export function queueNext<T extends Item>(q: PlayQueue<T>, item: T, currentId: string | null): PlayQueue<T> {
  if (item.id === currentId) return q;
  const { queue, order } = dropFromQueue(q, item.id);
  const place = (items: T[]) => {
    const at = items.findIndex((other) => other.id === currentId) + 1;
    return [...items.slice(0, at), item, ...items.slice(at)];
  };
  return { ...q, queue: place(queue), order: place(order), edited: true };
}
