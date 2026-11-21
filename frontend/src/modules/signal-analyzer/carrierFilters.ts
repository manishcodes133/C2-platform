import type { DecodioCarrier, SignalFilters } from "./types/signalAnalyzer.types";

export function carrierFrequencyMhz(carrier: DecodioCarrier): number | null {
  const value = Number(carrier.Frequency ?? carrier.frequencyHz);
  return Number.isFinite(value) && value > 0 ? value / 1e6 : null;
}

export function carrierMatchesFilters(carrier: DecodioCarrier, filters: SignalFilters, protocol: string): boolean {
  const frequency = carrierFrequencyMhz(carrier);
  if (frequency === null || frequency < filters.minFrequencyMhz || frequency > filters.maxFrequencyMhz) return false;
  const band = frequency < 30 ? "HF" : frequency < 300 ? "VHF" : "UHF";
  if (!filters.bands.includes(band) || !(filters.protocols ?? filters.signalTypes).includes(protocol)) return false;
  const modulation = String(carrier.Modulation ?? carrier.Protocol ?? carrier.Label ?? "").toUpperCase();
  if (filters.modulation !== "All" && !modulation.includes(filters.modulation.toUpperCase())) return false;
  if (filters.signalStrength > -120) {
    const power = parseFloat(String(carrier.Power ?? ""));
    if (!Number.isFinite(power) || power < filters.signalStrength) return false;
  }
  const timestamp = carrier.TimeStamp ?? carrier.Time ?? carrier.received_at;
  if (timestamp) {
    const time = new Date(timestamp).getTime();
    if (Number.isFinite(time)) {
      if (filters.startTime && time < new Date(filters.startTime).getTime()) return false;
      if (filters.endTime && time > new Date(filters.endTime).getTime() + 59_999) return false;
    }
  }
  if (filters.location !== "All Locations") {
    const location = String(carrier.Location ?? carrier.location ?? carrier.ReceiverName ?? carrier.receiver_name ?? "");
    if (location.toLowerCase() !== filters.location.toLowerCase()) return false;
  }
  return true;
}
