// Orden manual de una carpeta. Funciones puras, con tests.

// Lista nueva con el elemento de `from` colocado en la posición `to`.
export function moveItem<T>(items: T[], from: number, to: number): T[] {
  const result = [...items];
  const [item] = result.splice(from, 1);
  result.splice(to, 0, item);
  return result;
}

// Aplica el orden que pide el navegador a lo que hay de verdad en la carpeta. Pueden no coincidir (se añadió o se quitó
// algo en otra pestaña, o acabó una descarga): los ids que ya no están se ignoran y los que faltan van al final,
// en el orden que tenían. Así nunca se pierde ni se cuela una canción.
export function mergeOrder(current: string[], wanted: string[]): string[] {
  const existing = new Set(current);
  return [...new Set([...wanted.filter((id) => existing.has(id)), ...current])];
}

// ¿A qué posición va la fila arrastrada? `centers` son los centros de todas las filas antes de mover nada y `y`, el centro
// de la arrastrada ahora: adelanta a cada fila cuyo centro ha alcanzado. Alcanzar basta (≤, ≥): la arrastrada no puede
// pasar del centro de la primera ni de la última, y si no, nunca llegaría a esos sitios.
export function dropIndex(centers: number[], from: number, y: number): number {
  const before = centers.filter((center, i) => i < from && y <= center).length;
  const after = centers.filter((center, i) => i > from && y >= center).length;
  return from - before + after;
}
