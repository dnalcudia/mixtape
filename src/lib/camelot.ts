// Rueda de Camelot: la forma que usan los DJ para saber qué canciones combinan entre sí.
//
// Cada tonalidad recibe un número del 1 al 12 (como las horas de un reloj) y una letra:
// A = menor, B = mayor. La menor = 8A, do mayor = 8B. Moverse una "hora" en el reloj es pasar a la
// tonalidad vecina en el círculo de quintas (comparten 6 de sus 7 notas), por eso suenan bien seguidas.
//
// Combinan bien: el mismo código, ±1 con la misma letra (8A → 7A / 9A) y el mismo número con la otra
// letra (8A → 8B, la relativa mayor/menor). Sin efectos, sin dependencias: se usa en servidor y navegador.

import type { Locale } from "../i18n/locale";

export type Camelot = { number: number; letter: "A" | "B" };

// Nombre de nota → clase de altura (do = 0, do# = 1 … si = 11). Essentia usa sostenidos y bemoles.
const PITCH: Record<string, number> = {
  C: 0, "C#": 1, Db: 1, D: 2, "D#": 3, Eb: 3, E: 4, F: 5, "F#": 6, Gb: 6,
  G: 7, "G#": 8, Ab: 8, A: 9, "A#": 10, Bb: 10, B: 11,
};

// "A" + "minor" → "8A". null si la nota o el modo no se reconocen.
//
// Cada quinta (7 semitonos) es una hora del reloj: por eso se multiplica por 7. Do mayor cae en las 8.
// Una tonalidad menor comparte número con su relativa mayor, que está 3 semitonos por encima (la menor → do).
export function toCamelot(key: string, scale: string): string | null {
  const pitch = PITCH[key];
  if (pitch === undefined || (scale !== "major" && scale !== "minor")) return null;
  const major = scale === "major" ? pitch : (pitch + 3) % 12;
  const number = ((major * 7 + 7) % 12) + 1;
  return `${number}${scale === "major" ? "B" : "A"}`;
}

// "8A" → { number: 8, letter: "A" }. Valida: cualquier otra cosa → null.
export function parseCamelot(code: string | null | undefined): Camelot | null {
  const match = /^(1[0-2]|[1-9])([AB])$/.exec(code ?? "");
  return match ? { number: Number(match[1]), letter: match[2] as "A" | "B" } : null;
}

// Nombres de las notas en cada idioma (de do a si). En japonés se usa el sistema tradicional:
// ハ ニ ホ ヘ ト イ ロ = do re mi fa sol la si; 嬰 = sostenido, 変 = bemol; 長調 = mayor, 短調 = menor.
const KEY_NAMES: Record<Locale, { notes: string[]; name: (note: string, major: boolean) => string }> = {
  es: {
    notes: ["do", "do♯", "re", "mi♭", "mi", "fa", "fa♯", "sol", "la♭", "la", "si♭", "si"],
    name: (note, major) => `${note} ${major ? "mayor" : "menor"}`,
  },
  en: {
    notes: ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"],
    name: (note, major) => `${note} ${major ? "major" : "minor"}`,
  },
  ja: {
    notes: ["ハ", "嬰ハ", "ニ", "変ホ", "ホ", "ヘ", "嬰ヘ", "ト", "変イ", "イ", "変ロ", "ロ"],
    name: (note, major) => `${note}${major ? "長調" : "短調"}`,
  },
};

// "8A" → "la menor" / "A minor" / "イ短調" (para el detalle al pasar el ratón)
export function keyName(code: string, locale: Locale = "es"): string {
  const c = parseCamelot(code);
  if (!c) return "";
  const { notes, name } = KEY_NAMES[locale];
  // Deshace la cuenta de toCamelot: de la hora a la nota de la tonalidad mayor (×7 es su propia inversa en 12)
  const major = (((c.number - 8 + 12) % 12) * 7) % 12;
  return c.letter === "B" ? name(notes[major], true) : name(notes[(major + 9) % 12], false);
}

