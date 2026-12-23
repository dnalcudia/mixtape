// Portada cuadrada de una canción. Sin portada fiable, un cuadro liso con una nota tenue.

type Props = {
  id: string;
  has: boolean | null; // null = aún sin buscar
  size?: "small" | "large";
  className?: string; // tamaño y redondeo
};

export const coverSrc = (id: string, size: "small" | "large" = "small") =>
  `/api/tracks/${id}/cover${size === "large" ? "?size=large" : ""}`;

export default function Cover({ id, has, size = "small", className = "" }: Props) {
  return (
    <span className={`grid shrink-0 place-items-center overflow-hidden bg-neutral-900 text-neutral-600 ${className}`}>
      {has ? (
        // alt vacío: es decorativa, el título está al lado. <img> y no <Image>: ya vienen al tamaño justo y son locales
        // eslint-disable-next-line @next/next/no-img-element
        <img src={coverSrc(id, size)} alt="" loading="lazy" decoding="async" draggable={false} className="h-full w-full object-cover" />
      ) : (
        <span aria-hidden>♪</span>
      )}
    </span>
  );
}
