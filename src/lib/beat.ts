// Seguir el ritmo de una canción a partir de la energía de una banda de frecuencias (0–1) en cada fotograma.
// Funciones puras, con tests; las usan las ondas de fondo (Waves.tsx). El tiempo va en segundos: así da igual que la
// pantalla vaya a 60 o a 120 fotogramas.

// Parte del camino que recorre en dt algo que tarda "tau" segundos en acercarse a su destino
export const approach = (dt: number, tau: number) => 1 - Math.exp(-dt / tau);

// La música actual está muy comprimida: su energía apenas se mueve, p. ej. entre 0,70 y 0,85. Esto estira ese tramo a 0–1
// con el mínimo y el máximo recientes, para que se note la diferencia entre golpe y golpe.
export function createRange() {
  let min = 1;
  let max = 0;
  return (value: number, dt: number): number => {
    min = Math.min(value, min + (value - min) * approach(dt, 4));
    max = Math.max(value, max + (value - max) * approach(dt, 4));
    return max < 0.05 ? 0 : (value - min) / Math.max(max - min, 0.08); // 0,08: el ruido casi plano no se amplía
  };
}

// Detecta golpes: la energía sube de repente por encima de su media de las últimas décimas.
// Se compara con los golpes recientes, así vale igual para una canción suave que para una fuerte.
// Devuelve la fuerza del golpe (0–1), o 0 si en este fotograma no hay.
export function createOnset({ floor = 0.04, gap = 0.2 }: { floor?: number; gap?: number } = {}) {
  let average: number | null = null;
  let strongest = 0;
  let since = gap; // segundos desde el último
  let ready = true; // tiene que bajar antes de contar otro
  return (value: number, dt: number): number => {
    average ??= value;
    const jump = value - average;
    average += jump * approach(dt, 0.15);
    strongest = Math.max(jump, strongest * Math.exp(-dt / 3));
    since += dt;
    if (jump < strongest * 0.2) ready = true;
    if (!ready || since < gap || jump < Math.max(floor, strongest * 0.35)) return 0;
    ready = false;
    since = 0;
    return Math.min(1, jump / Math.max(strongest, floor));
  };
}
