import { describe, expect, it } from "vitest";
import {
  dropFromQueue,
  followList,
  moveInQueue,
  newQueue,
  queueNext,
  removeFromQueue,
  syncKeepingOrder,
  syncOrder,
} from "./playQueue";

const items = (ids: string) => [...ids].map((id) => ({ id }));
const ids = (list: { id: string }[]) => list.map((item) => item.id).join("");
const plain = (list: string) => newQueue(items(list), items(list), false);
const shuffled = (queue: string, order: string) => newQueue(items(queue), items(order), true);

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

describe("syncKeepingOrder", () => {
  const sync = (queue: string, listed: string, list: string, current: string | null = null) =>
    ids(syncKeepingOrder(items(queue), [...listed], items(list), current));
  it("mover canciones en la lista no cambia el orden de la cola", () => {
    expect(sync("cabd", "abcd", "dcba")).toBe("cabd");
  });
  it("quita las que ya no están y añade las nuevas al final", () => {
    expect(sync("cabd", "abcd", "abce")).toBe("cabe");
  });
  it("la que suena se queda aunque salga de la lista", () => {
    expect(sync("cabd", "abcd", "acd", "b")).toBe("cabd");
  });
  it("no se lleva las que no eran de la lista", () => {
    expect(sync("axb", "ab", "ab")).toBe("axb");
  });
  it("no devuelve las que se quitaron a mano", () => {
    expect(sync("ac", "abc", "abcd")).toBe("acd");
  });
  it("usa los datos nuevos de cada canción", () => {
    expect(syncKeepingOrder([{ id: "a", title: "antes" }], ["a"], [{ id: "a", title: "después" }], null)[0].title).toBe("después");
  });
});

describe("followList", () => {
  it("sin tocar, la cola sigue el orden de la lista", () => {
    expect(ids(followList(plain("abcd"), items("dbca"), "b").queue)).toBe("dbca");
  });
  it("con aleatorio cambia el orden de la lista, no la baraja", () => {
    const q = followList(shuffled("cab", "abc"), items("bcad"), "c");
    expect([ids(q.queue), ids(q.order)]).toEqual(["cabd", "bcad"]);
  });
  it("tocada a mano, conserva su orden y sus cambios", () => {
    let q = removeFromQueue(queueNext(moveInQueue(plain("abcd"), 3, 1), { id: "x" }, "a"), "b"); // axdc
    expect(ids(q.queue)).toBe("axdc");
    q = followList(q, items("abcd"), "a"); // volver a la carpeta sin cambios no deshace nada
    expect(ids(q.queue)).toBe("axdc");
    q = followList(q, items("cabe"), "a"); // se quita d y entra e
    expect(ids(q.queue)).toBe("axce");
  });
  it("la que salió de la lista mientras sonaba se va de la cola cuando deja de sonar", () => {
    const edited = moveInQueue(plain("abcd"), 3, 2); // abdc
    const playing = followList(edited, items("acd"), "b");
    expect(ids(playing.queue)).toBe("abdc");
    expect(ids(followList(playing, items("acd"), "d").queue)).toBe("adc");
  });
});

describe("cambios a mano", () => {
  it("mover: sin aleatorio, el orden nuevo es el de la cola", () => {
    const q = moveInQueue(plain("abcd"), 1, 3);
    expect([ids(q.queue), ids(q.order)]).toEqual(["acdb", "acdb"]);
  });
  it("mover con aleatorio no toca el orden de la lista", () => {
    const q = moveInQueue(shuffled("cab", "abc"), 0, 2);
    expect([ids(q.queue), ids(q.order)]).toEqual(["abc", "abc"]);
    expect(q.edited).toBe(false);
  });
  it("quitar: sale de la cola y del orden de la lista", () => {
    const q = removeFromQueue(shuffled("cab", "abc"), "a");
    expect([ids(q.queue), ids(q.order)]).toEqual(["cb", "bc"]);
  });
  it("borrar de la biblioteca no cuenta como cambio a mano", () => {
    expect(dropFromQueue(plain("abc"), "b").edited).toBe(false);
  });
  it("a continuación: justo detrás de la que suena, también con aleatorio", () => {
    expect(ids(queueNext(plain("abc"), { id: "x" }, "b").queue)).toBe("abxc");
    const q = queueNext(shuffled("cab", "abc"), { id: "x" }, "a");
    expect([ids(q.queue), ids(q.order)]).toEqual(["caxb", "axbc"]);
  });
  it("a continuación: si ya estaba, se mueve (esté antes o después)", () => {
    expect(ids(queueNext(plain("abcd"), { id: "d" }, "b").queue)).toBe("abdc");
    expect(ids(queueNext(plain("abcd"), { id: "a" }, "c").queue)).toBe("bcad");
  });
  it("a continuación con la que suena no hace nada", () => {
    expect(ids(queueNext(plain("abc"), { id: "b" }, "b").queue)).toBe("abc");
  });
});