// Cuántos "pasos" hay entre dos tonalidades: 0 = la misma, 1 = combinan, 2 o más = se nota el salto.
// En el reloj se va por el camino corto (12 → 1 es un paso) y cambiar de letra cuesta uno más.
export function keyDistance(a: string, b: string): number {
  const x = parseCamelot(a);
  const y = parseCamelot(b);
  if (!x || !y) return Infinity;
  const diff = Math.abs(x.number - y.number);
  return Math.min(diff, 12 - diff) + (x.letter === y.letter ? 0 : 1);
}

export function compatible(a: string, b: string): boolean {
  return keyDistance(a, b) <= 1;
}

// Posición en la rueda para ordenar la columna "tono": 1A, 1B, 2A, 2B…
export function camelotRank(code: string | null | undefined): number | null {
  const c = parseCamelot(code);
  return c ? c.number * 2 + (c.letter === "B" ? 1 : 0) : null;
}

// ── Orden armónico ──────────────────────────────────────────────────────

export type Harmonic = { musicalKey: string | null; bpm: number | null };

// Diferencia de tempo, contando que 70 y 140 BPM se mezclan bien (uno va al doble que el otro)
function bpmGap(a: number | null, b: number | null): number {
  if (!a || !b) return 0;
  return Math.min(Math.abs(a - b), Math.abs(a * 2 - b), Math.abs(a - b * 2));
}

// Coste de pasar de una canción a otra. Manda la tonalidad; el BPM solo desempata:
// como mucho suma 0.9, así nunca compensa un salto de tonalidad por un tempo parecido.
function cost(a: Harmonic, b: Harmonic): number {
  return keyDistance(a.musicalKey!, b.musicalKey!) + (Math.min(bpmGap(a.bpm, b.bpm), 40) / 40) * 0.9;
}

// A partir de aquí se trabaja con índices (0…n-1) y una tabla con el coste de cada par, calculada una vez:
// los recorridos consultan millones de pares y leer de la tabla es mucho más rápido que recalcular.
type Costs = Float64Array; // costs[i * n + j]

function pathCost(path: number[], costs: Costs, n: number): number {
  let total = 0;
  for (let i = 1; i < path.length; i++) total += costs[path[i - 1] * n + path[i]];
  return total;
}

// Recorrido "voraz": desde una canción, siempre a la más compatible de las que quedan.
function greedyFrom(start: number, costs: Costs, n: number): number[] {
  const used = new Uint8Array(n);
  const path = [start];
  used[start] = 1;
  for (let step = 1; step < n; step++) {
    const last = path[path.length - 1];
    let best = -1;
    for (let j = 0; j < n; j++) {
      if (!used[j] && (best === -1 || costs[last * n + j] < costs[last * n + best])) best = j;
    }
    path.push(best);
    used[best] = 1;
  }
  return path;
}

// 2-opt: si dar la vuelta a un tramo deja sus dos extremos mejor cosidos, se le da la vuelta.
// Se repite hasta que ningún cambio mejora (o se agotan las pasadas).
function twoOpt(path: number[], costs: Costs, n: number): number[] {
  const p = [...path];
  const c = (a: number, b: number) => costs[p[a] * n + p[b]];
  for (let pass = 0, improved = true; improved && pass < 20; pass++) {
    improved = false;
    for (let i = 0; i < n - 2; i++) {
      for (let j = i + 2; j < n; j++) {
        // Tramo p[i+1..j]: antes p[i]→p[i+1] y p[j]→p[j+1]; después p[i]→p[j] y p[i+1]→p[j+1]
        const before = c(i, i + 1) + (j + 1 < n ? c(j, j + 1) : 0);
        const after = c(i, j) + (j + 1 < n ? c(i + 1, j + 1) : 0);
        if (after < before - 1e-9) {
          p.splice(i + 1, j - i, ...p.slice(i + 1, j + 1).reverse());
          improved = true;
        }
      }
    }
  }
  return p;
}

