import { describe, expect, it } from "vitest";
import { dropIndex, mergeOrder, moveItem } from "./reorder";

describe("moveItem", () => {
  it("mueve hacia abajo, hacia arriba y no toca la lista original", () => {
    const list = ["a", "b", "c", "d"];
    expect(moveItem(list, 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(moveItem(list, 3, 0)).toEqual(["d", "a", "b", "c"]);
    expect(list).toEqual(["a", "b", "c", "d"]);
  });
});

describe("mergeOrder", () => {
  it("usa el orden pedido", () => {
    expect(mergeOrder(["a", "b", "c"], ["c", "a", "b"])).toEqual(["c", "a", "b"]);
  });

  it("ignora las que no están en la carpeta y conserva al final las que faltan en el pedido", () => {
    expect(mergeOrder(["a", "b", "nueva"], ["b", "borrada", "a", "b"])).toEqual(["b", "a", "nueva"]);
  });
});

describe("dropIndex", () => {
  const centers = [30, 90, 150, 210];
  it("cambia de sitio al cruzar el centro de otra fila", () => {
    expect(dropIndex(centers, 1, 90)).toBe(1);
    expect(dropIndex(centers, 1, 149)).toBe(1);
    expect(dropIndex(centers, 1, 151)).toBe(2);
    expect(dropIndex(centers, 1, 999)).toBe(3);
    expect(dropIndex(centers, 3, 20)).toBe(0);
  });

  it("llega al primer y al último sitio justo en su centro (la arrastrada no puede pasar de ahí)", () => {
    expect(dropIndex(centers, 2, 30)).toBe(0);
    expect(dropIndex(centers, 1, 210)).toBe(3);
  });
});
