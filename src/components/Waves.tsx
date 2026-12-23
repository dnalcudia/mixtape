"use client";
// Ondas de fondo que siguen la canción.
//
// Cada fotograma se le pide al AnalyserNode cuánta energía hay en cada frecuencia y con eso se dibujan tres "cintas" de
// líneas finas en un <canvas>:
//   graves (bombo, bajo) → cinta ancha y lenta
//   medios (voz, guitarras) → cinta central
//   agudos (platillos, hi-hats) → cinta fina y nerviosa
//
// Y cada tipo de golpe hace algo distinto (la detección está en lib/beat.ts):
//   bombo → una ola sale del centro hacia los lados, con un pulso de brillo
//   caja, palmada → las cintas se abren como un abanico y se cierran
//   platillo → chispas que suben desde la cinta de agudos y se apagan
// Además, el dibujo crece en las partes intensas de la canción y se encoge en las tranquilas.

import { useEffect, useRef } from "react";
import { approach, createOnset, createRange } from "@/lib/beat";

type Props = {
  analyser: React.RefObject<AnalyserNode | null>;
  playing: boolean;
  hue: number | null; // tono de la portada; null = gris
  focus: boolean; // pantalla "sonando": las ondas suben al centro y crecen
  beatRef: React.RefObject<HTMLElement | null>; // la portada grande, que late con el bombo
};

type Band = { from: number; to: number }; // en Hz

const BANDS: Record<"bass" | "mid" | "high", Band> = {
  bass: { from: 30, to: 150 },
  mid: { from: 250, to: 2000 },
  high: { from: 3000, to: 12000 },
};

// Cada cinta: qué banda la mueve, a qué altura de la pantalla está, cuántas líneas tiene, etc.
const STEP = 8; // px entre puntos de cada línea
const FRAME = 1000 / 60; // en pantallas de 120 Hz, dibujar el doble no se aprecia y cuesta el doble
const MAX_RIPPLES = 4; // olas a la vez
const MAX_SPARKS = 70;
const RIBBONS = [
  { band: "bass", y: 0.6, lines: 20, spread: 0.16, waves: 1.3, speed: 0.6, width: 1.6, hueShift: 0 },
  { band: "mid", y: 0.7, lines: 14, spread: 0.1, waves: 2.4, speed: 1, width: 1.2, hueShift: 12 },
  { band: "high", y: 0.8, lines: 10, spread: 0.055, waves: 4.2, speed: 1.8, width: 0.9, hueShift: -12 },
] as const;

