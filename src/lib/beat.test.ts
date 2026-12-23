import { describe, expect, it } from "vitest";
import { createOnset, createRange } from "./beat";

// Bombo a "bpm" durante 10 s: cada golpe sube de golpe y se apaga; "base" es lo que suena siempre
function beats(bpm: number, fps: number, base: number, height: number): number {
  const onset = createOnset();
  let count = 0;
  for (let frame = 0; frame < fps * 10; frame++) {
    const phase = ((frame / fps) * bpm) / 60;
    if (onset(base + height * Math.exp(-(phase % 1) * 6), 1 / fps) > 0) count++;
  }
  return count;
}

describe("createOnset", () => {
  it("cuenta los golpes de un bombo, a 60 y a 120 fotogramas", () => {
    for (const fps of [60, 120]) {
      expect(Math.abs(beats(120, fps, 0.6, 0.3) - 20)).toBeLessThanOrEqual(1);
      expect(Math.abs(beats(90, fps, 0.6, 0.3) - 15)).toBeLessThanOrEqual(1);
    }
  });
  it("también en una canción muy comprimida", () => {
    expect(Math.abs(beats(120, 60, 0.75, 0.1) - 20)).toBeLessThanOrEqual(1);
  });
  it("sin golpes no inventa ninguno", () => {
    expect(beats(120, 60, 0.7, 0)).toBe(0);
    expect(beats(120, 60, 0.7, 0.01)).toBe(0);
  });
});

describe("createRange", () => {
  it("estira una energía que apenas se mueve", () => {
    const range = createRange();
    const out: number[] = [];
    for (let i = 0; i < 300; i++) out.push(range(0.78 + 0.07 * Math.sin(i / 8), 1 / 60));
    const last = out.slice(-100);
    expect(Math.min(...last)).toBeLessThan(0.1);
    expect(Math.max(...last)).toBeGreaterThan(0.9);
  });
  it("en silencio, 0", () => {
    expect(createRange()(0, 1 / 60)).toBe(0);
  });
});
