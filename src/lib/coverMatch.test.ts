import { describe, expect, it } from "vitest";
import { comparable, coverUrl, dominantHue, pickCover } from "./coverMatch";

const song = (id: string, title: string, artists: string, cover?: string) => ({ id, title, artists, duration: 1, cover });

describe("pickCover", () => {
  const track = { id: "video", title: "Hoy (feat. Bad Bunny)", artist: "Ñengo Flow, Bad Bunny" };

  it("con el mismo título y artista, aunque se escriban distinto", () => {
    expect(pickCover([song("x", "Otra", "Ñengo Flow", "no"), song("y", "HOY", "Nengo Flow & Bad Bunny", "si")], track)).toBe("si");
  });

  it("prefiere la de la propia canción", () => {
    expect(pickCover([song("y", "Hoy", "Ñengo Flow", "otra"), song("video", "Hoy", "Ñengo Flow", "suya")], track)).toBe("suya");
  });

  it("ninguna si no encaja el artista o el título es solo un trozo de otra palabra", () => {
    expect(pickCover([song("y", "Hoy", "Otro", "no")], track)).toBeNull();
    expect(pickCover([song("y", "One More Night", "BTS", "no")], { id: "v", title: "ON", artist: "BTS" })).toBeNull();
    expect(pickCover([song("y", "Hoy", "Ñengo Flow")], track)).toBeNull();
  });
});

describe("comparable", () => {
  it("quita a los invitados, con o sin paréntesis", () => {
    expect(comparable("All The Parties ft. Chief Keef")).toBe("all the parties");
    expect(comparable("Hoy (feat. Bad Bunny)")).toBe("hoy");
    expect(comparable("Left Alone")).toBe("left alone");
  });

  it("si todo va entre paréntesis, no se queda vacío; el japonés se compara bien", () => {
    expect(comparable("(Intro)")).toBe("intro");
    // normalize quita también el dakuten (ド → ト), pero lo hace en los dos lados de la comparación
    expect(comparable("真夜中のドア〜stay with me")).toBe(comparable("真夜中のドア stay with me"));
  });
});

describe("coverUrl", () => {
  it("cambia el tamaño", () => {
    expect(coverUrl("https://lh3.googleusercontent.com/abc-_1=w120-h120-l90-rj", 544)).toBe(
      "https://lh3.googleusercontent.com/abc-_1=w544-h544-l90-rj",
    );
  });

  it("solo acepta servidores de imágenes de Google", () => {
    for (const url of ["http://lh3.googleusercontent.com/a", "https://malo.com/googleusercontent.com", "https://xgoogleusercontent.com/a", "nada"])
      expect(coverUrl(url, 544)).toBeNull();
  });
});

describe("dominantHue", () => {
  const image = (...colors: number[][]) => Uint8Array.from(colors.flat());
  it("el tono que más pesa", () => {
    expect(dominantHue(image([220, 30, 30], [220, 40, 30], [30, 60, 220]))).toBeLessThan(15);
    expect(dominantHue(image([30, 30, 220]))).toBeGreaterThan(230);
  });
  it("null en blanco y negro o sin píxeles", () => {
    expect(dominantHue(image([0, 0, 0], [128, 128, 128], [255, 255, 255]))).toBeNull();
    expect(dominantHue(image())).toBeNull();
  });
});
