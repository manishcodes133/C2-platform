 /**
 * AI Engine — pure TypeScript implementation of:
 * 1. Kalman Filter tracker (smooth noisy GPS + predict next position)
 * 2. Trajectory prediction (extrapolate N steps ahead)
 * 3. Behavior analysis (loitering, surveillance, attack path)
 * 4. Anomaly detection (speed spike, position jump, signal spike)
 * 5. Hybrid confidence scorer (rule-based + statistical)
 */

// ── Types ─────────────────────────────────────────────────────────────────────

export interface KalmanState {
  x: number; // lat
  y: number; // lon
  vx: number; // lat velocity
  vy: number; // lon velocity

  // 4x4 covariance (stored flat, row-major)
  P: number[];
}

export type BehaviorPattern =
  | "LOITERING"
  | "SURVEILLANCE"
  | "ATTACK_PATH"
  | "ERRATIC"
  | "NORMAL";

export interface AIAnalysis {
  smoothedLat: number;
  smoothedLon: number;
  predictedPath: [number, number][];
  behavior: BehaviorPattern;
  behaviorConf: number;
  anomalies: string[];
  aiConfidence: number;
  threatBoost: number;
}

// ── Kalman Filter ─────────────────────────────────────────────────────────────

const Q = 1e-5; // process noise
const R = 1e-4; // measurement noise

export function kalmanInit(
  lat: number,
  lon: number
): KalmanState {
  return {
    x: lat,
    y: lon,
    vx: 0,
    vy: 0,

    P: [
      1e-3,
      0,
      0,
      0,
      0,
      1e-3,
      0,
      0,
      0,
      0,
      1e-3,
      0,
      0,
      0,
      0,
      1e-3,
    ],
  };
}

export function kalmanUpdate(
  state: KalmanState,
  lat: number,
  lon: number,
  dt = 0.6
): KalmanState {
  // Predict
  const px = state.x + state.vx * dt;
  const py = state.y + state.vy * dt;

  const pvx = state.vx;
  const pvy = state.vy;

  // Predicted covariance (simplified diagonal)
  const P = [...state.P];

  P[0] += Q + dt * dt * P[10];
  P[5] += Q + dt * dt * P[15];
  P[10] += Q;
  P[15] += Q;

  // Innovation
  const ix = lat - px;
  const iy = lon - py;

  // Kalman gain
  const Kx = P[0] / (P[0] + R);
  const Ky = P[5] / (P[5] + R);
  const Kvx = P[10] / (P[10] + R);
  const Kvy = P[15] / (P[15] + R);

  return {
    x: px + Kx * ix,
    y: py + Ky * iy,

    vx: pvx + Kvx * ix * 0.3,
    vy: pvy + Kvy * iy * 0.3,

    P: [
      P[0] * (1 - Kx),
      0,
      0,
      0,

      0,
      P[5] * (1 - Ky),
      0,
      0,

      0,
      0,
      P[10] * (1 - Kvx),
      0,

      0,
      0,
      0,
      P[15] * (1 - Kvy),
    ],
  };
}

// ── Trajectory Prediction ────────────────────────────────────────────────────

export function predictPath(
  state: KalmanState,
  steps = 5,
  dt = 0.6
): [number, number][] {
  const path: [number, number][] = [];

  let s = { ...state };

  for (let i = 0; i < steps; i++) {
    s = {
      ...s,
      x: s.x + s.vx * dt,
      y: s.y + s.vy * dt,
    };

    path.push([s.x, s.y]);
  }

  return path;
}

// ── Behavior Analysis ─────────────────────────────────────────────────────────

function pathVariance(
  path: [number, number][]
): number {
  if (path.length < 3) {
    return 0;
  }

  const cx =
    path.reduce((s, p) => s + p[0], 0) /
    path.length;

  const cy =
    path.reduce((s, p) => s + p[1], 0) /
    path.length;

  return (
    path.reduce(
      (s, p) =>
        s +
        (p[0] - cx) ** 2 +
        (p[1] - cy) ** 2,
      0
    ) / path.length
  );
}

function pathDirectionChange(
  path: [number, number][]
): number {
  if (path.length < 3) {
    return 0;
  }

  let totalChange = 0;

  for (let i = 2; i < path.length; i++) {
    const dx1 =
      path[i - 1][0] -
      path[i - 2][0];

    const dy1 =
      path[i - 1][1] -
      path[i - 2][1];

    const dx2 =
      path[i][0] -
      path[i - 1][0];

    const dy2 =
      path[i][1] -
      path[i - 1][1];

    const dot =
      dx1 * dx2 +
      dy1 * dy2;

    const mag = Math.sqrt(
      (dx1 ** 2 + dy1 ** 2) *
      (dx2 ** 2 + dy2 ** 2)
    );

    if (mag > 0) {
      totalChange += Math.acos(
        Math.max(
          -1,
          Math.min(1, dot / mag)
        )
      );
    }
  }

  return (
    totalChange /
    (path.length - 2)
  );
}

