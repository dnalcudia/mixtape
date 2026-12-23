import { describe, expect, it } from "vitest";
import { createOwnedLookup } from "./owned";

const find = createOwnedLookup([
  { id: "a", title: "Tití Me Preguntó", artist: "Bad Bunny" },
  { id: "b", title: "El Farsante (Remix)", artist: "Ozuna, Romeo Santos" },
  { id: "c", title: "Hoy", artist: "Zion & Lennox" },
]);
const id = (title: string, artist: string, videoId = "x") => find({ id: videoId, title, artist })?.id ?? null;

describe("createOwnedLookup", () => {
  it("la misma por id, aunque le hayas cambiado el nombre", () => {
    expect(id("otro nombre", "otro", "a")).toBe("a");
  });
  it("la misma canción subida en otro sitio", () => {
    expect(id("TITI ME PREGUNTO", "Bad Bunny")).toBe("a");
    expect(id("Hoy (feat. Alguien)", "Lennox")).toBe("c");
  });
  it("un remix o un directo es otra canción", () => {
    expect(id("El Farsante", "Ozuna")).toBeNull();
    expect(id("Tití Me Preguntó (Live)", "Bad Bunny")).toBeNull();
  });
  it("mismo título de otro artista: no la tienes", () => {
    expect(id("Hoy", "Gloria Estefan")).toBeNull();
  });
});
