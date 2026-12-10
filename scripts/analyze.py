"""Analiza la tonalidad y el tempo de un archivo de audio con Essentia.

Uso: python analyze.py <ruta>
Imprime una línea JSON: {"key": "A", "scale": "minor", "strength": 0.82, "bpm": 124.1}
Mixtape lo lanza desde Node igual que a yt-dlp o ffmpeg.
"""
import json
import sys

import essentia
import essentia.standard as es

essentia.log.infoActive = False
essentia.log.warningActive = False


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit("uso: analyze.py <ruta>")
    # 44.1 kHz y en mono: lo que esperan los algoritmos de tonalidad y ritmo
    audio = es.MonoLoader(filename=sys.argv[1], sampleRate=44100)()
    # Perfil "bgate": entrenado con música popular variada; funciona bien con pop, rock y urbano
    key, scale, strength = es.KeyExtractor(profileType="bgate")(audio)
    bpm = es.RhythmExtractor2013(method="multifeature")(audio)[0]
    print(json.dumps({"key": key, "scale": scale, "strength": round(float(strength), 3), "bpm": round(float(bpm), 1)}))


if __name__ == "__main__":
    main()