export function analyzeBehavior(
  path: [number, number][],
  speed: number,
  doaDelta: number
): {
  pattern: BehaviorPattern;
  confidence: number;
} {
  if (path.length < 4) {
    return {
      pattern: "NORMAL",
      confidence: 0.5,
    };
  }

  const variance = pathVariance(path);
  const dirChange =
    pathDirectionChange(path);

  // Loitering
  if (
    variance < 1e-6 &&
    speed < 15
  ) {
    return {
      pattern: "LOITERING",
      confidence: 0.85,
    };
  }

  // Surveillance
  if (
    variance < 5e-6 &&
    dirChange > 0.3 &&
    speed > 10 &&
    speed < 40
  ) {
    return {
      pattern: "SURVEILLANCE",
      confidence: 0.75,
    };
  }

  // Attack path
  if (
    dirChange < 0.15 &&
    speed > 40
  ) {
    return {
      pattern: "ATTACK_PATH",
      confidence: 0.8,
    };
  }

  // Erratic
  if (dirChange > 0.8) {
    return {
      pattern: "ERRATIC",
      confidence: 0.7,
    };
  }

  return {
    pattern: "NORMAL",
    confidence: 0.55,
  };
}

// ── Anomaly Detection ─────────────────────────────────────────────────────────

export function detectAnomalies(
  speed: number,
  prevSpeed: number,
  signalDbm: number,
  prevSignalDbm: number,
  lat: number,
  lon: number,
  prevLat: number,
  prevLon: number
): string[] {
  const anomalies: string[] = [];

  // Speed spike
  if (
    prevSpeed > 0 &&
    Math.abs(speed - prevSpeed) > 30
  ) {
    anomalies.push(
      `Speed spike: ${prevSpeed.toFixed(
        0
      )}→${speed.toFixed(0)} km/h`
    );
  }

  // Signal spike
  if (
    Math.abs(
      signalDbm - prevSignalDbm
    ) > 15
  ) {
    anomalies.push(
      `Signal spike: ${prevSignalDbm.toFixed(
        0
      )}→${signalDbm.toFixed(0)} dBm`
    );
  }

  // Position jump
  const dist =
    Math.sqrt(
      (lat - prevLat) ** 2 +
      (lon - prevLon) ** 2
    ) / 0.009;

  if (dist > 5) {
    anomalies.push(
      `Position jump: ${dist.toFixed(
        1
      )} km`
    );
  }

  return anomalies;
}

// ── Threat boost from behavior ────────────────────────────────────────────────

const BEHAVIOR_BOOST: Record<
  BehaviorPattern,
  number
> = {
  ATTACK_PATH: 25,
  SURVEILLANCE: 15,
  LOITERING: 10,
  ERRATIC: 5,
  NORMAL: 0,
};

// ── Full AI analysis for one target ───────────────────────────────────────────

export interface TargetHistory {
  path: [number, number][];
  speeds: number[];
  signals: number[];
  kalman: KalmanState | null;
}

export function runAIAnalysis(
  lat: number,
  lon: number,
  speed: number,
  signalDbm: number,
  doaDelta: number,
  history: TargetHistory
): {
  analysis: AIAnalysis;
  updatedHistory: TargetHistory;
} {
  // ── Update Kalman ──────────────────────────────────────────────────────────

  const kalman = history.kalman
    ? kalmanUpdate(
        history.kalman,
        lat,
        lon
      )
    : kalmanInit(lat, lon);

  const smoothedLat = kalman.x;
  const smoothedLon = kalman.y;

  const predictedPath =
    predictPath(kalman);

  // ── Behavior ───────────────────────────────────────────────────────────────

  const {
    pattern,
    confidence: behaviorConf,
  } = analyzeBehavior(
    history.path,
    speed,
    doaDelta
  );

  // ── Anomalies ──────────────────────────────────────────────────────────────

  const prevPath =
    history.path[
      history.path.length - 1
    ];

  const prevLat =
    prevPath?.[0] ?? lat;

  const prevLon =
    prevPath?.[1] ?? lon;

  const prevSpeed =
    history.speeds[
      history.speeds.length - 1
    ] ?? speed;

  const prevSignal =
    history.signals[
      history.signals.length - 1
    ] ?? signalDbm;

  // IMPORTANT: calculate anomalies before using anomalies.length
  const anomalies = detectAnomalies(
    speed,
    prevSpeed,
    signalDbm,
    prevSignal,
    lat,
    lon,
    prevLat,
    prevLon
  );

  // ── AI confidence boost ───────────────────────────────────────────────────

  const threatBoost =
    BEHAVIOR_BOOST[pattern] +
    anomalies.length * 5;

  const aiConfidence = Math.min(
    100,
    Math.round(
      behaviorConf * 100 +
      threatBoost
    )
  );

  // ── Update history ─────────────────────────────────────────────────────────

  const updatedHistory: TargetHistory = {
    path: [
      ...history.path.slice(-30),
      [lat, lon],
    ],

    speeds: [
      ...history.speeds.slice(-30),
      speed,
    ],

    signals: [
      ...history.signals.slice(-30),
      signalDbm,
    ],

    kalman,
  };

  // ── Result ─────────────────────────────────────────────────────────────────

  return {
    analysis: {
      smoothedLat,
      smoothedLon,
      predictedPath,
      behavior: pattern,
      behaviorConf,
      anomalies,
      aiConfidence,
      threatBoost,
    },

    updatedHistory,
  };
}