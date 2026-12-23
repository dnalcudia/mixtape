import { describe, expect, it } from "vitest";
import { libraryOrder, DEFAULT_SORT, parseSort, sortTracks } from "./sortTracks";

const t = (title: string, artist: string, duration: number | null) => ({ title, artist, duration });
const list = [
  t("Track 10", "Zoe", 200),
  t("ángel", "bad bunny", null),
  t("Track 2", "Álvaro", 90),
  t("Ñu", "Nas", 300),
];
const titles = (l: typeof list) => l.map((x) => x.title);

describe("sortTracks", () => {
  it("por título, sin importar acentos y con números naturales", () => {
    expect(titles(sortTracks(list, { key: "title", direction: "asc" }))).toEqual([
      "ángel",
      "Ñu",
      "Track 2",
      "Track 10",
    ]);
    expect(titles(sortTracks(list, { key: "title", direction: "desc" }))).toEqual([
      "Track 10",
      "Track 2",
      "Ñu",
      "ángel",
    ]);
  });
  it("por artista", () => {
    expect(sortTracks(list, { key: "artist", direction: "asc" }).map((x) => x.artist)).toEqual([
      "Álvaro",
      "bad bunny",
      "Nas",
      "Zoe",
    ]);
  });
  it("por duración, las desconocidas siempre al final", () => {
    expect(titles(sortTracks(list, { key: "duration", direction: "asc" }))).toEqual([
      "Track 2",
      "Track 10",
      "Ñu",
      "ángel",
    ]);
    expect(titles(sortTracks(list, { key: "duration", direction: "desc" }))).toEqual([
      "Ñu",
      "Track 10",
      "Track 2",
      "ángel",
    ]);
  });
  it("por orden de llegada, o al revés", () => {
    expect(sortTracks(list, DEFAULT_SORT)).toEqual(list);
    expect(sortTracks(list, { key: "added", direction: "desc" })).toEqual([...list].reverse());
  });
  it("no modifica la lista original", () => {
    const copy = [...list];
    sortTracks(list, { key: "title", direction: "asc" });
    expect(list).toEqual(copy);
  });
});

describe("parseSort", () => {
  it("lee lo guardado y rechaza lo raro", () => {
    expect(parseSort("title:desc")).toEqual({ key: "title", direction: "desc" });
    expect(parseSort(null)).toEqual(DEFAULT_SORT);
    expect(parseSort("hack:asc")).toEqual(DEFAULT_SORT);
    expect(parseSort("title:up")).toEqual(DEFAULT_SORT);
  });
});

describe("sortTracks por tono", () => {
  const t = (title: string, musicalKey: string | null) => ({ title, artist: "", duration: 1, musicalKey });
  const list = [t("a", "9A"), t("b", null), t("c", "1B"), t("d", "1A")];

  it("sigue la rueda y deja al final las que no tienen tonalidad", () => {
    expect(sortTracks(list, { key: "key", direction: "asc" }).map((x) => x.title)).toEqual(["d", "c", "a", "b"]);
    expect(sortTracks(list, { key: "key", direction: "desc" }).map((x) => x.title)).toEqual(["a", "c", "d", "b"]);
  });

  it("se puede guardar y leer", () => {
    expect(parseSort("key:desc")).toEqual({ key: "key", direction: "desc" });
  });
});

describe("libraryOrder: toda la biblioteca como se ve en ella", () => {
  const track = (id: string, title: string) => ({ id, title, artist: "", duration: 1 });
  const tracks = [track("1", "d"), track("2", "c"), track("3", "b"), track("4", "a")];
  const folders = [{ trackIds: ["3", "1"] }, { trackIds: ["2", "3", "borrada"] }];
  const ids = (sort: Parameters<typeof libraryOrder>[2]) => libraryOrder(tracks, folders, sort).map((t) => t.id);

  it("carpeta a carpeta en su orden, las sueltas al final y sin repetir", () => {
    expect(ids({ key: "added", direction: "asc" })).toEqual(["3", "1", "2", "4"]);
  });

  it("aplica el orden elegido dentro de cada carpeta", () => {
    expect(ids({ key: "title", direction: "desc" })).toEqual(["1", "3", "2", "4"]);
  });
});
