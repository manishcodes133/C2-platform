/** Gqrx names contain a recording date before the RF frequency. */
export function wavCenterFrequencyMhz(name: string): string | null {
  const match = name.match(/^gqrx_\d{8}(?:_\d{6})?_(\d{6,12})_\d+\.wav$/i);
  if (!match) return null;
  const hz = Number(match[1]);
  return Number.isFinite(hz) && hz > 0 ? String(hz / 1e6) : null;
}