// Ordena para que cada canción combine con la siguiente. Las que no tienen tonalidad van al final,
// en su orden. Encontrar el orden perfecto es el "problema del viajante" (imposible de resolver rápido
// con cientos de canciones), así que se busca uno muy bueno: varios recorridos voraces, el mejor, y 2-opt.
export function harmonicOrder<T extends Harmonic>(tracks: T[]): T[] {
  const keyed = tracks.filter((t) => parseCamelot(t.musicalKey));
  const rest = tracks.filter((t) => !parseCamelot(t.musicalKey));
  const n = keyed.length;
  if (n < 3) return [...keyed, ...rest];

  const costs: Costs = new Float64Array(n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) costs[i * n + j] = cost(keyed[i], keyed[j]);

  // Como mucho 40 puntos de partida, repartidos por la lista: con 500 canciones sigue siendo instantáneo
  const step = Math.max(1, Math.floor(n / 40));
  let best: number[] = [];
  let bestCost = Infinity;
  for (let start = 0; start < n; start += step) {
    const candidate = greedyFrom(start, costs, n);
    const c = pathCost(candidate, costs, n);
    if (c < bestCost) [best, bestCost] = [candidate, c];
  }
  return [...twoOpt(best, costs, n).map((i) => keyed[i]), ...rest];
}

// ── Orden "por la rueda" ────────────────────────────────────────────────

// La rueda en zigzag: 1A 1B 2B 2A 3A 3B 4B 4A … 12B 12A (y de 12A se vuelve a 1A).
// Cada paso es compatible: o cambia la letra (misma hora) o avanza una hora con la misma letra.
const WHEEL_PATH: string[] = Array.from({ length: 12 }, (_, i) => {
  const n = i + 1;
  return n % 2 ? [`${n}A`, `${n}B`] : [`${n}B`, `${n}A`];
}).flat();

// Recorre la rueda hora a hora, en el sentido del reloj: la tonalidad va cambiando poco a poco
// en vez de quedarse mucho rato en la misma (lo que tiende a hacer harmonicOrder).
// - Se empieza justo después del hueco más grande (las horas sin canciones), así los saltos quedan
//   fuera del recorrido: se prueban las 24 salidas y gana la que más cambios compatibles deja.
// - Dentro de cada tonalidad, por BPM en "serpiente": una sube y la siguiente baja, así el tempo
//   también enlaza al pasar de una tonalidad a otra.
// Las que no tienen tonalidad van al final, en su orden.
export function wheelOrder<T extends Harmonic>(tracks: T[]): T[] {
  const rest = tracks.filter((t) => !parseCamelot(t.musicalKey));
  const slots = WHEEL_PATH.map((code) => tracks.filter((t) => t.musicalKey === code));

  let best: T[] = [];
  let bestScore = -1;
  for (let start = 0; start < WHEEL_PATH.length; start++) {
    const path: T[] = [];
    let rising = true;
    for (let i = 0; i < WHEEL_PATH.length; i++) {
      const slot = slots[(start + i) % WHEEL_PATH.length];
      if (!slot.length) continue;
      const byBpm = [...slot].sort((a, b) => ((a.bpm ?? 0) - (b.bpm ?? 0)) * (rising ? 1 : -1));
      path.push(...byBpm);
      rising = !rising;
    }
    const score = compatibleTransitions(path).compatible;
    if (score > bestScore) [best, bestScore] = [path, score];
  }
  return [...best, ...rest];
}

// Cuántos cambios de canción a canción son entre tonalidades compatibles (para "14 de 15 cambios…")
export function compatibleTransitions(tracks: Harmonic[]): { compatible: number; total: number } {
  let ok = 0;
  let total = 0;
  for (let i = 1; i < tracks.length; i++) {
    const [a, b] = [tracks[i - 1].musicalKey, tracks[i].musicalKey];
    if (!parseCamelot(a) || !parseCamelot(b)) continue;
    total++;
    if (compatible(a!, b!)) ok++;
  }
  return { compatible: ok, total };
}
