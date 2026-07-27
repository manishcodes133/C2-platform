import type { ElementType } from "react";

// ---------------------------------------------------------------------------
// Detected Signals (Live Feed)
// ---------------------------------------------------------------------------
export interface DetectedSignal {
  id: string;
  time: string;
  type: string;
  band: string;
  frequency: string;
  bandwidth: string;
  modulation: string;
  identification: string;
  receiver: string;
  strength: string;
  strengthDbm: number;
  gpsCoordinates: string;
  audioDurationMs?: number;
  timestamp?: string;
  frequencyHz?: number;
}


// ---------------------------------------------------------------------------
// Signal Details (selected row detail panel)
// ---------------------------------------------------------------------------
export interface SignalDetail {
  time: string;
  signalType: string;
  frequency: string;
  band: string;
  bandwidth: string;
  modulation: string;
  identification: string;
  confidence: string;
  receiverLocation: string;
  signalStrength: string;
  snr: string;
  gpsCoordinates: string;
  notes: string;
}

// ---------------------------------------------------------------------------
// Waveform / Audio
// ---------------------------------------------------------------------------
export interface WaveformData {
  /** Normalized amplitude samples in [-1, 1] */
  samples: number[];
  sampleRate: number;
  durationSeconds: number;
}

export interface AudioData {
  durationSeconds: number;
  label: string;
}

export interface SignalFilters {
  minFrequencyMhz: number;
  maxFrequencyMhz: number;
  bands: string[];
  signalTypes: string[];
  startTime: string;
  endTime: string;
  signalStrength: number;
  modulation: string;
  location: string;
}

export interface SignalSummaryItem {
  label: string;
  value: number;
  trend: string;
  trendPositive: boolean;
  icon: ElementType;
  accent: string;
  gradient: string;
  glowColor: string;
}

export interface SignalSummary {
  knownSignals: number;
  unknownSignals: number;
  droneSignals: number;
  pmrUsage: number;
  tetraSignals: number;
  loraSignals: number;
  hfSignals: number;
  totalDetections: number;
}
