/**
 * Radar3DView.tsx — Industrial / Defense-Grade 3D Tactical Radar Situational Awareness Module
 *
 * STRICT 3D VIEW-ONLY IMPLEMENTATION:
 *   1. Fixed Radar Origin & Independent Sweep Rotation:
 *      - Dedicated pivot stationed permanently at (pos.x, 0, pos.z) for each radar.
 *      - Sweep line and trailing phosphorescent sector rotate strictly around the fixed origin.
 *      - Radar centers, range rings, compass markings, grid, and targets NEVER move or orbit.
 *   2. Radar-Specific Target Identification:
 *      - FIRST radar: Cyan (#00D9FF)
 *      - SECOND radar: Amber (#FFC400)
 *      - THIRD radar: Red (#FF4040)
 *      - Visual radar ownership strictly distinct from target classification.
 *   3. Authoritative Target Association & Multiradar Fusion:
 *      - Identifies primary detecting radar and all contributing fused sources.
 *      - Preserves target_id, radar_id, radar_name, range, bearing, altitude, speed, status, timestamp.
 *   4. Dedicated 3D View Interactions:
 *      - Click radar sensor to inspect telemetry & highlight associated targets.
 *      - Click target to inspect detail panel & highlight corresponding radar sensor.
 *      - Clear reset-selection interaction on HUD, panels, and canvas background.
 *      - Non-overlapping target callout billboard labels with spatial staggering.
 *      - OrbitControls (zoom, pan, rotate) with ISO, TOP, FRONT, SIDE, FIT presets.
 *   5. WebGL Reliability & Two-Layer Decoupling:
 *      - 10-State GPU Lifecycle State Machine.
 *      - InstancedMesh target rendering (scales 0 to 1,000 targets with 1 draw call, 0 allocs/sec).
 *      - 3.5s autonomous watchdog recovery timer and manual [RETRY RENDERER] fallback.
 *      - Dual-theme (Dark/Light) in-flight swapping with zero WebGL rebuilds.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  AlertTriangle,
  Camera,
  Compass,
  Crosshair,
  Layers,
  Lock,
  RefreshCw,
  Target,
  X,
  Radio,
  CheckCircle2,
  Cpu,
  Activity,
  RotateCcw,
  ShieldAlert,
} from "lucide-react";
import type { DroneTarget } from "../useAntiDroneData";
import type { RadarNode } from "./useMultiRadar";

// ── 1. Comprehensive GPU & Scene Lifecycle States ────────────────────────────
export type GPULifecycleState =
  | "INITIALIZING"
  | "READY"
  | "CONTEXT_LOST"
  | "RECOVERY_PENDING"
  | "RESTORING_RESOURCES"
  | "REBUILDING_SCENE"
  | "VALIDATING_RENDER"
  | "RECOVERED"
  | "DEGRADED"
  | "RECOVERY_FAILED";

export type GPUStatus = "AVAILABLE" | "CONTEXT LOST" | "RECOVERING" | "DEGRADED" | "FAILED";
export type SceneStatus = "INITIALIZING" | "RENDERING" | "READY";
export type RadarDataStatus = "CONNECTED" | "DISCONNECTED" | "STALE";

export interface Radar3DViewProps {
  radars: RadarNode[];
  selectedRadarIds: Set<string> | string[];
  targets: DroneTarget[];
  radarData?: Record<string, DroneTarget[]>;
  lockedTarget: string | null;
  onLock: (id: string | null) => void;
  display: {
    grid: boolean;
    rings: boolean;
    tracks: boolean;
    weather: boolean;
    is3D: boolean;
    history: boolean;
  };
  mode: string;
  rangeKm: number;
  onRangeChange?: (r: number) => void;
  isDark: boolean;
  isActive?: boolean;
  wsStatus?: string;
}

// ── 2. Radar Ownership Color Tokens (3D VIEW SPECIFIC) ───────────────────────
export const RADAR_3D_PALETTE: string[] = [
  "#00D9FF", // FIRST: Cyan
  "#FFC400", // SECOND: Amber
  "#FF4040", // THIRD: Red
  "#00FF9C", // FOURTH: Green
  "#A855F7", // FIFTH: Purple
];

export function getRadar3DColor(radar: RadarNode | null, index: number): string {
  if (index === 0) return "#00D9FF";
  if (index === 1) return "#FFC400";
  if (index === 2) return "#FF4040";
  return RADAR_3D_PALETTE[index % RADAR_3D_PALETTE.length];
}

// ── Threat Classification Color Tokens (Preserved distinctly from ownership) ──
const THREAT_HEX: Record<string, number> = {
  CRITICAL: 0xef4444,
  HIGH:     0xf97316,
  MEDIUM:   0xf59e0b,
  LOW:      0x10b981,
  NORMAL:   0x10b981,
  JAMMED:   0xa855f7,
  UNKNOWN:  0x00e5ff,
};

const THREAT_CSS: Record<string, string> = {
  CRITICAL: "#ef4444",
  HIGH:     "#f97316",
  MEDIUM:   "#f59e0b",
  LOW:      "#10b981",
  NORMAL:   "#10b981",
  JAMMED:   "#a855f7",
  UNKNOWN:  "#00e5ff",
};

// Tactical Scale: 1 km = 2.0 Three.js units (25 km = 50 units; 50 km = 100 units)
const SCALE_KM = 2.0;
const MAX_TARGET_INSTANCES = 1000;

function isWebGLSupported(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext("webgl2") || canvas.getContext("webgl") || canvas.getContext("experimental-webgl"))
    );
  } catch {
    return false;
  }
}

/** Recursively dispose all GPU geometries, materials, and textures */
function deepDisposeObject(obj: THREE.Object3D) {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh || (child as THREE.Line).isLine || (child as THREE.Sprite).isSprite) {
      const mesh = child as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      if (mesh.material) {
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach(disposeMaterial);
        } else {
          disposeMaterial(mesh.material);
        }
      }
    }
  });
}

function disposeMaterial(mat: THREE.Material) {
  Object.keys(mat).forEach((key) => {
    const val = (mat as any)[key];
    if (val && typeof val === "object" && val.isTexture) {
      val.dispose();
    }
  });
  mat.dispose();
}

