import type { SignalData } from "../../types/signalAnalyzer";

export function cropSpectrum(data: SignalData, centerMhz: number, spanMhz: number): SignalData {
  if (data.frequencies.length < 2 || data.frequencies.length !== data.power.length) return data;
  const min = (centerMhz - spanMhz / 2) * 1e6;
  const max = (centerMhz + spanMhz / 2) * 1e6;
  const first = data.frequencies[0], last = data.frequencies[data.frequencies.length - 1];
  const spacing = (last - first) / (data.frequencies.length - 1);
  if (min < first - spacing || max > last + spacing || min >= max) return {...data, frequencies: [], power: []};
  const indices = data.frequencies.map((f, i) => f >= min && f <= max ? i : -1).filter(i => i >= 0);
  return { ...data, frequencies: indices.map(i => data.frequencies[i]), power: indices.map(i => data.power[i]) };
}

// Each history row keeps its cropped copy while the visible bins stay the same, so the waterfall can reuse its pixels.
const croppedRows = new WeakMap<number[], { bins: object; row: number[] }>();
let lastBins = { key: "", token: {} as object };

/** Crops every waterfall row like cropSpectrum, but works out the visible bins once instead of once per row. */
export function cropRows(rows: number[][], frequencies: number[], centerMhz: number, spanMhz: number): number[][] {
  const n = frequencies.length;
  const { power: kept } = cropSpectrum({ frequencies, power: frequencies.map((_, i) => i), sampleRate: 0 }, centerMhz, spanMhz);
  if (n < 2 || kept.length === n) return rows;
  const key = `${n}:${kept.join(",")}`;
  if (lastBins.key !== key) lastBins = { key, token: {} };
  const bins = lastBins.token;
  // Rows of another length are passed through, exactly as cropSpectrum does.
  return rows.map(power => {
    if (power.length !== n) return power;
    const cached = croppedRows.get(power);
    if (cached && cached.bins === bins) return cached.row;
    const row = kept.map(i => power[i]);
    croppedRows.set(power, { bins, row });
    return row;
  });
}
