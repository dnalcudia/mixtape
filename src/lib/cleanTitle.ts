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
// Guion separador con espacio al menos a un lado: " - ", " – ", "- " (no parte "Jay-Z" ni "7-3")
const DASH = /\s*[-–—]\s+|\s+[-–—]\s*/u;
const PIPE = /\s+\|\s+/u;

// Trozos que son el sello o el año, no la canción ni el artista: "DEL Records 2023", "2023"
const LABEL = /\b(?:records|entertainment|music group|studios?|productions?)\b|^\(?(?:19|20)\d{2}\)?$/iu;

// Ruido sin paréntesis al final de un trozo: "… Letra Completa", "… Official Video"
const TRAILING_NOISE =
  /\s+(?:(?:con\s+)?letras?(?:\s+completa)?|lyrics?|(?:video|audio)\s+oficial|official\s+(?:music\s+)?(?:video|audio))$/iu;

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

// "Peso Pluma & Tito Double P", "A, B", "A x B", "A feat. B": parece una lista de artistas.
// ("y"/"and" no cuentan: son muy comunes en nombres de canciones.)
function looksLikeArtists(text: string): boolean {
  return /,|\s(?:&|x|feat\.?|ft\.?)\s/i.test(text);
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
  // Se trocea por los guiones y se descartan los trozos vacíos, de solo ruido o del sello/año:
  // "Canción - (Video Oficial) - Artista - DEL Records 2023" → ["Canción", "Artista"]
  let artistSide: string | null = null;
  let channelIsArtist = true; // ¿el canal coincide con algún trozo del título?
  const segments = text
    .split(DASH)
    .map((s) => s.replace(TRAILING_NOISE, "").trim())
    .filter((s) => hasLettersOrDigits(s) && !isNoiseOnly(s) && !LABEL.test(s));

  if (segments.length === 1) {
    text = segments[0];
  } else if (segments.length > 1) {
    let index = segments.findIndex((s) => mentionsArtist(s, artist));
    if (index === -1) {
      // El canal no aparece en el título: probablemente es una resubida ("Galaxy Lyrics").
      channelIsArtist = false;
      // El artista es el trozo con pinta de lista de artistas ("&", ",", "feat."); si no hay,
      // uno con "y"/"and"; si tampoco, la convención habitual: "Artista - Canción".
      index = segments.findIndex(looksLikeArtists);
      if (index === -1) index = segments.findIndex((s) => /\s(?:y|and)\s/i.test(s));
      if (index === -1) index = 0;
    }
    artistSide = segments[index];
    text = segments.filter((_, i) => i !== index).join(" - "); // el resto es el título
  }

  const cleanTitle = tidy(cleanBrackets(text)) || title.trim();

  let cleanArtist = artist.trim();
  if (artistSide) {
    const fromTitle = tidy(cleanBrackets(artistSide));
    const titleHasMore = splitArtists(fromTitle).length > splitArtists(cleanArtist).length;
    // Se usa el artista del título si el canal no es el artista,
    // o si el título nombra más artistas que el canal (colaboraciones).
    if (!cleanArtist || !channelIsArtist || (titleHasMore && mentionsArtist(fromTitle, cleanArtist))) {
      cleanArtist = fromTitle;
    }
  }

  return { title: cleanTitle, artist: cleanArtist };
}
