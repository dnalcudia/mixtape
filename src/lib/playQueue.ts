// Pone al día la cola de reproducción cuando cambia la lista de la que salió (se mueve una canción, se ordena, entra o se
// quita alguna). La que suena no se interrumpe nunca. Sin efectos: devuelve listas nuevas.

type Item = { id: string };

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

// Con aleatorio se respeta la baraja que ya había: salen las quitadas y las nuevas van al final.
export function syncShuffled<T extends Item>(queue: T[], order: T[]): T[] {
  const fresh = new Map(order.map((item) => [item.id, item]));
  const kept = queue.flatMap((item) => fresh.get(item.id) ?? []);
  const known = new Set(kept.map((item) => item.id));
  return [...kept, ...order.filter((item) => !known.has(item.id))];
}