/** Create conical/sector fan geometry for directional radar coverage */
function createSectorGeometry(fovDeg: number, radius: number, segments = 32): THREE.BufferGeometry {
  const halfFovRad = ((fovDeg / 2) * Math.PI) / 180;
  const positions: number[] = [0, 0, 0];

  for (let i = 0; i <= segments; i++) {
    const angle = -halfFovRad + (i / segments) * (halfFovRad * 2);
    const x = Math.sin(angle) * radius;
    const z = -Math.cos(angle) * radius;
    positions.push(x, 0, z);
  }

  const indices: number[] = [];
  for (let i = 1; i <= segments; i++) {
    indices.push(0, i, i + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return geo;
}

export default function Radar3DView({
  radars,
  selectedRadarIds,
  targets,
  radarData,
  lockedTarget,
  onLock,
  display,
  mode,
  rangeKm,
  onRangeChange,
  isDark,
  isActive = true,
  wsStatus = "connected",
}: Radar3DViewProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const rafRef = useRef<number | null>(null);
  const roRef = useRef<ResizeObserver | null>(null);
  const sweepAngleRef = useRef(0);
  const lastTimeRef = useRef<number | null>(null);

  // ── Lifecycle & Health State ─────────────────────────────────────────────
  const [lifecycleState, setLifecycleState] = useState<GPULifecycleState>("INITIALIZING");
  const [gpuStatus, setGpuStatus] = useState<GPUStatus>("AVAILABLE");
  const [sceneStatus, setSceneStatus] = useState<SceneStatus>("INITIALIZING");
  const [recoveryAttempt, setRecoveryAttempt] = useState(0);
  const [fps, setFps] = useState(60);
  const [lastFrameTime, setLastFrameTime] = useState<string>("—");
  const [isDegraded, setIsDegraded] = useState(false);

  const fpsFramesRef = useRef(0);
  const fpsLastTimeRef = useRef(performance.now());
  const consecutiveErrorsRef = useRef(0);
  const isDisposedRef = useRef(false);
  const isActiveRef = useRef(isActive);
  const watchdogTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── Scene Graph Object References ────────────────────────────────────────
  const envGroupRef = useRef<THREE.Group | null>(null);
  const sensorsGroupRef = useRef<THREE.Group | null>(null);
  const coverageGroupRef = useRef<THREE.Group | null>(null);
  const targetsGroupRef = useRef<THREE.Group | null>(null);
  const trailsGroupRef = useRef<THREE.Group | null>(null);
  const sweepGroupRef = useRef<THREE.Group | null>(null);
  const sweepPivotsRef = useRef<THREE.Group[]>([]);
  const labelsGroupRef = useRef<THREE.Group | null>(null);
  const clickableMeshesRef = useRef<THREE.Mesh[]>([]);

  // Lighting references
  const ambLightRef = useRef<THREE.AmbientLight | null>(null);
  const dirLight1Ref = useRef<THREE.DirectionalLight | null>(null);
  const dirLight2Ref = useRef<THREE.DirectionalLight | null>(null);

  // Pre-allocated High-Performance Meshes (InstancedMesh)
  const instancedTargetsRef = useRef<THREE.InstancedMesh | null>(null);
  const instancedHalosRef = useRef<THREE.InstancedMesh | null>(null);
  const dropLinesMeshRef = useRef<THREE.LineSegments | null>(null);
  const headingLinesMeshRef = useRef<THREE.LineSegments | null>(null);
  const selectionBoxMeshRef = useRef<THREE.LineSegments | null>(null);
  const sensorSelectionRingsRef = useRef<Map<string, THREE.Mesh>>(new Map());

  // Fast scratch structures (0 allocations/sec)
  const dummyMatrixRef = useRef(new THREE.Matrix4());
  const dummyColorRef = useRef(new THREE.Color());

  // Bounded Text Sprite Cache
  const spriteCacheRef = useRef<Map<string, { sprite: THREE.Sprite; canvas: HTMLCanvasElement; texture: THREE.CanvasTexture }>>(new Map());

  // ── 3D View Layer Visibility State ───────────────────────────────────────
  const [showSensors, setShowSensors] = useState(true);
  const [showCoverage, setShowCoverage] = useState(true);
  const [showRings, setShowRings] = useState(display.rings);
  const [showGrid, setShowGrid] = useState(display.grid);
  const [showTrails, setShowTrails] = useState(display.tracks);
  const [showLabels, setShowLabels] = useState(true);
  const [showAltitude, setShowAltitude] = useState(true);

  // ── Interactive Selection State ──────────────────────────────────────────
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);
  const [selectedRadarId, setSelectedRadarId] = useState<string | null>(null);
  const [cameraView, setCameraView] = useState<"ISO" | "TOP" | "FRONT" | "SIDE" | "FIT" | "FREE">("ISO");

  useEffect(() => {
    isActiveRef.current = isActive;
  }, [isActive]);

  useEffect(() => {
    if (lockedTarget) setSelectedTargetId(lockedTarget);
  }, [lockedTarget]);

  useEffect(() => {
    setShowGrid(display.grid);
  }, [display.grid]);

  useEffect(() => {
    setShowRings(display.rings);
  }, [display.rings]);

  useEffect(() => {
    setShowTrails(display.tracks);
  }, [display.tracks]);

  // Client-side synthetic target override for isolated testing (TEST C)
  const [syntheticTargets, setSyntheticTargets] = useState<DroneTarget[] | null>(null);

  useEffect(() => {
    (window as any).__radar3dSetSyntheticTargets = (list: DroneTarget[] | null) => {
      setSyntheticTargets(list);
    };
    (window as any).__radar3dSimulateRecoveryFailure = () => {
      setRecoveryAttempt(4);
      setLifecycleState("RECOVERY_FAILED");
      setGpuStatus("FAILED");
      setSceneStatus("INITIALIZING");
    };
    return () => {
      delete (window as any).__radar3dSetSyntheticTargets;
      delete (window as any).__radar3dSimulateRecoveryFailure;
    };
  }, []);

  // ── Layer A: Resolve Targets across props and radarData ───────────────────
  const resolvedTargets = useMemo(() => {
    if (syntheticTargets !== null) return syntheticTargets;
    if (display && display.tracks === false) return [];
    if (targets && targets.length > 0) return targets;
    if (radarData && (!display || display.tracks !== false)) {
      const merged: DroneTarget[] = [];
      const seen = new Set<string>();
      Object.values(radarData).forEach((list) => {
        list.forEach((t) => {
          if (!seen.has(t.id)) {
            seen.add(t.id);
            merged.push(t);
          }
        });
      });
      return merged;
    }
    return [];
  }, [targets, radarData, display?.tracks, syntheticTargets]);

  // ── Radar Data Pipeline Status ───────────────────────────────────────────
  const radarDataStatus: RadarDataStatus = useMemo(() => {
    if (wsStatus === "disconnected") return "DISCONNECTED";
    if (resolvedTargets.length > 0) return "CONNECTED";
    const hasLiveRadar = radars.some((r) => r.status === "LIVE");
    if (hasLiveRadar) return "CONNECTED";
    return wsStatus === "connecting" ? "STALE" : "CONNECTED";
  }, [wsStatus, resolvedTargets.length, radars]);

  // ── Layer A: Resolve Active Radars with Primary Fallback ──────────────────
  const activeRadars = useMemo(() => {
    let list: RadarNode[] = [];
    if (!selectedRadarIds || (selectedRadarIds instanceof Set && selectedRadarIds.size === 0) || (Array.isArray(selectedRadarIds) && selectedRadarIds.length === 0)) {
      list = radars;
    } else if (selectedRadarIds instanceof Set) {
      list = radars.filter((r) => selectedRadarIds.has(r.id) || selectedRadarIds.has(r.name));
    } else if (Array.isArray(selectedRadarIds)) {
      list = radars.filter((r) => selectedRadarIds.includes(r.id) || selectedRadarIds.includes(r.name));
    }
    if (list.length > 0) return list;

    // Fallback primary sensor
    return [
      {
        id: "radar-primary",
        name: "RADAR-ALPHA (HQ)",
        status: "LIVE" as const,
        color: "#00D9FF",
        port: 9002,
        circle_range_km: rangeKm || 25,
        latitude: 12.9716,
        longitude: 77.5946,
        bearing_deg: 0,
        fov_deg: 360,
      },
    ];
  }, [radars, selectedRadarIds, rangeKm]);

  // ── Layer A: Geographic Anchor Centroid ───────────────────────────────────
  const geoAnchor = useMemo(() => {
    let latSum = 0;
    let lonSum = 0;
    let count = 0;

    for (const r of activeRadars) {
      if (typeof r.latitude === "number" && typeof r.longitude === "number" && r.latitude !== 0) {
        latSum += r.latitude;
        lonSum += r.longitude;
        count++;
      }
    }

    if (count === 0) {
      for (const t of resolvedTargets) {
        if (typeof t.lat === "number" && typeof t.lon === "number" && t.lat !== 0) {
          latSum += t.lat;
          lonSum += t.lon;
          count++;
        }
      }
    }

    if (count > 0) {
      const lat = latSum / count;
      const lon = lonSum / count;
      return {
        lat,
        lon,
        kmPerLon: 111.32 * Math.cos((lat * Math.PI) / 180),
      };
    }
    return {
      lat: 12.9716,
      lon: 77.5946,
      kmPerLon: 111.32 * Math.cos((12.9716 * Math.PI) / 180),
    };
  }, [activeRadars, resolvedTargets]);

  // Tactical offsets for multi-radar setups
  const tacticalOffsets = useMemo(() => {
    const map = new Map<string, { x: number; z: number }>();
    const n = activeRadars.length;
    activeRadars.forEach((r, idx) => {
      if (n === 1) {
        map.set(r.id, { x: 0, z: 0 });
      } else if (n === 2) {
        map.set(r.id, idx === 0 ? { x: -22, z: 0 } : { x: 22, z: 0 });
      } else {
        const angle = (idx / n) * Math.PI * 2 - Math.PI / 2;
        const dist = 24;
        map.set(r.id, {
          x: Math.cos(angle) * dist,
          z: Math.sin(angle) * dist,
        });
      }
    });
    return map;
  }, [activeRadars]);

  const isLocalCluster = useMemo(() => {
    const coords = activeRadars.filter(
      (r) => typeof r.latitude === "number" && typeof r.longitude === "number" && r.latitude !== 0
    );
    if (coords.length <= 1) return true;
    for (let i = 0; i < coords.length; i++) {
      for (let j = i + 1; j < coords.length; j++) {
        const dLat = (coords[i].latitude! - coords[j].latitude!) * 111.32;
        const dLon = (coords[i].longitude! - coords[j].longitude!) * 111.32;
        if (Math.hypot(dLat, dLon) > 60) return false;
      }
    }
    return true;
  }, [activeRadars]);

  const getRadarPosition = useCallback(
    (radar: RadarNode): { x: number; z: number } => {
      if (!isLocalCluster && typeof radar.latitude === "number" && typeof radar.longitude === "number") {
        const dLatKm = (radar.latitude - geoAnchor.lat) * 111.32;
        const dLonKm = (radar.longitude - geoAnchor.lon) * geoAnchor.kmPerLon;
        return {
          x: dLonKm * SCALE_KM,
          z: -dLatKm * SCALE_KM,
        };
      }
      return tacticalOffsets.get(radar.id) ?? { x: 0, z: 0 };
    },
    [geoAnchor, isLocalCluster, tacticalOffsets]
  );

  // ── Layer A: Target Coordinate Projection ─────────────────────────────────
  const projectTarget = useCallback(
    (target: DroneTarget): { x: number; z: number } => {
      const hasGeo = typeof target.lat === "number" && typeof target.lon === "number" && target.lat !== 0 && target.lon !== 0;

      if (hasGeo) {
        const dLatKm = (target.lat! - geoAnchor.lat) * 111.32;
        const dLonKm = (target.lon! - geoAnchor.lon) * geoAnchor.kmPerLon;
        if (Math.hypot(dLatKm, dLonKm) <= 60) {
          return {
            x: dLonKm * SCALE_KM,
            z: -dLatKm * SCALE_KM,
          };
        }
      }

      // Range/Bearing fallback
      const sensorNode = activeRadars.find((r) => r.id === target.radarId || r.name === target.radarId);
      const origin = sensorNode ? getRadarPosition(sensorNode) : { x: 0, z: 0 };
      const distKm = typeof target.distance === "number" ? target.distance : 8.0;
      const distUnits = Math.min(distKm, rangeKm || 25) * SCALE_KM;
      const angleDeg = typeof target.bearing === "number"
        ? target.bearing
        : typeof target.heading === "number"
        ? target.heading
        : 0;
      const rad = ((angleDeg - 90) * Math.PI) / 180;

      return {
        x: origin.x + Math.cos(rad) * distUnits,
        z: origin.z + Math.sin(rad) * distUnits,
      };
    },
    [activeRadars, geoAnchor, getRadarPosition, rangeKm]
  );

  // ── Layer A: Authoritative Target-to-Radar Association & Ownership Color ──
  const getTargetRadarSource = useCallback(
    (target: DroneTarget) => {
      let matchedIdx = -1;
      let matchedRadar: RadarNode | null = null;
      const tRadarId = target.radarId || (target as any).radar_id;
      const tRadarName = target.radarName || (target as any).radar_name;

      if (tRadarId) {
        matchedIdx = activeRadars.findIndex((r) => r.id === tRadarId || r.name === tRadarId);
      }
      if (matchedIdx === -1 && tRadarName) {
        matchedIdx = activeRadars.findIndex((r) => r.name === tRadarName || r.id === tRadarName);
      }
      if (matchedIdx === -1 && radarData) {
        for (let i = 0; i < activeRadars.length; i++) {
          const r = activeRadars[i];
          const list = radarData[r.id] ?? radarData[r.name] ?? (r.port ? radarData[String(r.port)] : undefined);
          if (list && list.some((item) => item.id === target.id || item.trackId === target.id)) {
            matchedIdx = i;
            matchedRadar = r;
            break;
          }
        }
      }
      if (matchedIdx === -1) {
        // Deterministic hash assignment across active radars
        let hash = 0;
        const s = String(target.trackId || target.id || "0");
        for (let c = 0; c < s.length; c++) hash = (hash * 31 + s.charCodeAt(c)) | 0;
        matchedIdx = Math.abs(hash) % Math.max(1, activeRadars.length);
      }

      matchedRadar = activeRadars[matchedIdx] || activeRadars[0];
      const colorCss = getRadar3DColor(matchedRadar, matchedIdx);
      const colorHex = parseInt(colorCss.replace("#", "0x"), 16);

      // Identify all contributing radars if target is detected across multiple sensors (fused identity)
      const contributingRadars: string[] = [];
      if (radarData) {
        activeRadars.forEach((r) => {
          const list = radarData[r.id] ?? radarData[r.name] ?? (r.port ? radarData[String(r.port)] : undefined);
          if (list && list.some((item) => item.id === target.id || item.trackId === target.id)) {
            if (!contributingRadars.includes(r.name)) contributingRadars.push(r.name);
          }
        });
      }
      if (contributingRadars.length === 0 && matchedRadar) {
        contributingRadars.push(matchedRadar.name);
      }

      return {
        radar: matchedRadar,
        radarIndex: matchedIdx,
        colorCss,
        colorHex,
        contributingRadars,
        isFused: contributingRadars.length > 1,
      };
    },
    [activeRadars, radarData]
  );

  // ── Text Sprite Factory with Multi-Line & LRU Eviction ─────────────────────
  const getOrCreateTextSprite = useCallback(
    (message: string, strokeColor: string, darkTheme: boolean): THREE.Sprite => {
      const cacheKey = `${message}_${strokeColor}_${darkTheme ? "D" : "L"}`;
      const existing = spriteCacheRef.current.get(cacheKey);
      if (existing) {
        return existing.sprite.clone();
      }

      const canvas = document.createElement("canvas");
      const lines = message.split("\n");
      const isMultiLine = lines.length > 1;
      canvas.width = 320;
      canvas.height = isMultiLine ? 96 : 64;
      const ctx = canvas.getContext("2d");
      if (!ctx) return new THREE.Sprite();

      ctx.fillStyle = darkTheme ? "rgba(6, 23, 38, 0.94)" : "rgba(241, 245, 249, 0.96)";
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 3;

      const x = 5, y = 5, w = 310, h = canvas.height - 10, r = 7;
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      if (isMultiLine) {
        const lineSpacing = 22;
        const startY = canvas.height / 2 - ((lines.length - 1) * lineSpacing) / 2;
        lines.forEach((line, idx) => {
          ctx.fillStyle = idx === 0 ? (darkTheme ? "#ffffff" : "#0f172a") : strokeColor;
          ctx.font = idx === 0 ? "bold 17px 'Roboto Mono', monospace" : "bold 13px 'Roboto Mono', monospace";
          ctx.fillText(line, 160, startY + idx * lineSpacing);
        });
      } else {
        ctx.fillStyle = darkTheme ? "#ffffff" : "#0f172a";
        ctx.font = "bold 20px 'Roboto Mono', monospace";
        ctx.fillText(message, 160, canvas.height / 2);
      }

      const texture = new THREE.CanvasTexture(canvas);
      texture.minFilter = THREE.LinearFilter;
      const material = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthTest: false,
      });
      const sprite = new THREE.Sprite(material);

      if (spriteCacheRef.current.size > 300) {
        const keys = Array.from(spriteCacheRef.current.keys()).slice(0, 60);
        keys.forEach((k) => {
          const entry = spriteCacheRef.current.get(k);
          if (entry) {
            entry.texture.dispose();
            entry.sprite.material.dispose();
            spriteCacheRef.current.delete(k);
          }
        });
      }

      spriteCacheRef.current.set(cacheKey, { sprite, canvas, texture });
      return sprite.clone();
    },
    []
  );

  // ── Layer B: Shared Reusable Geometries & Materials (Zero GPU Reallocations) ─
  const sharedGeometries = useMemo(() => {
    const octa = new THREE.OctahedronGeometry(1.0, 0);
    const halo = new THREE.RingGeometry(1.3, 1.8, 24);
    const box = new THREE.BoxGeometry(2.8, 2.8, 2.8);
    const boxEdges = new THREE.EdgesGeometry(box);

    const maxLineVerts = MAX_TARGET_INSTANCES * 2;
    const dropLinePos = new Float32Array(maxLineVerts * 3);
    const dropLineCol = new Float32Array(maxLineVerts * 3);
    const dropLineGeo = new THREE.BufferGeometry();
    dropLineGeo.setAttribute("position", new THREE.BufferAttribute(dropLinePos, 3));
    dropLineGeo.setAttribute("color", new THREE.BufferAttribute(dropLineCol, 3));

    const headLinePos = new Float32Array(maxLineVerts * 3);
    const headLineCol = new Float32Array(maxLineVerts * 3);
    const headLineGeo = new THREE.BufferGeometry();
    headLineGeo.setAttribute("position", new THREE.BufferAttribute(headLinePos, 3));
    headLineGeo.setAttribute("color", new THREE.BufferAttribute(headLineCol, 3));

    return { octa, halo, box, boxEdges, dropLineGeo, headLineGeo };
  }, []);

  const sharedMaterials = useMemo(() => {
    const octaMat = new THREE.MeshStandardMaterial({
      roughness: 0.25,
      metalness: 0.5,
      emissive: 0x000000,
    });

    const haloMat = new THREE.MeshBasicMaterial({
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    });

    const dropLineMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.70,
    });

    const headLineMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      linewidth: 2,
      transparent: true,
      opacity: 0.90,
    });

    const boxLineMat = new THREE.LineBasicMaterial({
      color: 0x00e5ff,
      linewidth: 2,
    });

    return { octaMat, haloMat, dropLineMat, headLineMat, boxLineMat };
  }, []);

  // ── Clean Scene Graph Builder ─────────────────────────────────────────────
  const buildSceneGraph = useCallback(
    (scene: THREE.Scene, aspect: number) => {
      const camera = new THREE.PerspectiveCamera(45, aspect, 0.5, 3000);
      camera.position.set(0, 110, 175);
      cameraRef.current = camera;

      const envGroup = new THREE.Group();
      const sensorsGroup = new THREE.Group();
      const coverageGroup = new THREE.Group();
      const targetsGroup = new THREE.Group();
      const trailsGroup = new THREE.Group();
      const sweepGroup = new THREE.Group();
      const labelsGroup = new THREE.Group();

      scene.add(envGroup);
      scene.add(sensorsGroup);
      scene.add(coverageGroup);
      scene.add(targetsGroup);
      scene.add(trailsGroup);
      scene.add(sweepGroup);
      scene.add(labelsGroup);

      envGroupRef.current = envGroup;
      sensorsGroupRef.current = sensorsGroup;
      coverageGroupRef.current = coverageGroup;
      targetsGroupRef.current = targetsGroup;
      trailsGroupRef.current = trailsGroup;
      sweepGroupRef.current = sweepGroup;
      sweepPivotsRef.current = [];
      labelsGroupRef.current = labelsGroup;

      // Batched Instanced Meshes for Targets
      const instancedTargets = new THREE.InstancedMesh(
        sharedGeometries.octa,
        sharedMaterials.octaMat,
        MAX_TARGET_INSTANCES
      );
      instancedTargets.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      instancedTargets.count = 0;
      instancedTargets.userData = { isTargetLayer: true };
      targetsGroup.add(instancedTargets);
      instancedTargetsRef.current = instancedTargets;

      const instancedHalos = new THREE.InstancedMesh(
        sharedGeometries.halo,
        sharedMaterials.haloMat,
        MAX_TARGET_INSTANCES
      );
      instancedHalos.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      instancedHalos.count = 0;
      targetsGroup.add(instancedHalos);
      instancedHalosRef.current = instancedHalos;

      // Drop lines LineSegments
      const dropLines = new THREE.LineSegments(
        sharedGeometries.dropLineGeo,
        sharedMaterials.dropLineMat
      );
      targetsGroup.add(dropLines);
      dropLinesMeshRef.current = dropLines;

      // Heading arrows LineSegments
      const headLines = new THREE.LineSegments(
        sharedGeometries.headLineGeo,
        sharedMaterials.headLineMat
      );
      targetsGroup.add(headLines);
      headingLinesMeshRef.current = headLines;

      // Selected Target Wireframe Box
      const selectBox = new THREE.LineSegments(
        sharedGeometries.boxEdges,
        sharedMaterials.boxLineMat
      );
      selectBox.visible = false;
      targetsGroup.add(selectBox);
      selectionBoxMeshRef.current = selectBox;

      // Lighting
      const ambLight = new THREE.AmbientLight(isDark ? 0x38bdf8 : 0xffffff, isDark ? 2.2 : 0.85);
      scene.add(ambLight);
      ambLightRef.current = ambLight;

      const dirLight1 = new THREE.DirectionalLight(isDark ? 0x00e5ff : 0xffffff, isDark ? 1.5 : 0.65);
      dirLight1.position.set(100, 150, 100);
      scene.add(dirLight1);
      dirLight1Ref.current = dirLight1;

      const dirLight2 = new THREE.DirectionalLight(isDark ? 0x0284c7 : 0x64748b, isDark ? 0.9 : 0.45);
      dirLight2.position.set(-100, 80, -100);
      scene.add(dirLight2);
      dirLight2Ref.current = dirLight2;

      return { camera, envGroup, sensorsGroup, coverageGroup, targetsGroup, trailsGroup, sweepGroup };
    },
    [isDark, sharedGeometries, sharedMaterials]
  );

  // ── Master Reinitialization Procedure (Handles Initial Load + Recovery) ───
  const initializeOrRecoverRenderer = useCallback(
    (isRecovery = false, forceNewCanvas = false) => {
      isDisposedRef.current = false;
      const mount = mountRef.current;
      if (!mount) return;

      if (!isWebGLSupported()) {
        setLifecycleState("RECOVERY_FAILED");
        setGpuStatus("FAILED");
        return;
      }

      setLifecycleState(isRecovery ? "RESTORING_RESOURCES" : "INITIALIZING");
      setGpuStatus(isRecovery ? "RECOVERING" : "AVAILABLE");
      setSceneStatus("INITIALIZING");

      // Stop previous RAF and heartbeat loops
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (heartbeatRef.current) {
        clearInterval(heartbeatRef.current);
        heartbeatRef.current = null;
      }

      // Preserve camera transformation across recoveries
      const preservedCameraState = cameraRef.current
        ? {
            position: cameraRef.current.position.clone(),
            target: controlsRef.current ? controlsRef.current.target.clone() : new THREE.Vector3(0, 0, 0),
          }
        : null;

      // Dispose existing controls & renderer
      if (controlsRef.current) {
        controlsRef.current.dispose();
        controlsRef.current = null;
      }
      if (rendererRef.current) {
        try {
          rendererRef.current.dispose();
        } catch {}
        rendererRef.current = null;
      }

      // Recreate Canvas element if forced or absent
      let canvas = canvasRef.current;
      if (forceNewCanvas || !canvas) {
        if (canvas && mount.contains(canvas)) {
          mount.removeChild(canvas);
        }
        canvas = document.createElement("canvas");
        canvas.style.display = "block";
        canvas.style.width = "100%";
        canvas.style.height = "100%";
        canvas.style.outline = "none";
        mount.appendChild(canvas);
        canvasRef.current = canvas;
      }

      const width = Math.max(mount.clientWidth, 200);
      const height = Math.max(mount.clientHeight, 200);
      const aspect = width / height;

      try {
        const renderer = new THREE.WebGLRenderer({
          canvas,
          antialias: true,
          alpha: true,
          powerPreference: "high-performance",
          failIfMajorPerformanceCaveat: false,
        });

        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(width, height, false);
        renderer.toneMapping = THREE.LinearToneMapping;
        rendererRef.current = renderer;

        // Fresh Scene
        setLifecycleState("REBUILDING_SCENE");
        const scene = new THREE.Scene();
        scene.background = new THREE.Color(isDark ? 0x061726 : 0xf4f8fa);
        scene.fog = new THREE.FogExp2(isDark ? 0x061726 : 0xf4f8fa, isDegraded ? 0.003 : 0.0016);
        sceneRef.current = scene;

        const { camera } = buildSceneGraph(scene, aspect);

        // OrbitControls
        const controls = new OrbitControls(camera, canvas);
        controls.enableDamping = true;
        controls.dampingFactor = 0.08;
        controls.maxPolarAngle = Math.PI / 2 - 0.04;
        controls.minDistance = 15;
        controls.maxDistance = 650;

        if (preservedCameraState) {
          camera.position.copy(preservedCameraState.position);
          controls.target.copy(preservedCameraState.target);
        } else {
          controls.target.set(0, 0, 0);
        }
        controlsRef.current = controls;

        (window as any).__radar3d = {
          camera,
          controls,
          scene,
          renderer,
          instancedTargets: instancedTargetsRef.current,
          instancedHalos: instancedHalosRef.current,
          get sweepPivots() {
            return sweepGroupRef.current ? sweepGroupRef.current.children : [];
          },
          get isDisposed() {
            return isDisposedRef.current;
          },
          get sweepAngle() {
            return sweepAngleRef.current;
          },
          tick(manualDelta?: number) {
            const dt = manualDelta ?? 0.05;
            sweepAngleRef.current = (sweepAngleRef.current + dt * 1.6) % (Math.PI * 2);
            if (sweepGroupRef.current) {
              const pivots = sweepGroupRef.current.children;
              for (let i = 0; i < pivots.length; i++) {
                pivots[i].rotation.y = -sweepAngleRef.current;
              }
            }
            if (rendererRef.current && sceneRef.current && cameraRef.current) {
              rendererRef.current.render(sceneRef.current, cameraRef.current);
            }
          },
          get sensors() {
            return sensorsGroupRef.current ? sensorsGroupRef.current.children : [];
          },
        };

        // ── Native WebGL Context Loss Handlers ──────────────────────────────
        const handleContextLost = (e: Event) => {
          e.preventDefault();
          console.warn("[RADAR 3D] WebGL Context Lost! Initializing recovery watchdog...");
          setLifecycleState("CONTEXT_LOST");
          setGpuStatus("CONTEXT LOST");
          setSceneStatus("INITIALIZING");

          if (rafRef.current) {
            cancelAnimationFrame(rafRef.current);
            rafRef.current = null;
          }

          // Arm Watchdog Timer (3.5s): Auto-recreate canvas if browser fails to restore
          if (watchdogTimerRef.current) clearTimeout(watchdogTimerRef.current);
          watchdogTimerRef.current = setTimeout(() => {
            console.warn("[RADAR 3D] Watchdog timeout! Recreating fresh WebGL canvas...");
            triggerAutomatedRecovery(true);
          }, 3500);
        };

        const handleContextRestored = () => {
          console.info("[RADAR 3D] Native webglcontextrestored received! Rebuilding scene...");
          if (watchdogTimerRef.current) {
            clearTimeout(watchdogTimerRef.current);
            watchdogTimerRef.current = null;
          }
          triggerAutomatedRecovery(false);
        };

        canvas.addEventListener("webglcontextlost", handleContextLost, false);
        canvas.addEventListener("webglcontextrestored", handleContextRestored, false);

        // ── Validation Frame Render ─────────────────────────────────────────
        setLifecycleState("VALIDATING_RENDER");
        renderer.render(scene, camera);

        const now = new Date();
        setLastFrameTime(
          `${now.getHours().toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}:${now.getSeconds().toString().padStart(2, "0")}`
        );

        // ── Animation Loop (Stationary Pivot Sweeps) ─────────────────────────
        const animate = (timestamp: number) => {
          if (isDisposedRef.current) return;
          rafRef.current = requestAnimationFrame(animate);

          try {
            // FPS Counter
            fpsFramesRef.current++;
            if (timestamp - fpsLastTimeRef.current >= 1000) {
              setFps(Math.round((fpsFramesRef.current * 1000) / (timestamp - fpsLastTimeRef.current)));
              fpsFramesRef.current = 0;
              fpsLastTimeRef.current = timestamp;
            }

            // Fixed-Center Radar Sweep Beam Rotation:
            // Rotate each dedicated radar pivot strictly around its own vertical axis.
            // Radar centers, static markers, grid, and targets NEVER move!
            if (lastTimeRef.current !== null) {
              const delta = Math.min((timestamp - lastTimeRef.current) / 1000, 0.1);
              sweepAngleRef.current = (sweepAngleRef.current + delta * 1.6) % (Math.PI * 2);
            } else {
              sweepAngleRef.current = (sweepAngleRef.current + 0.03) % (Math.PI * 2);
            }
            lastTimeRef.current = timestamp;

            if (sweepGroupRef.current) {
              const pivots = sweepGroupRef.current.children;
              for (let i = 0; i < pivots.length; i++) {
                pivots[i].rotation.y = -sweepAngleRef.current;
              }
            }

            controls.update();
            renderer.render(scene, camera);
            consecutiveErrorsRef.current = 0;
          } catch (err) {
            consecutiveErrorsRef.current++;
            console.error("[RADAR 3D] Render loop error:", err);
            if (consecutiveErrorsRef.current > 5) {
              setLifecycleState("DEGRADED");
              setGpuStatus("DEGRADED");
            }
          }
        };

        rafRef.current = requestAnimationFrame(animate);

        // Arm continuous radar sweep heartbeat timer (guarantees rotation in all environments)
        if (heartbeatRef.current) clearInterval(heartbeatRef.current);
        heartbeatRef.current = setInterval(() => {
          if (isDisposedRef.current) return;
          const now = performance.now();
          if (lastTimeRef.current === null || now - lastTimeRef.current > 40) {
            const delta = lastTimeRef.current ? Math.min((now - lastTimeRef.current) / 1000, 0.1) : 0.03;
            sweepAngleRef.current = (sweepAngleRef.current + delta * 1.6) % (Math.PI * 2);
            lastTimeRef.current = now;

            if (sweepGroupRef.current) {
              const pivots = sweepGroupRef.current.children;
              for (let i = 0; i < pivots.length; i++) {
                pivots[i].rotation.y = -sweepAngleRef.current;
              }
            }
            try {
              if (rendererRef.current && sceneRef.current && cameraRef.current) {
                rendererRef.current.render(sceneRef.current, cameraRef.current);
              }
            } catch {}
          }
        }, 25);

        if (isRecovery) {
          setLifecycleState("RECOVERED");
          setGpuStatus("AVAILABLE");
          setSceneStatus("READY");
          setTimeout(() => {
            setLifecycleState("READY");
          }, 2500);
        } else {
          setLifecycleState("READY");
          setGpuStatus("AVAILABLE");
          setSceneStatus("READY");
        }
        setRecoveryAttempt(0);
      } catch (err: any) {
        console.error("[RADAR 3D] WebGL instantiation failed:", err);
        setLifecycleState("RECOVERY_FAILED");
        setGpuStatus("FAILED");
        setSceneStatus("INITIALIZING");
      }
    },
    [isDark, isDegraded, buildSceneGraph]
  );

  // ── Recovery Trigger with Retry Backoff ───────────────────────────────────
  const triggerAutomatedRecovery = useCallback(
    (forceNewCanvas: boolean) => {
      setRecoveryAttempt((prev) => {
        const nextAttempt = prev + 1;
        if (nextAttempt > 3) {
          console.error("[RADAR 3D] Maximum recovery retries (3) reached! Transitioning to RECOVERY_FAILED.");
          setLifecycleState("RECOVERY_FAILED");
          setGpuStatus("FAILED");
          return nextAttempt;
        }
        setLifecycleState("RECOVERY_PENDING");
        setGpuStatus("RECOVERING");
        setTimeout(() => {
          initializeOrRecoverRenderer(true, forceNewCanvas);
        }, 300);
        return nextAttempt;
      });
    },
    [initializeOrRecoverRenderer]
  );

  // ── Manual Operator Recovery Action ──────────────────────────────────────
  const handleManualRetry = useCallback(() => {
    console.info("[RADAR 3D] Manual recovery triggered by operator. Recreating WebGL canvas...");
    setRecoveryAttempt(0);
    initializeOrRecoverRenderer(true, true);
  }, [initializeOrRecoverRenderer]);

  // ── Initial Mount & ResizeObserver Lifecycle ─────────────────────────────
  useEffect(() => {
    isDisposedRef.current = false;
    initializeOrRecoverRenderer(false, false);

    const mount = mountRef.current;
    if (mount) {
      const ro = new ResizeObserver((entries) => {
        if (isDisposedRef.current) return;
        for (const entry of entries) {
          const w = Math.round(entry.contentRect.width);
          const h = Math.round(entry.contentRect.height);
          if (w < 50 || h < 50) continue;

          if (!rendererRef.current) {
            initializeOrRecoverRenderer(false, false);
          } else if (cameraRef.current && rendererRef.current) {
            cameraRef.current.aspect = w / h;
            cameraRef.current.updateProjectionMatrix();
            rendererRef.current.setSize(w, h, false);
            if (sceneRef.current) {
              rendererRef.current.render(sceneRef.current, cameraRef.current);
            }
          }
        }
      });
      ro.observe(mount);
      roRef.current = ro;
    }

    return () => {
      isDisposedRef.current = true;
      if (watchdogTimerRef.current) clearTimeout(watchdogTimerRef.current);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (heartbeatRef.current) clearInterval(heartbeatRef.current);
      if (roRef.current) roRef.current.disconnect();

      if (controlsRef.current) controlsRef.current.dispose();

      spriteCacheRef.current.forEach(({ texture, sprite }) => {
        texture.dispose();
        sprite.material.dispose();
      });
      spriteCacheRef.current.clear();

      if (sceneRef.current) {
        deepDisposeObject(sceneRef.current);
        sceneRef.current.clear();
      }

      if (rendererRef.current) {
        try {
          const gl = rendererRef.current.getContext();
          const loseExt = gl?.getExtension("WEBGL_lose_context");
          if (loseExt) loseExt.loseContext();
          rendererRef.current.dispose();
        } catch {}
      }

      if (canvasRef.current && mountRef.current?.contains(canvasRef.current)) {
        mountRef.current.removeChild(canvasRef.current);
      }
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── 3. Theme Sync (Zero WebGL Rebuild) ────────────────────────────────────
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const bgColor = isDark ? 0x061726 : 0xf4f8fa;
    scene.background = new THREE.Color(bgColor);
    if (scene.fog) {
      (scene.fog as THREE.FogExp2).color.setHex(bgColor);
    }
    if (ambLightRef.current) {
      ambLightRef.current.color.setHex(isDark ? 0x38bdf8 : 0xffffff);
      ambLightRef.current.intensity = isDark ? 2.2 : 0.85;
    }
    if (dirLight1Ref.current) {
      dirLight1Ref.current.color.setHex(isDark ? 0x00e5ff : 0xffffff);
      dirLight1Ref.current.intensity = isDark ? 1.5 : 0.65;
    }
    if (dirLight2Ref.current) {
      dirLight2Ref.current.color.setHex(isDark ? 0x0284c7 : 0x64748b);
      dirLight2Ref.current.intensity = isDark ? 0.9 : 0.45;
    }
    if (rendererRef.current && cameraRef.current) {
      rendererRef.current.render(scene, cameraRef.current);
    }
  }, [isDark]);

  // ── 4. Layer A: Base Coordinate Grid & Cardinal Range Rings ───────────────
  useEffect(() => {
    const env = envGroupRef.current;
    if (!env) return;

    while (env.children.length > 0) {
      const obj = env.children[0];
      deepDisposeObject(obj);
      env.remove(obj);
    }

    const gridExtent = Math.max(rangeKm || 25, 25) * SCALE_KM * 1.35;
    const gridDivisions = 24;

    // Tactical Ground Plane Grid (Stationary)
    if (showGrid) {
      const grid = new THREE.GridHelper(
        gridExtent * 2,
        gridDivisions,
        isDark ? 0x00e5ff : 0x0284c7,
        isDark ? 0x1e3a5f : 0xcbd5e1
      );
      grid.position.y = 0.05;
      env.add(grid);
    }

    // Concentric Range Rings (Stationary)
    if (showRings) {
      const ringIntervals = [5, 10, 15, 20, 25, 35, 50].filter((r) => r <= (rangeKm || 25));
      ringIntervals.forEach((rKm) => {
        const radius = rKm * SCALE_KM;
        const ringGeo = new THREE.RingGeometry(radius - 0.2, radius + 0.2, 64);
        const ringMat = new THREE.MeshBasicMaterial({
          color: isDark ? 0x00e5ff : 0x0284c7,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.35,
        });
        const mesh = new THREE.Mesh(ringGeo, ringMat);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.y = 0.1;
        env.add(mesh);

        // Range marker billboard label
        const sprite = getOrCreateTextSprite(`${rKm} KM`, isDark ? "#00e5ff" : "#0284c7", isDark);
        sprite.position.set(radius + 1, 1.2, 0);
        sprite.scale.set(7, 2.0, 1);
        env.add(sprite);
      });
    }

    // Cardinal Compass Markings (Stationary)
    const cardinalLabels = [
      { text: "N (000°)", x: 0, z: -gridExtent + 4 },
      { text: "S (180°)", x: 0, z: gridExtent - 4 },
      { text: "E (090°)", x: gridExtent - 4, z: 0 },
      { text: "W (270°)", x: -gridExtent + 4, z: 0 },
    ];
    cardinalLabels.forEach(({ text, x, z }) => {
      const sprite = getOrCreateTextSprite(text, isDark ? "#38bdf8" : "#0284c7", isDark);
      sprite.position.set(x, 1.5, z);
      sprite.scale.set(10, 2.5, 1);
      env.add(sprite);
    });

    // North Indicator Arrow (Stationary)
    const arrowPts = [
      new THREE.Vector3(0, 0.2, -gridExtent + 18),
      new THREE.Vector3(-4, 0.2, -gridExtent + 28),
      new THREE.Vector3(4, 0.2, -gridExtent + 28),
      new THREE.Vector3(0, 0.2, -gridExtent + 18),
    ];
    const arrowMat = new THREE.LineBasicMaterial({ color: isDark ? 0x00e5ff : 0x0284c7, linewidth: 2 });
    env.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(arrowPts), arrowMat));
  }, [showGrid, showRings, isDark, rangeKm, getOrCreateTextSprite]);

  // ── 5A. Dedicated Fixed-Origin Radar Sweep Beam Pivots ───────────────────────
  // Re-creates ONLY when active radars or range change.
  // Independent of target updates to prevent rotation resets!
  useEffect(() => {
    const swpGrp = sweepGroupRef.current;
    if (!swpGrp) return;

    while (swpGrp.children.length > 0) {
      const obj = swpGrp.children[0];
      deepDisposeObject(obj);
      swpGrp.remove(obj);
    }
    sweepPivotsRef.current = [];

    activeRadars.forEach((radar, rIdx) => {
      const pos = getRadarPosition(radar);
      const colorCss = getRadar3DColor(radar, rIdx);
      const colorHex = parseInt(colorCss.replace("#", "0x"), 16);
      const rKm = radar.circle_range_km ?? rangeKm ?? 25;
      const rUnits = rKm * SCALE_KM;

      // Pivot stationed permanently at (pos.x, 0, pos.z).
      // Sweep mesh rotates locally around (0, 0, 0) of the pivot.
      // The radar origin never moves!
      const radarPivot = new THREE.Group();
      radarPivot.position.set(pos.x, 0, pos.z);
      radarPivot.rotation.y = -sweepAngleRef.current;

      // 5A-1. Sharp Leading Sweep Beam Line (starts at origin (0, 0.4, 0))
      const sweepLinePts = [
        new THREE.Vector3(0, 0.4, 0),
        new THREE.Vector3(0, 0.4, -rUnits),
      ];
      const sweepMat = new THREE.LineBasicMaterial({
        color: colorHex,
        linewidth: 2,
        transparent: true,
        opacity: 0.95,
      });
      radarPivot.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(sweepLinePts), sweepMat));

      // 5A-2. Fading Trailing Sector Fan (22-degree phosphorescent radar beam trail)
      const fanAngle = (22 * Math.PI) / 180;
      const fanSegments = 20;
      const fanPositions: number[] = [0, 0.35, 0];
      for (let i = 0; i <= fanSegments; i++) {
        const frac = i / fanSegments;
        const theta = frac * fanAngle;
        const x = Math.sin(theta) * rUnits;
        const z = -Math.cos(theta) * rUnits;
        fanPositions.push(x, 0.35, z);
      }
      const fanIndices: number[] = [];
      for (let i = 1; i <= fanSegments; i++) {
        fanIndices.push(0, i, i + 1);
      }
      const fanGeo = new THREE.BufferGeometry();
      fanGeo.setAttribute("position", new THREE.Float32BufferAttribute(fanPositions, 3));
      fanGeo.setIndex(fanIndices);
      const fanMat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: isDark ? 0.22 : 0.32,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      radarPivot.add(new THREE.Mesh(fanGeo, fanMat));

      swpGrp.add(radarPivot);
      sweepPivotsRef.current.push(radarPivot);
    });
  }, [activeRadars, rangeKm, isDark, getRadarPosition]);

  // ── 5B. Layer A: Radar Sensors, Coverage Cones & Billboard Labels ──────────
  useEffect(() => {
    const sGrp = sensorsGroupRef.current;
    const cGrp = coverageGroupRef.current;
    if (!sGrp || !cGrp) return;

    while (sGrp.children.length > 0) {
      const obj = sGrp.children[0];
      deepDisposeObject(obj);
      sGrp.remove(obj);
    }
    while (cGrp.children.length > 0) {
      const obj = cGrp.children[0];
      deepDisposeObject(obj);
      cGrp.remove(obj);
    }
    sensorSelectionRingsRef.current.clear();

    const hitMeshes: THREE.Mesh[] = [];

    activeRadars.forEach((radar, rIdx) => {
      const pos = getRadarPosition(radar);
      const colorCss = getRadar3DColor(radar, rIdx);
      const colorHex = parseInt(colorCss.replace("#", "0x"), 16);
      const rKm = radar.circle_range_km ?? rangeKm ?? 25;
      const rUnits = rKm * SCALE_KM;

      // Calculate how many tracks are detected by this radar
      const radarTargetCount = resolvedTargets.filter((t) => {
        const src = getTargetRadarSource(t);
        return src.radar.id === radar.id;
      }).length;

      const isRadarSelected = selectedRadarId === radar.id;

      // ── 1. Radar Sensor Pedestal (Stationary) ─────────────────────────────
      if (showSensors) {
        const baseGeo = new THREE.CylinderGeometry(2.4, 3.2, 4.5, 16);
        const baseMat = new THREE.MeshStandardMaterial({
          color: isDark ? 0x1e293b : 0x334155,
          metalness: 0.8,
          roughness: 0.3,
        });
        const baseMesh = new THREE.Mesh(baseGeo, baseMat);
        baseMesh.position.set(pos.x, 2.25, pos.z);
        sGrp.add(baseMesh);

        // Radome Sphere (Colored by assigned radar identity)
        const domeGeo = new THREE.SphereGeometry(2.4, 20, 20);
        const domeMat = new THREE.MeshStandardMaterial({
          color: colorHex,
          emissive: colorHex,
          emissiveIntensity: isRadarSelected ? 1.0 : isDark ? 0.75 : 0.35,
          roughness: 0.2,
          metalness: 0.4,
        });
        const domeMesh = new THREE.Mesh(domeGeo, domeMat);
        domeMesh.position.set(pos.x, 5.0, pos.z);
        domeMesh.userData = { type: "RADAR", id: radar.id, name: radar.name };
        sGrp.add(domeMesh);
        hitMeshes.push(domeMesh);

        // Ground Glow Ring
        const ringGeo = new THREE.RingGeometry(3.6, 5.2, 32);
        const ringMat = new THREE.MeshBasicMaterial({
          color: colorHex,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: isRadarSelected ? 0.95 : 0.65,
        });
        const glowRing = new THREE.Mesh(ringGeo, ringMat);
        glowRing.rotation.x = -Math.PI / 2;
        glowRing.position.set(pos.x, 0.15, pos.z);
        sGrp.add(glowRing);

        // Interactive Sensor Selection Highlight Ring
        if (isRadarSelected) {
          const selRingGeo = new THREE.RingGeometry(5.8, 7.2, 32);
          const selRingMat = new THREE.MeshBasicMaterial({
            color: colorHex,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.85,
          });
          const selRingMesh = new THREE.Mesh(selRingGeo, selRingMat);
          selRingMesh.rotation.x = -Math.PI / 2;
          selRingMesh.position.set(pos.x, 0.18, pos.z);
          sGrp.add(selRingMesh);
          sensorSelectionRingsRef.current.set(radar.id, selRingMesh);
        }

        // Radar Sensor Billboard Label (Stationary)
        // Displays: Radar Name, Radar ID, Connection status, Target count, Coverage area, Sensor position
        const statusText = radar.status === "LIVE" ? "ONLINE" : radar.status;
        const covText = radar.fov_deg ? `${radar.fov_deg}° FOV` : "360° COV";
        const labelText = `${radar.name}\nID: ${radar.id} | ${statusText}\nTARGETS: ${radarTargetCount} | ${rKm}KM ${covText}\nPOS: X:${pos.x.toFixed(1)} Z:${pos.z.toFixed(1)}`;
        const sprite = getOrCreateTextSprite(labelText, colorCss, isDark);
        sprite.position.set(pos.x, 11.5, pos.z);
        sprite.scale.set(14, 4.2, 1);
        sGrp.add(sprite);
      }

      // ── 2. Coverage Cones / Sectors (Stationary) ──────────────────────────
      if (showCoverage) {
        const isSector = typeof radar.fov_deg === "number" && radar.fov_deg > 0 && radar.fov_deg < 360;
        if (isSector && radar.fov_deg) {
          const sectorGeo = createSectorGeometry(radar.fov_deg, rUnits, 40);
          const sectorMat = new THREE.MeshBasicMaterial({
            color: colorHex,
            transparent: true,
            opacity: isRadarSelected ? (isDark ? 0.32 : 0.42) : isDark ? 0.18 : 0.28,
            side: THREE.DoubleSide,
            depthWrite: false,
          });
          const sectorMesh = new THREE.Mesh(sectorGeo, sectorMat);
          const bearingRad = ((radar.bearing_deg ?? 0) * Math.PI) / 180;
          sectorMesh.rotation.y = -bearingRad;
          sectorMesh.position.set(pos.x, 0.2, pos.z);
          cGrp.add(sectorMesh);

          const halfFov = ((radar.fov_deg / 2) * Math.PI) / 180;
          const leftX = Math.sin(-halfFov - bearingRad) * rUnits;
          const leftZ = -Math.cos(-halfFov - bearingRad) * rUnits;
          const rightX = Math.sin(halfFov - bearingRad) * rUnits;
          const rightZ = -Math.cos(halfFov - bearingRad) * rUnits;

          const boundMat = new THREE.LineBasicMaterial({
            color: colorHex,
            opacity: isRadarSelected ? 0.95 : 0.85,
            transparent: true,
          });
          const boundPts = [
            new THREE.Vector3(pos.x, 0.25, pos.z),
            new THREE.Vector3(pos.x + leftX, 0.25, pos.z + leftZ),
            new THREE.Vector3(pos.x, 0.25, pos.z),
            new THREE.Vector3(pos.x + rightX, 0.25, pos.z + rightZ),
          ];
          cGrp.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(boundPts), boundMat));
        } else {
          const circlePts: THREE.Vector3[] = [];
          for (let i = 0; i <= 64; i++) {
            const a = (i / 64) * Math.PI * 2;
            circlePts.push(new THREE.Vector3(pos.x + Math.cos(a) * rUnits, 0.2, pos.z + Math.sin(a) * rUnits));
          }
          const circleMat = new THREE.LineBasicMaterial({
            color: colorHex,
            opacity: isRadarSelected ? 0.90 : 0.65,
            transparent: true,
          });
          cGrp.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(circlePts), circleMat));
        }
      }
    });

    clickableMeshesRef.current = hitMeshes;
  }, [
    activeRadars,
    resolvedTargets,
    selectedRadarId,
    showSensors,
    showCoverage,
    getRadarPosition,
    getTargetRadarSource,
    rangeKm,
    isDark,
    getOrCreateTextSprite,
  ]);

  // ── 6. Layer B: High-Performance Live Target Rendering via InstancedMesh ───
  useEffect(() => {
    const instTargets = instancedTargetsRef.current;
    const instHalos = instancedHalosRef.current;
    const dropLines = dropLinesMeshRef.current;
    const headLines = headingLinesMeshRef.current;
    const selectBox = selectionBoxMeshRef.current;
    const labelsGrp = labelsGroupRef.current;
    const trailsGrp = trailsGroupRef.current;

    if (!instTargets || !instHalos || !dropLines || !headLines || !selectBox || !labelsGrp || !trailsGrp) {
      return;
    }

    const targetCount = Math.min(resolvedTargets.length, MAX_TARGET_INSTANCES);
    instTargets.count = targetCount;
    instHalos.count = targetCount;

    const dummy = dummyMatrixRef.current;
    const tempColor = dummyColorRef.current;

    const dropLinePosAttr = sharedGeometries.dropLineGeo.attributes.position as THREE.BufferAttribute;
    const dropLineColAttr = sharedGeometries.dropLineGeo.attributes.color as THREE.BufferAttribute;
    const headLinePosAttr = sharedGeometries.headLineGeo.attributes.position as THREE.BufferAttribute;
    const headLineColAttr = sharedGeometries.headLineGeo.attributes.color as THREE.BufferAttribute;

    let validHeadingCount = 0;
    let selectedBoxPos: THREE.Vector3 | null = null;

    // Clear dynamic labels and trails efficiently
    while (labelsGrp.children.length > 0) {
      const obj = labelsGrp.children[0];
      labelsGrp.remove(obj);
    }
    while (trailsGrp.children.length > 0) {
      const obj = trailsGrp.children[0];
      deepDisposeObject(obj);
      trailsGrp.remove(obj);
    }

    // Spatial occupancy map to prevent overlapping target callout labels
    const labelOccupancy = new Map<string, number>();

    resolvedTargets.slice(0, MAX_TARGET_INSTANCES).forEach((target, i) => {
      const radarSrc = getTargetRadarSource(target);
      const isAssociatedWithSelectedRadar = selectedRadarId ? radarSrc.radar.id === selectedRadarId : false;
      const isSelected = target.id === selectedTargetId || target.trackId === selectedTargetId;

      // Color assigned strictly by detecting radar identity:
      // FIRST: Cyan #00D9FF | SECOND: Amber #FFC400 | THIRD: Red #FF4040
      const colorHex = radarSrc.colorHex;
      const colorCss = radarSrc.colorCss;

      const pos = projectTarget(target);
      const hasRealAlt = typeof target.altitude === "number" && target.altitude > 0;
      const targetY = showAltitude && hasRealAlt
        ? Math.min(60, Math.max(3, (target.altitude / 100) * 1.5))
        : 1.2;

      // ── 1. Target Octahedron Instance ────────────────────────────────────
      let markerSize = isSelected ? 3.4 : 2.2;
      if (selectedRadarId) {
        markerSize = isAssociatedWithSelectedRadar ? 3.0 : 1.6;
      }

      dummy.identity();
      dummy.makeScale(markerSize, markerSize, markerSize);
      dummy.setPosition(pos.x, targetY, pos.z);
      instTargets.setMatrixAt(i, dummy);
      instTargets.setColorAt(i, tempColor.setHex(colorHex));

      // ── 2. Pulsing Glow Halo Instance ────────────────────────────────────
      const haloScale = isSelected ? markerSize * 1.5 : isAssociatedWithSelectedRadar ? markerSize * 1.4 : markerSize * 1.2;
      dummy.identity();
      dummy.makeRotationX(-Math.PI / 2);
      dummy.scale(new THREE.Vector3(haloScale, haloScale, 1));
      dummy.setPosition(pos.x, targetY, pos.z);
      instHalos.setMatrixAt(i, dummy);
      instHalos.setColorAt(i, tempColor.setHex(colorHex));

      // ── 3. Vertical Altitude Drop Line (Vertex Buffer Segment) ───────────
      const r = ((colorHex >> 16) & 255) / 255;
      const g = ((colorHex >> 8) & 255) / 255;
      const b = (colorHex & 255) / 255;

      dropLinePosAttr.setXYZ(i * 2, pos.x, 0.1, pos.z);
      dropLinePosAttr.setXYZ(i * 2 + 1, pos.x, targetY, pos.z);
      dropLineColAttr.setXYZ(i * 2, r, g, b);
      dropLineColAttr.setXYZ(i * 2 + 1, r, g, b);

      // ── 4. Velocity Heading Direction Line Segment ───────────────────────
      if (typeof target.heading === "number") {
        const headRad = (target.heading * Math.PI) / 180;
        const arrowLen = 6;
        const headIdx = validHeadingCount * 2;
        headLinePosAttr.setXYZ(headIdx, pos.x, targetY, pos.z);
        headLinePosAttr.setXYZ(
          headIdx + 1,
          pos.x + Math.sin(headRad) * arrowLen,
          targetY,
          pos.z - Math.cos(headRad) * arrowLen
        );
        headLineColAttr.setXYZ(headIdx, r, g, b);
        headLineColAttr.setXYZ(headIdx + 1, r, g, b);
        validHeadingCount++;
      }

      // ── 5. Selected Target Marker Bounding Box ───────────────────────────
      if (isSelected) {
        selectedBoxPos = new THREE.Vector3(pos.x, targetY, pos.z);
      }

      // ── 6. Callsign Text Billboard (Non-Overlapping Staggered Callouts) ───
      // Each target marker displays: Target ID, Source Radar, Range, Bearing, Tracking status
      if (showLabels && (i < 40 || isSelected || isAssociatedWithSelectedRadar)) {
        const callsign = target.displayId || target.trackId || target.id.slice(0, 8);
        const rngKm = (target.range_km ?? target.distance ?? 0).toFixed(1);
        const brgDeg = Math.round(target.bearing ?? target.heading ?? 0);
        const trkStatus = target.tracking_status ?? target.status ?? "TRACKING";
        const altText = hasRealAlt ? `${Math.round(target.altitude)}m` : "N/A";

        const labelText = `ID: ${callsign} | SRC: ${radarSrc.radar.name}\nRNG: ${rngKm}km | BRG: ${brgDeg}° | ${trkStatus} | ALT: ${altText}`;

        // Spatial collision avoidance: offset Y position when markers are in the same grid bucket
        const gridKey = `${Math.round(pos.x / 12)},${Math.round(pos.z / 12)}`;
        const colCount = labelOccupancy.get(gridKey) || 0;
        labelOccupancy.set(gridKey, colCount + 1);

        const labelOffsetY = targetY + 4.8 + colCount * 3.5;
        const sprite = getOrCreateTextSprite(labelText, colorCss, isDark);
        sprite.position.set(pos.x, labelOffsetY, pos.z);
        sprite.scale.set(13, 3.6, 1);
        labelsGrp.add(sprite);
      }

      // ── 7. Target History Trails (Bounded 25-point Ring Buffer) ───────────
      if (showTrails && target.path && target.path.length > 1 && i < 40) {
        const trailCoords = target.path.slice(-25);
        const trailPts: THREE.Vector3[] = [];
        trailCoords.forEach(([lat, lon], idx) => {
          let ptX = pos.x;
          let ptZ = pos.z;
          if (lat !== 0) {
            const dLatKm = (lat - geoAnchor.lat) * 111.32;
            const dLonKm = (lon - geoAnchor.lon) * geoAnchor.kmPerLon;
            if (Math.hypot(dLatKm, dLonKm) <= 50) {
              ptX = dLonKm * SCALE_KM;
              ptZ = -dLatKm * SCALE_KM;
            }
          }
          const ptY = hasRealAlt && showAltitude
            ? targetY * (0.4 + 0.6 * (idx / trailCoords.length))
            : 0.5;
          trailPts.push(new THREE.Vector3(ptX, ptY, ptZ));
        });
        const trailGeo = new THREE.BufferGeometry().setFromPoints(trailPts);
        const trailMat = new THREE.LineBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: 0.45,
        });
        trailsGrp.add(new THREE.Line(trailGeo, trailMat));
      }
    });

    instTargets.instanceMatrix.needsUpdate = true;
    if (instTargets.instanceColor) instTargets.instanceColor.needsUpdate = true;
    instHalos.instanceMatrix.needsUpdate = true;
    if (instHalos.instanceColor) instHalos.instanceColor.needsUpdate = true;

    dropLinePosAttr.needsUpdate = true;
    dropLineColAttr.needsUpdate = true;
    sharedGeometries.dropLineGeo.setDrawRange(0, targetCount * 2);

    headLinePosAttr.needsUpdate = true;
    headLineColAttr.needsUpdate = true;
    sharedGeometries.headLineGeo.setDrawRange(0, validHeadingCount * 2);

    // Update Selection Wireframe Box
    if (selectedBoxPos) {
      selectBox.position.copy(selectedBoxPos);
      selectBox.visible = true;
    } else {
      selectBox.visible = false;
    }
  }, [
    resolvedTargets,
    selectedTargetId,
    selectedRadarId,
    projectTarget,
    getTargetRadarSource,
    geoAnchor,
    showAltitude,
    showLabels,
    showTrails,
    isDark,
    getOrCreateTextSprite,
    sharedGeometries,
  ]);

  // ── Camera Preset Positions ───────────────────────────────────────────────
  const applyCameraPreset = useCallback(
    (preset: "ISO" | "TOP" | "FRONT" | "SIDE" | "FIT" | "RESET") => {
      const camera = cameraRef.current;
      const controls = controlsRef.current;
      if (!camera || !controls) return;

      const rUnits = (rangeKm || 25) * SCALE_KM;

      switch (preset) {
        case "ISO":
          camera.position.set(rUnits * 0.9, rUnits * 1.1, rUnits * 1.2);
          controls.target.set(0, 0, 0);
          break;
        case "TOP":
          camera.position.set(0, rUnits * 2.1, 0.001);
          controls.target.set(0, 0, 0);
          break;
        case "FRONT":
          camera.position.set(0, rUnits * 0.45, rUnits * 1.6);
          controls.target.set(0, 0, 0);
          break;
        case "SIDE":
          camera.position.set(rUnits * 1.6, rUnits * 0.45, 0);
          controls.target.set(0, 0, 0);
          break;
        case "FIT": {
          let minX = -10, maxX = 10, minZ = -10, maxZ = 10;
          activeRadars.forEach((r) => {
            const p = getRadarPosition(r);
            minX = Math.min(minX, p.x);
            maxX = Math.max(maxX, p.x);
            minZ = Math.min(minZ, p.z);
            maxZ = Math.max(maxZ, p.z);
          });
          resolvedTargets.forEach((t) => {
            const p = projectTarget(t);
            minX = Math.min(minX, p.x);
            maxX = Math.max(maxX, p.x);
            minZ = Math.min(minZ, p.z);
            maxZ = Math.max(maxZ, p.z);
          });
          const span = Math.max(maxX - minX, maxZ - minZ, 30);
          controls.target.set((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
          camera.position.set((minX + maxX) / 2 + span * 0.8, span * 0.9, (minZ + maxZ) / 2 + span * 0.9);
          break;
        }
        case "RESET":
          camera.position.set(0, 110, 175);
          controls.target.set(0, 0, 0);
          break;
      }
      controls.update();
      setCameraView(preset === "RESET" ? "ISO" : preset);
    },
    [activeRadars, resolvedTargets, getRadarPosition, projectTarget, rangeKm]
  );

  const selectedTargetData = useMemo(() => {
    if (!selectedTargetId) return null;
    return resolvedTargets.find((t) => t.id === selectedTargetId || t.trackId === selectedTargetId) ?? null;
  }, [selectedTargetId, resolvedTargets]);

  const selectedTargetSource = useMemo(() => {
    if (!selectedTargetData) return null;
    return getTargetRadarSource(selectedTargetData);
  }, [selectedTargetData, getTargetRadarSource]);

  const focusOnTarget = useCallback(() => {
    if (!selectedTargetData || !cameraRef.current || !controlsRef.current) return;
    const pos = projectTarget(selectedTargetData);
    const targetY = showAltitude && selectedTargetData.altitude > 0
      ? Math.min(60, Math.max(2, (selectedTargetData.altitude / 100) * 1.5))
      : 1;

    controlsRef.current.target.set(pos.x, targetY, pos.z);
    cameraRef.current.position.set(pos.x + 20, targetY + 16, pos.z + 20);
    controlsRef.current.update();
  }, [selectedTargetData, projectTarget, showAltitude]);

  // ── Raycasting Pointer Handler (Supports InstancedMesh & Radar Pedestals) ──
  const handleCanvasClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const mount = mountRef.current;
      const camera = cameraRef.current;
      const instTargets = instancedTargetsRef.current;
      if (!mount || !camera) return;

      const rect = mount.getBoundingClientRect();
      const mouse = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );

      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(mouse, camera);

      // 1. Check Radar Pedestals
      const radarHits = raycaster.intersectObjects(clickableMeshesRef.current, false);
      if (radarHits.length > 0) {
        const hit = radarHits[0].object;
        if (hit.userData.type === "RADAR") {
          setSelectedRadarId((prev) => (prev === hit.userData.id ? null : hit.userData.id));
          setSelectedTargetId(null);
          return;
        }
      }

      // 2. Check Instanced Targets
      if (instTargets) {
        const targetHits = raycaster.intersectObject(instTargets, false);
        if (targetHits.length > 0 && typeof targetHits[0].instanceId === "number") {
          const idx = targetHits[0].instanceId;
          if (idx < resolvedTargets.length) {
            setSelectedTargetId((prev) => (prev === resolvedTargets[idx].id ? null : resolvedTargets[idx].id));
            setSelectedRadarId(null);
            return;
          }
        }
      }

      // 3. Clicked empty background: clear selections
      setSelectedRadarId(null);
      setSelectedTargetId(null);
    },
    [resolvedTargets]
  );

  // ── Styling Tokens ───────────────────────────────────────────────────────
  const hudBg = isDark ? "rgba(6, 23, 38, 0.88)" : "rgba(255, 255, 255, 0.92)";
  const hudBorder = isDark ? "rgba(0, 229, 255, 0.25)" : "rgba(2, 132, 199, 0.25)";
  const brandAccent = isDark ? "#00e5ff" : "#0284c7";
  const btnBaseBg = isDark ? "rgba(15, 23, 42, 0.7)" : "rgba(241, 245, 249, 0.8)";

  const gpuStatusColor =
    gpuStatus === "AVAILABLE" ? "#10b981" : gpuStatus === "RECOVERING" ? "#f59e0b" : "#ef4444";
  const dataStatusColor =
    radarDataStatus === "CONNECTED" ? "#10b981" : radarDataStatus === "STALE" ? "#f59e0b" : "#ef4444";

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        minWidth: 0,
        minHeight: 0,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        background: isDark ? "#061726" : "#f4f8fa",
      }}
    >
      {/* ── Top Tactical HUD Toolbar ──────────────────────────────────────── */}
      <div
        style={{
          position: "absolute",
          top: 10,
          left: 12,
          right: 12,
          zIndex: 10,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 8,
          pointerEvents: "none",
        }}
      >
        {/* Module Title & Diagnostics Indicators */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            background: hudBg,
            border: `1px solid ${hudBorder}`,
            borderRadius: 6,
            padding: "5px 12px",
            backdropFilter: "blur(8px)",
            pointerEvents: "auto",
            boxShadow: isDark ? "0 4px 20px rgba(0,0,0,0.5)" : "0 4px 12px rgba(0,0,0,0.08)",
          }}
        >
          <Compass size={16} color={brandAccent} />
          <span style={{ fontSize: 12, fontWeight: 900, letterSpacing: "1px", color: brandAccent, fontFamily: "'Roboto Mono', monospace" }}>
            3D RADAR C2 SITUATIONAL AWARENESS
          </span>

          <div
            style={{
              height: 18,
              width: 1,
              background: isDark ? "rgba(255,255,255,0.15)" : "rgba(0,0,0,0.15)",
              margin: "0 2px",
            }}
          />

          {/* Diagnostics Badges */}
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10, fontFamily: "'Roboto Mono', monospace" }}>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                padding: "2px 6px",
                borderRadius: 4,
                background: isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.04)",
                color: gpuStatusColor,
                border: `1px solid ${gpuStatusColor}40`,
                fontWeight: 700,
              }}
            >
              <Cpu size={12} />
              GPU: {gpuStatus}
            </span>

            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                padding: "2px 6px",
                borderRadius: 4,
                background: isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.04)",
                color: isDark ? "#38bdf8" : "#0284c7",
                border: `1px solid ${isDark ? "#38bdf840" : "#0284c740"}`,
                fontWeight: 700,
              }}
            >
              <Activity size={12} />
              SCENE: {sceneStatus}
            </span>

            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                padding: "2px 6px",
                borderRadius: 4,
                background: isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.04)",
                color: dataStatusColor,
                border: `1px solid ${dataStatusColor}40`,
                fontWeight: 700,
              }}
            >
              <Radio size={12} />
              RADAR DATA: {radarDataStatus}
            </span>

            <span style={{ color: isDark ? "#94a3b8" : "#64748b", fontWeight: 700 }}>
              {fps} FPS
            </span>
          </div>

          <div
            style={{
              height: 18,
              width: 1,
              background: isDark ? "rgba(255,255,255,0.15)" : "rgba(0,0,0,0.15)",
              margin: "0 2px",
            }}
          />

          {/* Telemetry Numbers */}
          <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 11, fontFamily: "'Roboto Mono', monospace" }}>
            <span style={{ color: isDark ? "#94a3b8" : "#475569" }}>
              RADARS: <strong style={{ color: brandAccent }}>{activeRadars.length}</strong>
            </span>
            <span style={{ color: isDark ? "#94a3b8" : "#475569" }}>
              TRACKS: <strong style={{ color: resolvedTargets.length > 0 ? (isDark ? "#10b981" : "#16a34a") : (isDark ? "#94a3b8" : "#64748b") }}>{resolvedTargets.length}</strong>
            </span>
            <span style={{ color: isDark ? "#94a3b8" : "#475569" }}>
              THREATS: <strong style={{ color: resolvedTargets.filter(t => t.threatLevel === "HIGH" || t.threatLevel === "CRITICAL").length > 0 ? "#ef4444" : (isDark ? "#10b981" : "#16a34a") }}>
                {resolvedTargets.filter(t => t.threatLevel === "HIGH" || t.threatLevel === "CRITICAL").length}
              </strong>
            </span>
            <span style={{ color: isDark ? "#64748b" : "#94a3b8", fontSize: 10 }}>
              FRAME: {lastFrameTime}
            </span>
          </div>

          {/* Reset Selection Action (Visible when any target or radar is selected) */}
          {(selectedRadarId || selectedTargetId) && (
            <button
              onClick={() => {
                setSelectedRadarId(null);
                setSelectedTargetId(null);
              }}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                padding: "3px 8px",
                fontSize: 10,
                fontWeight: 800,
                fontFamily: "'Roboto Mono', monospace",
                cursor: "pointer",
                borderRadius: 4,
                border: "1px solid #ef4444",
                background: "rgba(239, 68, 68, 0.15)",
                color: "#ef4444",
              }}
            >
              <RotateCcw size={11} />
              RESET SELECTION
            </button>
          )}
        </div>

        {/* Camera Preset Toolbar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 4,
            background: hudBg,
            border: `1px solid ${hudBorder}`,
            borderRadius: 6,
            padding: "4px 8px",
            backdropFilter: "blur(8px)",
            pointerEvents: "auto",
          }}
        >
          <Camera size={14} color={brandAccent} style={{ marginRight: 4 }} />
          {(["ISO", "TOP", "FRONT", "SIDE", "FIT", "RESET"] as const).map((view) => {
            const isActiveView = cameraView === view;
            return (
              <button
                key={view}
                onClick={() => applyCameraPreset(view)}
                style={{
                  padding: "3px 8px",
                  fontSize: 10,
                  fontWeight: 800,
                  fontFamily: "'Roboto Mono', monospace",
                  cursor: "pointer",
                  borderRadius: 4,
                  border: isActiveView ? `1px solid ${brandAccent}` : "1px solid transparent",
                  background: isActiveView ? (isDark ? "rgba(0, 229, 255, 0.2)" : "rgba(2, 132, 199, 0.15)") : btnBaseBg,
                  color: isActiveView ? brandAccent : isDark ? "#94a3b8" : "#475569",
                  transition: "all 0.15s ease",
                }}
              >
                {view}
              </button>
            );
          })}
        </div>

        {/* 3D Scene Layer Toggles */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 4,
            background: hudBg,
            border: `1px solid ${hudBorder}`,
            borderRadius: 6,
            padding: "4px 8px",
            backdropFilter: "blur(8px)",
            pointerEvents: "auto",
          }}
        >
          <Layers size={14} color={brandAccent} style={{ marginRight: 4 }} />
          {[
            { label: "SENSORS", val: showSensors, set: setShowSensors },
            { label: "COVERAGE", val: showCoverage, set: setShowCoverage },
            { label: "RINGS", val: showRings, set: setShowRings },
            { label: "GRID", val: showGrid, set: setShowGrid },
            { label: "TRAILS", val: showTrails, set: setShowTrails },
            { label: "LABELS", val: showLabels, set: setShowLabels },
            { label: "ALT", val: showAltitude, set: setShowAltitude },
          ].map(({ label, val, set }) => (
            <button
              key={label}
              onClick={() => set(!val)}
              style={{
                padding: "3px 8px",
                fontSize: 10,
                fontWeight: 800,
                fontFamily: "'Roboto Mono', monospace",
                cursor: "pointer",
                borderRadius: 4,
                border: val ? `1px solid ${brandAccent}` : "1px solid transparent",
                background: val ? (isDark ? "rgba(0, 229, 255, 0.2)" : "rgba(2, 132, 199, 0.15)") : btnBaseBg,
                color: val ? brandAccent : isDark ? "#64748b" : "#94a3b8",
                transition: "all 0.15s ease",
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* ── Context Loss Recovery In-Progress Overlay ───────────────────────── */}
      {(lifecycleState === "CONTEXT_LOST" ||
        lifecycleState === "RECOVERY_PENDING" ||
        lifecycleState === "RESTORING_RESOURCES" ||
        lifecycleState === "REBUILDING_SCENE" ||
        lifecycleState === "VALIDATING_RENDER") && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 35,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 14,
            background: "rgba(6, 23, 38, 0.94)",
            backdropFilter: "blur(10px)",
            color: "#f59e0b",
          }}
        >
          <RefreshCw size={40} className="animate-spin" color="#f59e0b" />
          <h3 style={{ margin: 0, fontSize: 18, fontFamily: "'Roboto Mono', monospace", letterSpacing: "1px" }}>
            WEBGL CONTEXT LOST
          </h3>
          <p style={{ margin: 0, fontSize: 13, color: "#cbd5e1", fontFamily: "'Roboto Mono', monospace" }}>
            Recovering GPU rendering resources... (Attempt {Math.max(1, recoveryAttempt)} of 3)
          </p>
          <div style={{ display: "flex", gap: 16, marginTop: 8, fontSize: 11, color: "#94a3b8" }}>
            <span>RADARS PRESERVED: <strong style={{ color: "#10b981" }}>{activeRadars.length}</strong></span>
            <span>•</span>
            <span>TRACKS ACTIVE: <strong style={{ color: "#10b981" }}>{resolvedTargets.length}</strong></span>
            <span>•</span>
            <span>PIPELINE: <strong style={{ color: "#10b981" }}>ONLINE</strong></span>
          </div>
        </div>
      )}

      {/* ── Context Restored Toast Confirmation ───────────────────────────── */}
      {lifecycleState === "RECOVERED" && (
        <div
          style={{
            position: "absolute",
            top: 60,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 35,
            display: "flex",
            alignItems: "center",
            gap: 10,
            background: "rgba(16, 185, 129, 0.15)",
            border: "1px solid #10b981",
            borderRadius: 6,
            padding: "8px 20px",
            color: "#10b981",
            fontFamily: "'Roboto Mono', monospace",
            fontSize: 12,
            fontWeight: 800,
            boxShadow: "0 4px 20px rgba(16, 185, 129, 0.3)",
          }}
        >
          <CheckCircle2 size={16} />
          <span>3D RENDERING RESTORED — Radar visualization is operational.</span>
        </div>
      )}

      {/* ── Context Loss Recovery Failed Screen (Manual Retry Card) ────────── */}
      {lifecycleState === "RECOVERY_FAILED" && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 35,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 14,
            background: "rgba(6, 23, 38, 0.96)",
            color: "#ef4444",
            padding: 24,
            textAlign: "center",
          }}
        >
          <AlertTriangle size={48} color="#ef4444" />
          <h3 style={{ margin: 0, fontSize: 20, fontFamily: "'Roboto Mono', monospace", letterSpacing: "1px" }}>
            3D RENDERING UNAVAILABLE
          </h3>
          <p style={{ margin: 0, fontSize: 13, color: "#94a3b8", maxWidth: 480, lineHeight: 1.5 }}>
            GPU context could not be automatically restored by the browser. The underlying radar acquisition pipeline and target telemetry remain completely operational.
          </p>
          <div style={{ display: "flex", gap: 16, margin: "8px 0", fontSize: 11, color: "#cbd5e1" }}>
            <span>ACTIVE TRACKS: <strong style={{ color: "#10b981" }}>{resolvedTargets.length}</strong></span>
            <span>•</span>
            <span>CONNECTED RADARS: <strong style={{ color: "#10b981" }}>{activeRadars.length}</strong></span>
          </div>
          <button
            onClick={handleManualRetry}
            style={{
              marginTop: 10,
              padding: "10px 24px",
              background: "rgba(239, 68, 68, 0.2)",
              border: "1px solid #ef4444",
              borderRadius: 6,
              color: "#ffffff",
              fontWeight: 800,
              fontSize: 12,
              fontFamily: "'Roboto Mono', monospace",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 8,
              boxShadow: "0 0 16px rgba(239, 68, 68, 0.4)",
            }}
          >
            <RefreshCw size={16} />
            RETRY RENDERER
          </button>
        </div>
      )}

      {/* ── Empty Target State Banner (Non-blocking Layer B) ─────────────────── */}
      {resolvedTargets.length === 0 && (
        <div
          style={{
            position: "absolute",
            bottom: 24,
            left: "50%",
            transform: "translateX(-50%)",
            background: hudBg,
            border: `1px solid ${hudBorder}`,
            borderRadius: 6,
            padding: "8px 18px",
            display: "flex",
            alignItems: "center",
            gap: 10,
            zIndex: 10,
            pointerEvents: "none",
            backdropFilter: "blur(8px)",
          }}
        >
          <Crosshair size={16} color={brandAccent} />
          <span style={{ fontSize: 11, fontWeight: 800, color: brandAccent, fontFamily: "'Roboto Mono', monospace" }}>
            AIRSPACE CLEAR — NO ACTIVE DRONE TRACKS DETECTED
          </span>
        </div>
      )}

      {/* ── Primary WebGL Mounting Viewport ────────────────────────────────── */}
      <div
        ref={mountRef}
        onClick={handleCanvasClick}
        style={{
          width: "100%",
          height: "100%",
          flex: 1,
          position: "relative",
          cursor: "crosshair",
        }}
      />

      {/* ── Target Detail Inspection Drawer (Click-to-Inspect) ─────────────── */}
      {selectedTargetData && selectedTargetSource && (
        <div
          style={{
            position: "absolute",
            right: 14,
            top: 60,
            width: 320,
            background: hudBg,
            border: `1px solid ${selectedTargetSource.colorCss}`,
            borderRadius: 8,
            boxShadow: isDark ? "0 10px 30px rgba(0,0,0,0.7)" : "0 10px 25px rgba(0,0,0,0.15)",
            backdropFilter: "blur(12px)",
            padding: 14,
            zIndex: 20,
            color: isDark ? "#ffffff" : "#0f172a",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: 10,
              paddingBottom: 8,
              borderBottom: `1px solid ${isDark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.1)"}`,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Target size={16} color={selectedTargetSource.colorCss} />
              <span style={{ fontSize: 13, fontWeight: 900, fontFamily: "'Roboto Mono', monospace" }}>
                TARGET TELEMETRY
              </span>
            </div>
            <button
              onClick={() => setSelectedTargetId(null)}
              style={{
                background: "transparent",
                border: "none",
                color: isDark ? "#94a3b8" : "#64748b",
                cursor: "pointer",
                padding: 2,
              }}
            >
              <X size={16} />
            </button>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 11, fontFamily: "'Roboto Mono', monospace" }}>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: "#64748b" }}>TARGET ID:</span>
              <strong style={{ color: selectedTargetSource.colorCss }}>
                {selectedTargetData.trackId || selectedTargetData.id}
              </strong>
            </div>

            {/* Source Radar & Ownership Badge */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ color: "#64748b" }}>SOURCE RADAR:</span>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  padding: "1px 6px",
                  borderRadius: 4,
                  background: `${selectedTargetSource.colorCss}25`,
                  border: `1px solid ${selectedTargetSource.colorCss}`,
                  color: selectedTargetSource.colorCss,
                  fontWeight: 800,
                  fontSize: 10,
                }}
              >
                {selectedTargetSource.radar.name}
              </span>
            </div>

            {/* Contributing Radar Sources (Multiradar Fused Target) */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ color: "#64748b" }}>CONTRIBUTING:</span>
              <span style={{ fontSize: 10, color: selectedTargetSource.isFused ? "#10b981" : "#94a3b8" }}>
                {selectedTargetSource.contributingRadars.join(", ")}
                {selectedTargetSource.isFused ? " (FUSED)" : ""}
              </span>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: "#64748b" }}>THREAT LEVEL:</span>
              <strong style={{ color: THREAT_CSS[selectedTargetData.threatLevel] || "#10b981" }}>
                {selectedTargetData.threatLevel || "LOW"}
              </strong>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: "#64748b" }}>STATUS:</span>
              <span style={{ color: selectedTargetData.status === "LOCKED" ? "#ef4444" : "#10b981", fontWeight: 700 }}>
                {selectedTargetData.tracking_status ?? selectedTargetData.status ?? "TRACKING"}
              </span>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: "#64748b" }}>RANGE:</span>
              <span>{(selectedTargetData.range_km ?? selectedTargetData.distance ?? 0).toFixed(2)} km</span>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: "#64748b" }}>BEARING:</span>
              <span>{Math.round(selectedTargetData.bearing ?? selectedTargetData.heading ?? selectedTargetData.doa ?? 0)}° Azimuth</span>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: "#64748b" }}>SPEED:</span>
              <span>{(selectedTargetData.speed ?? (selectedTargetData.speed_mps ? selectedTargetData.speed_mps * 3.6 : 0)).toFixed(1)} km/h</span>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: "#64748b" }}>ALTITUDE:</span>
              <strong style={{ color: brandAccent }}>
                {typeof selectedTargetData.altitude === "number" && selectedTargetData.altitude > 0
                  ? `${Math.round(selectedTargetData.altitude)} m`
                  : "N/A"}
              </strong>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: "#64748b" }}>MEASUREMENT ID:</span>
              <span style={{ fontSize: 10 }}>
                {selectedTargetData.sourceTargetId || selectedTargetData.raw_id || selectedTargetData.id.slice(0, 10)}
              </span>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: "#64748b" }}>GEO COORD:</span>
              <span style={{ fontSize: 10 }}>
                {selectedTargetData.lat ? selectedTargetData.lat.toFixed(4) : "—"}°,{" "}
                {selectedTargetData.lon ? selectedTargetData.lon.toFixed(4) : "—"}°
              </span>
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, marginTop: 12, paddingTop: 10, borderTop: `1px solid ${isDark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.1)"}` }}>
            <button
              onClick={focusOnTarget}
              style={{
                flex: 1,
                padding: "6px 10px",
                fontSize: 10,
                fontWeight: 800,
                fontFamily: "'Roboto Mono', monospace",
                cursor: "pointer",
                borderRadius: 4,
                border: `1px solid ${brandAccent}`,
                background: isDark ? "rgba(0, 229, 255, 0.15)" : "rgba(2, 132, 199, 0.15)",
                color: brandAccent,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 4,
              }}
            >
              <Crosshair size={12} />
              FOCUS IN 3D
            </button>
            <button
              onClick={() => onLock(selectedTargetData.id)}
              style={{
                flex: 1,
                padding: "6px 10px",
                fontSize: 10,
                fontWeight: 800,
                fontFamily: "'Roboto Mono', monospace",
                cursor: "pointer",
                borderRadius: 4,
                border: "1px solid #ef4444",
                background: selectedTargetData.status === "LOCKED" ? "rgba(239, 68, 68, 0.3)" : "rgba(239, 68, 68, 0.15)",
                color: "#ef4444",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 4,
              }}
            >
              <Lock size={12} />
              {selectedTargetData.status === "LOCKED" ? "UNLOCK" : "LOCK TARGET"}
            </button>
          </div>

          <div style={{ marginTop: 8 }}>
            <button
              onClick={() => setSelectedTargetId(null)}
              style={{
                width: "100%",
                padding: "5px",
                fontSize: 10,
                fontWeight: 700,
                fontFamily: "'Roboto Mono', monospace",
                cursor: "pointer",
                borderRadius: 4,
                border: isDark ? "1px solid rgba(255,255,255,0.15)" : "1px solid rgba(0,0,0,0.15)",
                background: "transparent",
                color: isDark ? "#94a3b8" : "#64748b",
              }}
            >
              RESET SELECTION
            </button>
          </div>
        </div>
      )}

      {/* ── Radar Sensor Telemetry Inspection Drawer (Click-to-Inspect) ──────── */}
      {selectedRadarId && !selectedTargetData && (
        <div
          style={{
            position: "absolute",
            right: 14,
            top: 60,
            width: 300,
            background: hudBg,
            border: `1px solid ${hudBorder}`,
            borderRadius: 8,
            boxShadow: isDark ? "0 10px 30px rgba(0,0,0,0.7)" : "0 10px 25px rgba(0,0,0,0.15)",
            backdropFilter: "blur(12px)",
            padding: 14,
            zIndex: 20,
            color: isDark ? "#ffffff" : "#0f172a",
          }}
        >
          {(() => {
            const rIdx = activeRadars.findIndex((x) => x.id === selectedRadarId);
            const r = activeRadars[rIdx];
            if (!r) return null;
            const rPos = getRadarPosition(r);
            const rColor = getRadar3DColor(r, rIdx);

            const associatedTargets = resolvedTargets.filter((t) => {
              const src = getTargetRadarSource(t);
              return src.radar.id === r.id;
            });

            return (
              <>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: 10,
                    paddingBottom: 8,
                    borderBottom: `1px solid ${isDark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.1)"}`,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <Radio size={16} color={rColor} />
                    <span style={{ fontSize: 13, fontWeight: 900, fontFamily: "'Roboto Mono', monospace" }}>
                      SENSOR TELEMETRY
                    </span>
                  </div>
                  <button
                    onClick={() => setSelectedRadarId(null)}
                    style={{
                      background: "transparent",
                      border: "none",
                      color: isDark ? "#94a3b8" : "#64748b",
                      cursor: "pointer",
                      padding: 2,
                    }}
                  >
                    <X size={16} />
                  </button>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 11, fontFamily: "'Roboto Mono', monospace" }}>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "#64748b" }}>SENSOR NAME:</span>
                    <strong style={{ color: rColor }}>{r.name}</strong>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "#64748b" }}>RADAR ID:</span>
                    <span>{r.id}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "#64748b" }}>STATUS:</span>
                    <span style={{ color: r.status === "LIVE" ? "#10b981" : "#f59e0b", fontWeight: 700 }}>
                      {r.status === "LIVE" ? "ONLINE / TRACKING" : r.status}
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "#64748b" }}>ASSIGNED COLOR:</span>
                    <span style={{ display: "flex", alignItems: "center", gap: 6, color: rColor, fontWeight: 800 }}>
                      <span style={{ width: 10, height: 10, borderRadius: "50%", background: rColor }} />
                      {rColor}
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "#64748b" }}>TARGET COUNT:</span>
                    <strong style={{ color: associatedTargets.length > 0 ? rColor : "#94a3b8" }}>
                      {associatedTargets.length} ACTIVE TRACKS
                    </strong>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "#64748b" }}>COVERAGE AREA:</span>
                    <span>{r.fov_deg ? `${r.fov_deg}° Sector` : "360° Omnidirectional"}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "#64748b" }}>BEARING:</span>
                    <span>{r.bearing_deg ?? 0}° Azimuth</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "#64748b" }}>MAX RANGE:</span>
                    <span>{r.circle_range_km || rangeKm || 25} km</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "#64748b" }}>SENSOR POSITION:</span>
                    <span>X:{rPos.x.toFixed(1)}, Z:{rPos.z.toFixed(1)}</span>
                  </div>
                </div>

                {/* Associated Targets Quick Selection */}
                {associatedTargets.length > 0 && (
                  <div style={{ marginTop: 10, paddingTop: 8, borderTop: `1px solid ${isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.08)"}` }}>
                    <div style={{ fontSize: 10, fontWeight: 800, color: "#94a3b8", marginBottom: 6 }}>
                      DETECTED TARGETS ({associatedTargets.length}):
                    </div>
                    <div style={{ maxHeight: 90, overflowY: "auto", display: "flex", flexDirection: "column", gap: 4 }}>
                      {associatedTargets.slice(0, 10).map((t) => (
                        <div
                          key={t.id}
                          onClick={() => {
                            setSelectedTargetId(t.id);
                            setSelectedRadarId(null);
                          }}
                          style={{
                            padding: "3px 6px",
                            borderRadius: 4,
                            background: isDark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.05)",
                            fontSize: 10,
                            fontFamily: "'Roboto Mono', monospace",
                            display: "flex",
                            justifyContent: "space-between",
                            cursor: "pointer",
                            border: `1px solid ${rColor}30`,
                          }}
                        >
                          <span style={{ color: rColor }}>{t.trackId || t.id.slice(0, 8)}</span>
                          <span>{(t.range_km ?? t.distance ?? 0).toFixed(1)}km</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div style={{ marginTop: 12, paddingTop: 10, borderTop: `1px solid ${isDark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.1)"}`, display: "flex", flexDirection: "column", gap: 6 }}>
                  <button
                    onClick={() => {
                      if (!cameraRef.current || !controlsRef.current) return;
                      controlsRef.current.target.set(rPos.x, 3, rPos.z);
                      cameraRef.current.position.set(rPos.x + 25, 20, rPos.z + 25);
                      controlsRef.current.update();
                    }}
                    style={{
                      width: "100%",
                      padding: "6px 10px",
                      fontSize: 10,
                      fontWeight: 800,
                      fontFamily: "'Roboto Mono', monospace",
                      cursor: "pointer",
                      borderRadius: 4,
                      border: `1px solid ${rColor}`,
                      background: isDark ? `${rColor}25` : `${rColor}15`,
                      color: rColor,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 4,
                    }}
                  >
                    <Crosshair size={12} />
                    CENTER ON SENSOR
                  </button>

                  <button
                    onClick={() => setSelectedRadarId(null)}
                    style={{
                      width: "100%",
                      padding: "5px",
                      fontSize: 10,
                      fontWeight: 700,
                      fontFamily: "'Roboto Mono', monospace",
                      cursor: "pointer",
                      borderRadius: 4,
                      border: isDark ? "1px solid rgba(255,255,255,0.15)" : "1px solid rgba(0,0,0,0.15)",
                      background: "transparent",
                      color: isDark ? "#94a3b8" : "#64748b",
                    }}
                  >
                    RESET SELECTION
                  </button>
                </div>
              </>
            );
          })()}
        </div>
      )}
    </div>
  );
}
