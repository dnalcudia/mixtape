import { describe, expect, it } from "vitest";
import { levelGain } from "./playbackLevel";

describe("levelGain", () => {
  it("deja igual una canción que ya está a −14 LUFS", () => {
    expect(levelGain(-14)).toBe(1);
  });
  it("baja las fuertes", () => {
    expect(levelGain(-7)).toBeCloseTo(0.447, 3);
  });
  it("sube las suaves (antes no se podía)", () => {
    expect(levelGain(-23)).toBeCloseTo(2.818, 3); // +9 dB
  });
  it("no sube más de +12 dB", () => {
    expect(levelGain(-30)).toBeCloseTo(levelGain(-26), 10);
    expect(levelGain(-30)).toBeCloseTo(3.981, 3);
  });
});
