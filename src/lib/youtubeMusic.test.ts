import { describe, expect, it } from "vitest";
import { MAX_MUSIC_RESULTS, parseMusicResponse, relevantSongs, type MusicSong } from "./youtubeMusic";

// Un resultado con la forma que devuelve YouTube Music (recortada a lo que se lee)
function item(videoId: string, title: string, details: string) {
  const column = (text: string) => ({ musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text }] } } });
  return {
    musicResponsiveListItemRenderer: { playlistItemData: { videoId }, flexColumns: [column(title), column(details)] },
  };
}
const response = {
  contents: {
    tabbedSearchResultsRenderer: {
      tabs: [
        {
          content: {
            sectionListRenderer: {
              contents: [
                {
                  musicShelfRenderer: {
                    contents: [
                      item("juRFjpB5Ppg", "Tití Me Preguntó", "Bad Bunny • Un Verano Sin Ti • 4:04 • 1.9B plays"),
                      item("hYPYslGNZ28", "Gatita", "Bellakath • Gatita • 2:41"),
                      item("IDQXgtOlb60", "Tití Me Preguntó (Instrumental Karaoke Version)", "ZZang • Vol.283 • 4:02"),
                      item("long_mix123", "Mix", "DJ • 1:02:03"),
                      item("bad", "Sin id válido", "Nadie • 3:00"),
                    ],
                  },
                },
              ],
            },
          },
        },
      ],
    },
  },
};

describe("parseMusicResponse", () => {
  const songs = parseMusicResponse(response);
  it("lee id, título, artistas y duración de cada canción", () => {
    expect(songs[0]).toEqual({ id: "juRFjpB5Ppg", title: "Tití Me Preguntó", artists: "Bad Bunny", duration: 244 });
  });
  it("entiende duraciones de más de una hora", () => {
    expect(songs.find((s) => s.id === "long_mix123")?.duration).toBe(3723);
  });
  it("descarta resultados sin un id de vídeo válido", () => {
    expect(songs.map((s) => s.id)).not.toContain("bad");
  });
  it("con una respuesta inesperada devuelve una lista vacía, sin fallar", () => {
    expect(parseMusicResponse({ error: "cambió todo" })).toEqual([]);
    expect(parseMusicResponse(null)).toEqual([]);
  });
});

describe("relevantSongs", () => {
  const songs = parseMusicResponse(response);
  it("buscando una canción: solo la que encaja, sin otras canciones ni karaoke", () => {
    expect(relevantSongs(songs, "bad bunny titi me pregunto").map((s) => s.id)).toEqual(["juRFjpB5Ppg"]);
  });
  it("el karaoke sí sale si se busca a propósito", () => {
    expect(relevantSongs(songs, "titi me pregunto karaoke").map((s) => s.id)).toEqual(["IDQXgtOlb60"]);
  });
  it("buscando un artista: sus canciones, como mucho MAX_MUSIC_RESULTS", () => {
    const many: MusicSong[] = Array.from({ length: 30 }, (_, i) => ({
      id: `song-${i}`.padEnd(11, "x"),
      title: `Canción ${i}`,
      artists: "Bad Bunny",
      duration: 200,
    }));
    expect(relevantSongs(many, "BAD BUNNY")).toHaveLength(MAX_MUSIC_RESULTS);
  });
  it("no repite una canción que aparece dos veces", () => {
    expect(relevantSongs([songs[0], songs[0]], "titi")).toHaveLength(1);
  });
});
