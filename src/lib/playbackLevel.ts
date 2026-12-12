// Igualado de volumen al reproducir: todas las canciones a −14 LUFS, como al exportar.
//
// LUFS mide el volumen como lo percibe el oído. Si una canción mide −23 LUFS, le faltan 9 dB para llegar
// a −14; en ganancia (multiplicar la onda) eso es 10^(9/20) ≈ 2,8. Si mide −7, sobra 7 dB → ×0,45.
//
// Antes se usaba audio.volume, que no puede pasar de 1: solo bajaba las fuertes, nunca subía las suaves.
// Ahora va en un GainNode de Web Audio, que sí admite valores mayores que 1 (ver PlayerProvider).

export const TARGET_LUFS = -14;
// Como mucho se sube +12 dB: una grabación muy floja subida más sonaría sobre todo a ruido de fondo
export const MAX_BOOST_DB = 12;

export function levelGain(loudness: number): number {
  const db = Math.min(MAX_BOOST_DB, TARGET_LUFS - loudness);
  return 10 ** (db / 20);
}