export default function Waves({ analyser, playing, hue, focus, beatRef }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Lo que cambia en cada fotograma se guarda en refs: cambiarlo no debe repintar React,
  // solo el canvas (React no se entera de nada de esto, va por su cuenta).
  const playingRef = useRef(playing);
  const colorRef = useRef(hue);
  const focusRef = useRef(focus);
  const startRef = useRef<() => void>(() => {});

  useEffect(() => {
    playingRef.current = playing;
    colorRef.current = hue;
    focusRef.current = focus;
    if (playing) startRef.current(); // vuelve a arrancar la animación si estaba parada
  }, [playing, hue, focus]);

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
    let fan = 0; // cuánto se abren las cintas tras una caja
    let stage = focusRef.current ? 1 : 0; // paso de fondo (0) a protagonista (1)
    let mood = 0.5; // parte tranquila (0) o intensa (1) de la canción
    const energy = { bass: 0, mid: 0, high: 0 };
    const range = { bass: createRange(), mid: createRange(), high: createRange(), all: createRange() };
    const kick = createOnset({ gap: 0.24 });
    const snare = createOnset({ gap: 0.24 });
    const hat = createOnset({ gap: 0.1 });
    let loudness = 0; // media de unos segundos, para "mood"
    let ripples: { age: number; strength: number }[] = [];
    let sparks: { x: number; y: number; vx: number; vy: number; age: number; life: number }[] = [];
    let data = new Uint8Array(0);

    // Lo que solo depende del punto de la pantalla se calcula una vez (aquí) y no en cada línea de cada fotograma.
    // La animación desplaza cada seno: sen(a + b) = sen a · cos b + cos a · sen b, con a fijo en cada punto y b igual para
    // toda la línea. Así dibujar un punto son unas multiplicaciones, sin ningún seno.
    let shapes: { envelope: number[]; sinA: number[]; cosA: number[]; sinB: number[]; cosB: number[] }[] = [];

    // El canvas se dibuja a la resolución real de la pantalla (×2 en Retina) para que las líneas no se vean borrosas
    function resize() {
      const dpr = window.devicePixelRatio || 1;
      canvas!.width = window.innerWidth * dpr;
      canvas!.height = window.innerHeight * dpr;
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      const points = Array.from({ length: Math.floor(window.innerWidth / STEP) + 1 }, (_, i) => (i * STEP) / window.innerWidth);
      shapes = RIBBONS.map(({ waves }) => {
        const phases = points.map((u) => u * Math.PI * 2 * waves);
        return {
          envelope: points.map((u) => Math.sin(Math.PI * u) ** 1.5), // más quieta en los bordes
          sinA: phases.map((a) => Math.sin(a)),
          cosA: phases.map((a) => Math.cos(a)),
          sinB: phases.map((a) => Math.sin(a * 1.9)),
          cosB: phases.map((a) => Math.cos(a * 1.9)),
        };
      });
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

    // Unas chispas desde puntos al azar de la cinta de agudos
    function spark(strength: number) {
      const ribbon = RIBBONS[2];
      for (let i = 0; i < 2 + strength * 4 && sparks.length < MAX_SPARKS; i++) {
        const u = 0.12 + Math.random() * 0.76;
        sparks.push({
          x: u * window.innerWidth,
          y: window.innerHeight * (ribbon.y - stage * 0.19 + (Math.random() - 0.5) * ribbon.spread),
          vx: (Math.random() - 0.5) * 30,
          vy: -(40 + Math.random() * 90) * (0.6 + strength * 0.6),
          age: 0,
          life: 0.7 + Math.random() * 0.8,
        });
      }
    }

    // Altura (0–1) de las olas del bombo en el punto u de la pantalla: cada una va del centro a los bordes y se apaga
    function rippleAt(u: number): number {
      let sum = 0;
      for (const { age, strength } of ripples) {
        const distance = Math.abs(u - 0.5) - age * 0.55;
        sum += strength * Math.exp(-((distance / 0.055) ** 2)) * (1 - age / 1.1);
      }
      return Math.min(sum, 1.2);
    }

    function draw(now: number) {
      if (now - last < FRAME * 0.8) {
        frame = requestAnimationFrame(draw);
        return;
      }
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const node = analyser.current;
      const isPlaying = playingRef.current && node !== null;

      // Leer el audio
      if (node) {
        if (data.length !== node.frequencyBinCount) data = new Uint8Array(node.frequencyBinCount);
        node.getByteFrequencyData(data);
        const raw = {
          bass: bandEnergy(node, BANDS.bass),
          mid: bandEnergy(node, BANDS.mid),
          high: bandEnergy(node, BANDS.high),
        };
        for (const key of ["bass", "mid", "high"] as const) {
          const value = range[key](raw[key], dt);
          // Sube al instante y baja despacio: movimiento con pegada pero sin temblores
          energy[key] += (value - energy[key]) * approach(dt, value > energy[key] ? 0.02 : 0.16);
        }
        // Cuánto suena todo junto, en los últimos segundos, comparado con el resto de la canción
        loudness += ((raw.bass + raw.mid + raw.high) / 3 - loudness) * approach(dt, 1.2);
        mood += (range.all(loudness, dt / 6) - mood) * approach(dt, 0.8); // dt / 6: su mínimo y máximo duran más

        const [k, s, h] = [kick(raw.bass, dt), snare(raw.mid, dt), hat(raw.high, dt)];
        if (isPlaying && k > 0) {
          pulse = k;
          ripples = [...ripples.slice(1 - MAX_RIPPLES), { age: 0, strength: k }];
        }
        if (isPlaying && s > 0) fan = Math.max(fan, s);
        if (isPlaying && h > 0) spark(h);
      }

      level += ((isPlaying ? 1 : 0) - level) * approach(dt, isPlaying ? 0.4 : 0.55);
      pulse *= Math.exp(-dt / 0.16);
      fan *= Math.exp(-dt / 0.3);
      stage += ((focusRef.current ? 1 : 0) - stage) * approach(dt, 0.25);
      if (beatRef.current) beatRef.current.style.scale = String(1 + pulse * level * 0.018);
      ripples = ripples.map((w) => ({ ...w, age: w.age + dt })).filter((w) => w.age < 1.1);
      // Paso de tono al cambiar de canción, por el camino más corto en el círculo de color
      const target = colorRef.current;
      if (target !== null) {
        // Viniendo del gris no hay tono que recorrer: se empieza directamente en el nuevo
        const diff = saturation < 1 ? target - tone : ((target - tone + 540) % 360) - 180;
        tone = (tone + diff * (saturation < 1 ? 1 : approach(dt, 0.55)) + 360) % 360;
      }
      saturation += ((target === null ? 0 : 80) - saturation) * approach(dt, 0.55);
      const intensity = (energy.bass + energy.mid + energy.high) / 3;
      time += dt * (0.25 + intensity * 0.9 + mood * 0.6 + pulse * 1.2); // cada bombo da un empujón

      const width = window.innerWidth;
      const height = window.innerHeight;
      ctx!.clearRect(0, 0, width, height);

      if (level > 0.005) {
        // La ola es la misma para todas las líneas: se calcula una vez por fotograma
        const lift = Array.from({ length: Math.floor(width / STEP) + 1 }, (_, i) => rippleAt((i * STEP) / width));
        ctx!.globalCompositeOperation = "lighter"; // las líneas que se cruzan suman luz
        for (const [n, ribbon] of RIBBONS.entries()) {
          const { envelope, sinA, cosA, sinB, cosB } = shapes[n];
          const e = energy[ribbon.band];
          const amplitude = height * ribbon.spread * (0.2 + e * 1.1) * (0.6 + mood * 0.8) * (1 + pulse * 0.35) * (1 + stage * 0.5);
          const center = height * (ribbon.y + (0.42 + (ribbon.y - 0.7) * 0.9 - ribbon.y) * stage);
          const alpha = level * (0.05 + mood * 0.04 + e * 0.13 + pulse * 0.12) * (1 + stage * 0.5);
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
            const a = time * ribbon.speed + offset * 1.6;
            const b = offset * 3.1 - time * ribbon.speed * 0.8;
            const swing = amplitude * (1 - offset * 0.45);
            const [sa, ca] = [Math.sin(a) * 0.65 * swing, Math.cos(a) * 0.65 * swing];
            const [sb, cb] = [Math.sin(b) * 0.35 * swing, Math.cos(b) * 0.35 * swing];
            const spread = (offset - 0.5) * fan * height * 0.11; // abanico: las líneas se separan
            const wave = height * 0.075 * (1 - offset * 0.6); // ola del bombo
            ctx!.beginPath();
            for (let i = 0; i < envelope.length; i++) {
              const shape = sinA[i] * ca + cosA[i] * sa + sinB[i] * cb + cosB[i] * sb;
              const y = center + envelope[i] * (shape + spread - lift[i] * wave);
              if (i === 0) ctx!.moveTo(0, y);
              else ctx!.lineTo(i * STEP, y);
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

        sparks = sparks.filter((p) => (p.age += dt) < p.life);
        for (const p of sparks) {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vy *= Math.exp(-dt / 0.9); // se van frenando
          const left = 1 - p.age / p.life;
          ctx!.fillStyle = `hsla(${tone}, ${saturation}%, 82%, ${level * left * 0.7})`;
          ctx!.beginPath();
          ctx!.arc(p.x, p.y, 0.6 + left * 1.1, 0, Math.PI * 2);
          ctx!.fill();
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
  }, [analyser, beatRef]);

  return <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 h-full w-full" aria-hidden />;
}
