"use client";
// Ondas de fondo que siguen la canción.
//
// Cada fotograma (60 por segundo) se le pide al AnalyserNode cuánta energía hay en cada frecuencia
// y con eso se dibujan tres "cintas" de líneas finas en un <canvas>:
//   graves (bombo, bajo) → cinta ancha y lenta
//   medios (voz, guitarras) → cinta central
//   agudos (platillos, hi-hats) → cinta fina y nerviosa
// Un golpe de bombo (subida brusca de graves) da un pulso de brillo.

import { useEffect, useRef } from "react";

type Props = {
  analyser: React.RefObject<AnalyserNode | null>;
  playing: boolean;
  hue: number | null; // tono de la portada; null = gris
};

type Band = { from: number; to: number }; // en Hz

const BANDS: Record<"bass" | "mid" | "high", Band> = {
  bass: { from: 30, to: 150 },
  mid: { from: 250, to: 2000 },
  high: { from: 3000, to: 12000 },
};

// Cada cinta: qué banda la mueve, a qué altura de la pantalla está, cuántas líneas tiene, etc.
const RIBBONS = [
  { band: "bass", y: 0.6, lines: 20, spread: 0.16, waves: 1.3, speed: 0.6, width: 1.6, hueShift: 0 },
  { band: "mid", y: 0.7, lines: 14, spread: 0.1, waves: 2.4, speed: 1, width: 1.2, hueShift: 12 },
  { band: "high", y: 0.8, lines: 10, spread: 0.055, waves: 4.2, speed: 1.8, width: 0.9, hueShift: -12 },
] as const;

