// Limpia títulos de YouTube para que queden como en una app de música.
// "ganga - Peso Pluma, Tito Double P, El Randal (Lyric Video)"
//   → título "ganga", artista "Peso Pluma, Tito Double P, El Randal"
//
// Función pura: no usa Node ni el navegador, así que se puede usar en ambos lados y probar fácilmente.

type RawTrack = {
  title: string; // título del video
  artist: string; // artista según YouTube (creator o canal)
  track?: string | null; // nombre oficial de la pista (YouTube Music), si existe
};

type CleanTrack = { title: string; artist: string };

// Palabras que no forman parte del nombre de la canción.
const NOISE =
  /\b(?:official|oficial|music|musical|video|vídeo|videoclip|clip|lyrics?|lyrical|letras?|audio|visuali[sz]er|hd|hq|4k|8k|mv|m\/v|explicit|remaster(?:ed)?|remasterizado|mp3|mp4|m4a|aac|flac|wav|ogg|\d+\s?kbps)\b/giu;

// Palabras de unión que sobran si se quitó el ruido a su alrededor: "(Video con Letra)" → "con".
const CONNECTORS = /(^|\s)(?:con|with|and|y|w\/)(?=\s|$)/giu;

const BRACKETS = /\s*([(\[{])([^)\]}]*)([)\]}])/gu;
const DASH = /\s+[-–—]\s+/u; // " - ", " – " o " — " con espacios (no parte "Jay-Z")
const PIPE = /\s+\|\s+/u;

// "Ráuw  Alejandro" → "rauw alejandro": sin acentos, en minúsculas.
function normalize(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

function hasLettersOrDigits(text: string): boolean {
  return /[\p{L}\p{N}]/u.test(text);
}

// Quita el ruido de un texto y devuelve lo que sobra con sentido (o "" si no queda nada).
function stripNoise(text: string): string {
  const rest = text
    .replace(NOISE, " ")
    .replace(CONNECTORS, " ")
    .replace(/[\/|&+,\-–—]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return hasLettersOrDigits(rest) ? rest : "";
}

function isNoiseOnly(text: string): boolean {
  NOISE.lastIndex = 0;
  return NOISE.test(text) && stripNoise(text) === "";
}

// "(Video Oficial)" → "", "(Official Remix Video)" → "(Remix)", "(feat. X)" → se queda igual.
function cleanBrackets(text: string): string {
  return text.replace(BRACKETS, (match, open: string, content: string, close: string) => {
    NOISE.lastIndex = 0;
    if (!NOISE.test(content)) return match; // sin ruido: no se toca
    const rest = stripNoise(content);
    return rest ? ` ${open}${rest}${close}` : "";
  });
}

// Quita emojis y hashtags.
function removeDecorations(text: string): string {
  return text.replace(/#[\p{L}\p{N}_]+/gu, "").replace(/[\p{Extended_Pictographic}️‍]/gu, "");
}

// "Peso Pluma, Tito Double P & El Randal" → ["Peso Pluma", "Tito Double P", "El Randal"]
function splitArtists(text: string): string[] {
  return text
    .split(/\s*(?:,|&|\+|\s(?:x|y|and|feat\.?|ft\.?)\s)\s*/iu)
    .map((name) => name.trim())
    .filter(Boolean);
}

// ¿Este trozo del título menciona al artista?
function mentionsArtist(side: string, artist: string): boolean {
  const main = normalize(splitArtists(artist)[0] ?? "");
  const sideFirst = normalize(splitArtists(side)[0] ?? "");
  if (main && normalize(side).includes(main)) return true;
  // caso inverso: canal "Queen Official" y título "Queen - ..."
  return sideFirst.length >= 3 && normalize(artist).includes(sideFirst);
}

function tidy(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^["“”'']+|["“”'']+$/g, "") // comillas que envuelven todo el título
    .trim();
}

export function cleanTrack({ title, artist, track }: RawTrack): CleanTrack {
  const officialTrack = track?.trim();

  // YouTube Music ya da el nombre limpio: solo se quita ruido por si acaso.
  if (officialTrack) {
    return { title: tidy(cleanBrackets(officialTrack)) || officialTrack, artist };
  }

  let text = removeDecorations(title);

  // "Song | Official Video" → se descartan los trozos tras "|" que son solo ruido o el artista
  const [first, ...others] = text.split(PIPE);
  text = [first, ...others.filter((s) => !isNoiseOnly(s) && !mentionsArtist(s, artist))].join(" | ");

  text = cleanBrackets(text);

  // Separar "Artista - Canción" / "Canción - Artista"
  let artistSide: string | null = null;
  const dash = text.match(DASH);
  if (dash?.index !== undefined) {
    const left = text.slice(0, dash.index);
    const right = text.slice(dash.index + dash[0].length);

    if (isNoiseOnly(right)) text = left;
    else if (isNoiseOnly(left)) text = right;
    else if (mentionsArtist(left, artist)) [artistSide, text] = [left, right];
    else if (mentionsArtist(right, artist)) [artistSide, text] = [right, left];
    else [artistSide, text] = [left, right]; // convención habitual: "Artista - Canción"
  }

  const cleanTitle = tidy(cleanBrackets(text)) || title.trim();

  // Si el título nombra más artistas que el canal (colaboraciones), se usan esos.
  let cleanArtist = artist.trim();
  if (artistSide) {
    const fromTitle = tidy(cleanBrackets(artistSide));
    const titleHasMore = splitArtists(fromTitle).length > splitArtists(cleanArtist).length;
    if (!cleanArtist || (titleHasMore && mentionsArtist(fromTitle, cleanArtist))) {
      cleanArtist = fromTitle;
    }
  }

  return { title: cleanTitle, artist: cleanArtist };
}
