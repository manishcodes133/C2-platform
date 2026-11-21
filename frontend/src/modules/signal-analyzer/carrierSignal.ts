import type { DecodioCarrier, DetectedSignal } from "./types/signalAnalyzer.types";

/** Derive selection labels from the current carrier, never the original click. */
export function carrierSignal(carrier: DecodioCarrier): DetectedSignal {
  const frequency = Number(carrier.Frequency ?? carrier.frequencyHz);
  const bandwidth = Number(carrier["Filter BW"] ?? carrier.FilterBW ?? carrier.SR);
  const power = carrier.Power == null || carrier.Power === "" ? Number.NaN : Number(carrier.Power);
  const label = carrier.Protocol || carrier.Label || "Unknown";
  const timestamp = carrier.TimeStamp || carrier.received_at || carrier.Time || "";
  const date = new Date(timestamp);
  return {
    id: String(carrier.StreamId),
    time: Number.isFinite(date.getTime()) ? date.toLocaleTimeString() : "Not supplied",
    type: label,
    band: !Number.isFinite(frequency) ? "Unknown" : frequency >= 300e6 ? "UHF" : frequency >= 30e6 ? "VHF" : "HF",
    frequency: Number.isFinite(frequency) ? `${(frequency / 1e6).toFixed(3)} MHz` : "Not supplied",
    bandwidth: Number.isFinite(bandwidth) ? bandwidth >= 1e6 ? `${(bandwidth / 1e6).toFixed(3)} MHz` : `${(bandwidth / 1e3).toFixed(3)} kHz` : "Not supplied",
    modulation: carrier.Demodulator || label,
    identification: label,
    receiver: carrier.DeviceAlias ?? String(carrier.DeviceId ?? "Unknown receiver"),
    strength: Number.isFinite(power) ? `${power.toFixed(1)} dBm` : "Not supplied",
    strengthDbm: power,
    gpsCoordinates: "Not supplied",
    timestamp,
    frequencyHz: Number.isFinite(frequency) ? frequency : undefined,
  };
}
