import { describe, expect, it } from "vitest";
import { pickPreview } from "./previewMatch";

const song = (trackName: string, artistName: string, seconds: number) => ({
  trackName,
  artistName,
  trackTimeMillis: seconds * 1000,
  previewUrl: `${trackName}/${artistName}/${seconds}`,
});
const songs = [
  song("Tití Me Preguntó", "Rockabye Baby!", 190),
  song("Tití Me Preguntó (Live)", "Bad Bunny", 250),
  song("Tití Me Preguntó", "Bad Bunny", 243.7),
];

describe("pickPreview", () => {
  it("salta versiones de otros artistas y directos", () => {
    expect(pickPreview(songs, { title: "Titi Me Pregunto", artist: "Bad Bunny", duration: 244 })).toBe(
      "Tití Me Preguntó/Bad Bunny/243.7",
    );
  });
  it("con otra duración es otra grabación", () => {
    expect(pickPreview(songs, { title: "Tití Me Preguntó", artist: "Bad Bunny", duration: 200 })).toBeNull();
  });
  it("sin avance disponible, nada", () => {
    expect(pickPreview([{ ...songs[2], previewUrl: undefined }], { title: "Tití Me Preguntó", artist: "Bad Bunny", duration: 244 })).toBeNull();
  });
});