export default function Waves({ analyser, playing, hue }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Lo que cambia en cada fotograma se guarda en refs: cambiarlo no debe repintar React,
  // solo el canvas (React no se entera de nada de esto, va por su cuenta).
  const playingRef = useRef(playing);
  const colorRef = useRef(hue);
  const startRef = useRef<() => void>(() => {});

  useEffect(() => {
    playingRef.current = playing;
    colorRef.current = hue;
    if (playing) startRef.current(); // vuelve a arrancar la animación si estaba parada
  }, [playing, hue]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let frame = 0; // id de requestAnimationFrame (0 = parada)
    let last = performance.now();
    let time = 0; // reloj propio: corre más rápido cuando la música es intensa
    let level = 0; // 0 = invisible, 1 = visible (fundido de entrada y salida)
    let tone = colorRef.current ?? 0;
    let saturation = colorRef.current === null ? 0 : 80;
    let pulse = 0; // brillo extra tras un golpe de bombo
    let bassAverage = 0;
    let lastBeat = 0;
    const energy = { bass: 0, mid: 0, high: 0 };
    const peak = { bass: 0.3, mid: 0.3, high: 0.3 }; // máximos recientes, para normalizar
    let data = new Uint8Array(0);

    // El canvas se dibuja a la resolución real de la pantalla (×2 en Retina) para que las líneas no se vean borrosas
    function resize() {
      const dpr = window.devicePixelRatio || 1;
      canvas!.width = window.innerWidth * dpr;
      canvas!.height = window.innerHeight * dpr;
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    window.addEventListener("resize", resize);

    // Energía media (0–1) de una banda de frecuencias.
    // Cada "bin" del análisis cubre sampleRate / fftSize Hz (48000 / 2048 ≈ 23 Hz).
    function bandEnergy(node: AnalyserNode, { from, to }: Band): number {
      const hzPerBin = node.context.sampleRate / node.fftSize;
      const start = Math.max(1, Math.floor(from / hzPerBin));
      const end = Math.min(data.length - 1, Math.ceil(to / hzPerBin));
      let sum = 0;
      for (let i = start; i <= end; i++) sum += data[i];
      return sum / ((end - start + 1) * 255);
    }

    function draw(now: number) {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const node = analyser.current;
      const isPlaying = playingRef.current && node !== null;

      // Leer el audio
      if (node) {
        if (data.length !== node.frequencyBinCount) data = new Uint8Array(node.frequencyBinCount);
        node.getByteFrequencyData(data);
        for (const key of ["bass", "mid", "high"] as const) {
          const raw = bandEnergy(node, BANDS[key]);
          // El máximo reciente baja poco a poco: así una canción suave también mueve bien las ondas
          peak[key] = Math.max(raw, peak[key] * 0.995, 0.05);
          const normalized = Math.min(raw / peak[key], 1);
          // Sube rápido y baja despacio: movimiento con pegada pero sin temblores
          energy[key] += (normalized - energy[key]) * (normalized > energy[key] ? 0.5 : 0.12);
        }
        // Golpe de bombo: graves bastante por encima de su media reciente
        const bass = bandEnergy(node, BANDS.bass);
        if (isPlaying && bass > bassAverage * 1.2 && bass > 0.3 && now - lastBeat > 250) {
          pulse = 1;
          lastBeat = now;
        }
        bassAverage += (bass - bassAverage) * 0.05;
      }

      level += ((isPlaying ? 1 : 0) - level) * (isPlaying ? 0.04 : 0.03);
      pulse *= 0.9;
      // Paso de tono al cambiar de canción, por el camino más corto en el círculo de color
      const target = colorRef.current;
      if (target !== null) {
        // Viniendo del gris no hay tono que recorrer: se empieza directamente en el nuevo
        const diff = saturation < 1 ? target - tone : ((target - tone + 540) % 360) - 180;
        tone = (tone + diff * (saturation < 1 ? 1 : 0.03) + 360) % 360;
      }
      saturation += ((target === null ? 0 : 80) - saturation) * 0.03;
      const intensity = (energy.bass + energy.mid + energy.high) / 3;
      time += dt * (0.35 + intensity * 1.3);

      const width = window.innerWidth;
      const height = window.innerHeight;
      ctx!.clearRect(0, 0, width, height);

      if (level > 0.005) {
        ctx!.globalCompositeOperation = "lighter"; // las líneas que se cruzan suman luz
        for (const ribbon of RIBBONS) {
          const e = energy[ribbon.band];
          const amplitude = height * ribbon.spread * (0.12 + e * 1.6) * (1 + pulse * 0.6);
          const center = height * ribbon.y;
          const alpha = level * (0.06 + e * 0.16 + pulse * 0.12);
          // Degradado horizontal: transparente en los bordes, donde las líneas se juntan y sumarían demasiada luz
          const color = (a: number) => `hsla(${tone + ribbon.hueShift}, ${saturation}%, ${62 + pulse * 20}%, ${a})`;
          const gradient = ctx!.createLinearGradient(0, 0, width, 0);
          gradient.addColorStop(0, color(0));
          gradient.addColorStop(0.25, color(alpha));
          gradient.addColorStop(0.75, color(alpha));
          gradient.addColorStop(1, color(0));
          ctx!.lineWidth = ribbon.width;
          ctx!.strokeStyle = gradient;

          // Trazo de una línea de la cinta; offset 0–1 la desfasa un poco respecto a las demás
          const trace = (offset: number) => {
            ctx!.beginPath();
            for (let x = 0; x <= width; x += 8) {
              const u = x / width;
              const envelope = Math.sin(Math.PI * u) ** 1.5; // más quieta en los bordes
              const phase = u * Math.PI * 2 * ribbon.waves;
              const t = time * ribbon.speed;
              const y =
                center +
                amplitude *
                  envelope *
                  (Math.sin(phase + t + offset * 1.6) * 0.65 +
                    Math.sin(phase * 1.9 - t * 0.8 + offset * 3.1) * 0.35) *
                  (1 - offset * 0.45);
              if (x === 0) ctx!.moveTo(x, y);
              else ctx!.lineTo(x, y);
            }
            ctx!.stroke();
          };

          for (let j = 0; j < ribbon.lines; j++) trace(j / ribbon.lines);

          // Línea central con resplandor (shadowBlur): da el brillo de neón. Solo una por cinta,
          // porque el desenfoque es lo más caro de dibujar.
          ctx!.save();
          ctx!.lineWidth = ribbon.width * 1.8;
          ctx!.shadowBlur = 14 + e * 20 + pulse * 24;
          ctx!.shadowColor = color(Math.min(1, alpha * 5));
          trace(0);
          ctx!.restore();
        }
      }

      // Si está en pausa y ya se desvaneció, se para el bucle para no gastar batería
      if (!isPlaying && level < 0.005) {
        frame = 0;
        ctx!.clearRect(0, 0, width, height);
        return;
      }
      frame = requestAnimationFrame(draw);
    }

    startRef.current = () => {
      if (frame) return;
      last = performance.now();
      frame = requestAnimationFrame(draw);
    };
    if (playingRef.current) startRef.current();

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
    };
  }, [analyser]);

  return <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 h-full w-full" aria-hidden />;
}
