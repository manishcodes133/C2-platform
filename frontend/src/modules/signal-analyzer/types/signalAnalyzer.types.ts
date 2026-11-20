import type { ElementType } from "react";

// ---------------------------------------------------------------------------
// Decodio Carrier / Stream Model
// ---------------------------------------------------------------------------
export interface DecodioCarrier {
  StreamId: number | string;
  Label?: string | null;
  Frequency?: number | null;
  SR?: number | null;
  FilterBW?: number | null;
  "Filter BW"?: number | null;
  Notes?: string | null;
  Protocol?: string | null;
  Power?: number | string | null;
  Disabled?: boolean | string | null;
  ChannelStatus?: string | null;
  Lock?: boolean | string | null;
  DeviceId?: number | string | null;
  DeviceAlias?: string | null;
  ModeId?: number | string | null;
  Running?: boolean | string | null;
  Uuid?: string | null;
  UUID?: string | null;
  TimeStamp?: string | null;
  Time?: string | null;
  Color?: string | null;
  Position?: number | string | null;
  Version?: string | null;
  Command?: string | null;
  [key: string]: any;
}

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
  audioUrl?: string;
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
  protocols?: string[];
  startTime: string;
  endTime: string;
  signalStrength: number;
  modulation: string;
  location: string;
}

export interface SignalSummaryItem {
  label: string;
  value: number;
  trend?: string;
  trendPositive?: boolean;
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
