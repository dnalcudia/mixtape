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
