import { describe, expect, it } from "vitest";
import { syncOrder, syncShuffled } from "./playQueue";

const items = (ids: string) => [...ids].map((id) => ({ id }));
const ids = (list: { id: string }[]) => list.map((item) => item.id).join("");

describe("syncOrder", () => {
  it("sigue el orden nuevo de la lista", () => {
    expect(ids(syncOrder(items("abcd"), items("acdb"), "a"))).toBe("acdb");
  });
  it("si se quita la que suena, sigue por la que iba detrás", () => {
    expect(ids(syncOrder(items("abcd"), items("acd"), "b"))).toBe("abcd");
    expect(ids(syncOrder(items("abcd"), items("dca"), "b"))).toBe("dbca");
  });
  it("si se quitan la que suena y todas las siguientes, queda al final", () => {
    expect(ids(syncOrder(items("abc"), items("a"), "b"))).toBe("ab");
  });
  it("sin nada sonando, la lista tal cual", () => {
    expect(ids(syncOrder(items("ab"), items("ba"), null))).toBe("ba");
  });
});

describe("syncShuffled", () => {
  it("mover canciones no cambia la baraja", () => {
    expect(ids(syncShuffled(items("cabd"), items("dcba")))).toBe("cabd");
  });
  it("quita las que ya no están y añade las nuevas al final", () => {
    expect(ids(syncShuffled(items("cabd"), items("abce")))).toBe("cabe");
  });
  it("usa los datos nuevos de cada canción", () => {
    expect(syncShuffled([{ id: "a", title: "antes" }], [{ id: "a", title: "después" }])[0].title).toBe("después");
  });
});
