import { describe, expect, it } from "vitest";
import { moveInQueue, newQueue } from "./playQueue";
import { parsePosition, parseQueue, restoreQueue, serializePosition, serializeQueue } from "./savedPlayback";

const items = (ids: string) => [...ids].map((id) => ({ id }));
const ids = (list: { id: string }[]) => list.map((item) => item.id).join("");
const saved = (current: string) => parseQueue(serializeQueue(newQueue(items("cabd"), items("abcd"), true), current, "folder:3"))!;

describe("cola guardada", () => {
  it("vuelve igual que estaba", () => {
    const q = moveInQueue(newQueue(items("abc"), items("abc"), false), 2, 0);
    const back = restoreQueue(parseQueue(serializeQueue(q, "a", null))!, items("abc"));
    expect(back).toEqual({ queue: q, current: { id: "a" } });
  });
  it("conserva de dónde salió", () => {
    expect(saved("a").source).toBe("folder:3");
  });
  it("deja fuera las canciones borradas", () => {
    const back = restoreQueue(saved("a"), items("abd"))!;
    expect([ids(back.queue.queue), ids(back.queue.order), back.current.id]).toEqual(["abd", "abd", "a"]);
  });
  it("si se borró la que sonaba, toca la siguiente; si era la última, la primera", () => {
    expect(restoreQueue(saved("a"), items("bcd"))!.current.id).toBe("b");
    expect(restoreQueue(saved("d"), items("abc"))!.current.id).toBe("c");
  });
  it("sin ninguna canción, nada", () => {
    expect(restoreQueue(saved("a"), [])).toBeNull();
  });
  it("lo que no se entiende se ignora", () => {
    for (const json of [null, "", "{", "3", "[]", '{"queue":[1],"order":[],"listed":[],"currentId":"a"}', '{"queue":["a"]}'])
      expect(parseQueue(json)).toBeNull();
  });
});

describe("posición guardada", () => {
  it("solo vale para su canción", () => {
    expect(parsePosition(serializePosition("a", 42.5), "a")).toBe(42.5);
    expect(parsePosition(serializePosition("a", 42.5), "b")).toBe(0);
  });
  it("lo que no se entiende es el principio", () => {
    for (const json of [null, "{", '{"id":"a","seconds":"9"}', '{"id":"a","seconds":-1}']) expect(parsePosition(json, "a")).toBe(0);
  });
});
