import { fft } from "fft-js";
import type { SignalData, WindowType } from "../../types/signalAnalyzer";

// -----------------------------------------------------------------------------
// Windowing
// -----------------------------------------------------------------------------
export const applyWindow = (samples: Float32Array, type: WindowType): Float32Array => {
  const N = samples.length;
  const windowed = new Float32Array(N);

  for (let i = 0; i < N; i++) {
    let w = 1; // rectangular — no change

    if (type === "hann") {
      w = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (N - 1)));
    } else if (type === "hamming") {
      w = 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (N - 1));
    } else if (type === "blackman") {
      w =
        0.42 -
        0.5 * Math.cos((2 * Math.PI * i) / N) +
        0.08 * Math.cos((4 * Math.PI * i) / N);
    }

    windowed[i] = (samples[i] ?? 0) * w;
  }

  return windowed;
};

// -----------------------------------------------------------------------------
// Spectrum computation — windowing + FFT
// -----------------------------------------------------------------------------
export const computeSpectrum = (
  samples: Float32Array,
  sampleRateHz: number,
  windowType: WindowType = "hann",
): SignalData => {
  const windowed = applyWindow(samples, windowType);
  const complex = fft(Array.from(windowed)) as Array<[number, number]>;
  const n = complex.length;
  const half = Math.floor(n / 2);

  const frequencies: number[] = [];
  const power: number[] = [];

  for (let i = 0; i < half; i++) {
    const [re, im] = complex[i] ?? [0, 0];
    const mag2 = re * re + im * im;
    const db = 10 * Math.log10(mag2 + 1e-12);
    const f = (i * sampleRateHz) / n;
    frequencies.push(f);
    power.push(db);
  }

  return { frequencies, power, sampleRate: sampleRateHz };
};

// -----------------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------------
export const getNumber = (value: unknown, fallback: number): number =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

export const buildPlaceholderSpectrogramBand = (binCount = 32): number[] => {
  const mid = (binCount - 1) / 2;
  return Array.from({ length: binCount }, (_, i) => {
    const d = (i - mid) / (mid || 1);
    const noise = -88 + Math.random() * 4;
    const peak = 28 * Math.exp(-d * d * 6);
    return noise + peak;
  });
};