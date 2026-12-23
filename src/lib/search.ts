// Búsqueda de la biblioteca y de exportar.

// "Ráuw" → "rauw": sin acentos ni mayúsculas, para buscar sin preocuparse por eso.
// NFD separa cada letra de su acento ("á" → "a" + "´") y \p{M} quita esas marcas; así "ñ" también queda en "n".
export function normalize(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

// Cada palabra de la búsqueda tiene que aparecer, en cualquier orden y posición:
// "cancion nandu" encuentra "Canción del Ñandú" aunque haya un "del" en medio,
// y "zoe zebra" encuentra "Zebra" de Zoe.
export function matchesQuery(text: string, query: string): boolean {
  const haystack = normalize(text);
  return normalize(query)
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word));
}

// ¿Cuántas letras hay que cambiar, añadir, quitar o intercambiar con la de al lado para pasar de una palabra a otra?
// (distancia de Damerau-Levenshtein). Se va llenando fila a fila una tabla con el coste de cada par de comienzos.
export function editDistance(a: string, b: string): number {
  let [before, row]: number[][] = [[], Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      const change = a[i - 1] === b[j - 1] ? 0 : 1;
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + change);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1);
    }
    [before, row] = [row, next];
  }
  return row[b.length];
}

// Erratas que se perdonan según lo larga que es la palabra: en una corta, un cambio ya es otra palabra ("sol", "sal")
const allowedTypos = (word: string) => (word.length < 4 ? 0 : word.length < 8 ? 1 : 2);

// También vale el comienzo de la palabra: mientras escribes "camser…" ya aparece Canserbero
const typos = (word: string, other: string) =>
  Math.min(editDistance(word, other), editDistance(word, other.slice(0, word.length)));

// Como matchesQuery, pero perdonando erratas: "bad buny" encuentra "Bad Bunny".
export function matchesLoosely(text: string, query: string): boolean {
  const haystack = normalize(text);
  const words = haystack.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return normalize(query)
    .split(/\s+/)
    .filter(Boolean)
    .every(
      (word) => haystack.includes(word) || words.some((other) => typos(word, other) <= allowedTypos(word)),
    );
}

// Los que encajan con la búsqueda. Las erratas solo se perdonan si, escrita tal cual, no encuentra nada:
// así una búsqueda bien escrita no se llena de parecidos.
export function filterByQuery<T>(items: T[], text: (item: T) => string, query: string): T[] {
  const exact = items.filter((item) => matchesQuery(text(item), query));
  return exact.length > 0 ? exact : items.filter((item) => matchesLoosely(text(item), query));
}
