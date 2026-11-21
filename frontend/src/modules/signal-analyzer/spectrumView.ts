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
