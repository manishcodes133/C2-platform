// import type { TcpClientStatus } from "../../../api/tcpListener";

// // -----------------------------------------------------------------------------
// // Stream types
// // -----------------------------------------------------------------------------
// export type StreamPacket = {
//   metadata: Record<string, unknown>;
//   signalData: Float32Array;
//   receivedAt: number;
// };

// export type StreamStats = {
//   packetsReceived: number;
//   totalBytes: number;
//   lastPacketTime: number;
//   averageFrequency: number;
//   averageAmplitude: number;
// };

// // -----------------------------------------------------------------------------
// // Signal / Spectrum types
// // -----------------------------------------------------------------------------
// export type SignalData = {
//   frequencies: number[];
//   power: number[];
// };

// // -----------------------------------------------------------------------------
// // Protocol types
// // -----------------------------------------------------------------------------
// export type ProtocolTheme = {
//   key: "tetrA" | "dmr" | "p25" | "nxdn" | "satcom" | "unknown";
//   label: string;
//   textColor: string;
//   background: string;
//   borderColor: string;
// };

// export type NormalizedFieldMap = Record<string, unknown>;

// export type RecentMessage = TcpClientStatus["recent_messages"][number];


import type { TcpClientStatus } from "../../../api/tcpListener";

// -----------------------------------------------------------------------------
// Stream types
// -----------------------------------------------------------------------------
export type StreamPacket = {
  metadata: Record<string, unknown>;
  signalData: Float32Array;
  receivedAt: number;
};

export type StreamStats = {
  packetsReceived: number;
  totalBytes: number;
  lastPacketTime: number;
  averageFrequency: number;
  averageAmplitude: number;
};

// -----------------------------------------------------------------------------
// Signal / Spectrum types
// -----------------------------------------------------------------------------
export type SignalData = {
  frequencies: number[];
  power: number[];
  sampleRate: number;
};

// -----------------------------------------------------------------------------
// Protocol types
// -----------------------------------------------------------------------------
export type ProtocolTheme = {
  key: "tetrA" | "dmr" | "p25" | "nxdn" | "satcom" | "unknown";
  label: string;
  textColor: string;
  background: string;
  borderColor: string;
};

export type NormalizedFieldMap = Record<string, unknown>;

export type RecentMessage = TcpClientStatus["recent_messages"][number];

// -----------------------------------------------------------------------------
// Windowing
// -----------------------------------------------------------------------------
export type WindowType = "hann" | "hamming" | "blackman" | "rectangular";

// -----------------------------------------------------------------------------
// Signal Source
// -----------------------------------------------------------------------------
export type ActiveSource = "live" | "wav" | "streamer" | "idle";

// Common interface — teeno sources yahi banayenge
export type SignalChunk = {
  samples: Float32Array;
  sampleRate: number;
  timestamp: number;
  centerFrequency?: number;
  modulation?: string;
  source: ActiveSource;
};

// -----------------------------------------------------------------------------
// Live Tab states
// -----------------------------------------------------------------------------
export type LiveState = "idle" | "connecting" | "connected" | "reconnecting" | "failed";

// -----------------------------------------------------------------------------
// WAV Tab states
// -----------------------------------------------------------------------------
export type WavState = "idle" | "loaded" | "playing" | "paused" | "finished";