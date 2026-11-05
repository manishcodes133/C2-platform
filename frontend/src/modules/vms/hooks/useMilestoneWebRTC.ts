import { getApiBaseUrl } from "../../../api/endpoints";
/**
 * useMilestoneWebRTC.ts
 * =====================
 * WebRTC hook for Milestone XProtect live streaming.
 *
 * Milestone signalling pipeline:
 *   1. POST /api/vms/cameras/{id}/live
 *      → { session_id, offer_sdp, ice_servers, provider: "milestone" }
 *   2. Browser creates RTCPeerConnection and sets offerSDP as remoteDescription.
 *   3. Browser creates an SDP answer.
 *   4. PATCH /api/vms/cameras/{id}/webrtc/answer?sessionId=…&answer_sdp=…
 *   5. POST /api/vms/cameras/{id}/webrtc/ice  (browser → Milestone ICE)
 *   6. GET  /api/vms/cameras/{id}/webrtc/ice  (Milestone → browser ICE, polled)
 *
 * FastAPI is a pure signalling proxy; media packets NEVER traverse the backend.
 * The browser never receives a Milestone token.
 */

import { useState, useCallback, useRef, useEffect } from "react";

const PTZ_CHANNEL_LABEL = "commands";
const PTZ_CHANNEL_PROTOCOL = "videoos-commands";

const milestonePtzChannels = new Map<string, RTCDataChannel>();
const milestonePendingDirections = new Map<string, { direction: string; speed?: number }>();
// Cameras whose current motion was started with ptzMoveStart (needs ptzMoveStop).
const milestoneSpeedMoving = new Set<string>();

// direction → [pan, tilt, zoom] for ptzMoveStart (tilt: -1 = up, 1 = down per Milestone docs)
const MOVE_START_VECTORS: Record<string, [number, number, number]> = {
  up: [0, -1, 0],
  down: [0, 1, 0],
  left: [-1, 0, 0],
  right: [1, 0, 0],
  upLeft: [-1, -1, 0],
  upRight: [1, -1, 0],
  downLeft: [-1, 1, 0],
  downRight: [1, 1, 0],
  zoomIn: [0, 0, 1],
  zoomOut: [0, 0, -1],
};

function buildPtzCommand(cameraId: string, direction: string, speed?: number): string {
  const vec = MOVE_START_VECTORS[direction];
  if (speed !== undefined && vec) {
    milestoneSpeedMoving.add(cameraId);
    return JSON.stringify({
      ApiVersion: "1.0",
      type: "request",
      method: "ptzMoveStart",
      params: {
        pan: vec[0],
        tilt: vec[1],
        zoom: vec[2],
        panSpeed: speed,
        tiltSpeed: speed,
        zoomSpeed: speed,
      },
    });
  }
  if (direction === "stop" && milestoneSpeedMoving.delete(cameraId)) {
    return JSON.stringify({ ApiVersion: "1.0", type: "request", method: "ptzMoveStop" });
  }
  return JSON.stringify({
    ApiVersion: "1.0",
    type: "request",
    method: "ptzMove",
    params: { direction },
  });
}

export function sendMilestonePtzCommand(
  cameraId: string,
  direction: string,
  speed?: number
): "sent" | "queued" | "unavailable" {
  const channel = milestonePtzChannels.get(cameraId);
  if (channel && channel.readyState === "open") {
    channel.send(buildPtzCommand(cameraId, direction, speed));
    return "sent";
  }

  if (channel && channel.readyState === "connecting") {
    milestonePendingDirections.set(cameraId, { direction, speed });
    return "queued";
  }

  return "unavailable";
}

export type MilestoneWebRTCStatus =
  | "idle"
  | "connecting"
  | "connected"
  | "error"
  | "closed";

interface MilestoneWebRTCOptions {
  autoConnect?: boolean;
  reconnectDelay?: number;
  maxReconnectAttempts?: number;
  icePollingInterval?: number; // ms, default 500
}

interface UseMilestoneWebRTCResult {
  stream: MediaStream | null;
  status: MilestoneWebRTCStatus;
  error: string | null;
  connect: () => Promise<void>;
  disconnect: () => void;
  reconnect: () => Promise<void>;
}

const env = (import.meta as unknown as { env?: Record<string, string> }).env;
const API =
  env?.VITE_API_URL ??
  env?.VITE_API_BASE_URL ??
  getApiBaseUrl();

// ─── Signalling helpers ───────────────────────────────────────────────────────

interface LiveStreamResponse {
  provider: string;
  camera_id: string;
  session_id: string;
  offer_sdp: string;
  ice_servers: RTCIceServer[];
}

async function fetchLiveStream(
  cameraId: string,
  signal: AbortSignal
): Promise<LiveStreamResponse> {
  const resp = await fetch(`${API}/api/vms/cameras/${cameraId}/live`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    // The endpoint requires the session cookie; the API is on another origin.
    credentials: "include",
    signal,
  });
  if (!resp.ok) {
    const text = await resp.text().catch(() => "");
    throw new Error(`Failed to start Milestone session (${resp.status}): ${text}`);
  }
  return resp.json();
}

async function patchAnswer(
  cameraId: string,
  sessionId: string,
  answerSdp: string,
  signal: AbortSignal
): Promise<void> {
  const params = new URLSearchParams({
    session_id: sessionId,
    answer_sdp: answerSdp,
  });
  const resp = await fetch(
    `${API}/api/vms/cameras/${cameraId}/webrtc/answer?${params}`,
    { method: "PATCH", credentials: "include", signal }
  );
  if (!resp.ok) {
    const text = await resp.text().catch(() => "");
    throw new Error(`Failed to send SDP answer (${resp.status}): ${text}`);
  }
}

async function postIceCandidates(
  cameraId: string,
  sessionId: string,
  candidates: RTCIceCandidate[],
  signal: AbortSignal
): Promise<void> {
  const body = {
    sessionId,
    iceCandidates: candidates.map((c) => ({
      candidate: c.candidate,
      sdpMid: c.sdpMid,
      sdpMLineIndex: c.sdpMLineIndex,
    })),
  };
  const resp = await fetch(
    `${API}/api/vms/cameras/${cameraId}/webrtc/ice`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      credentials: "include",
      signal,
    }
  );
  if (!resp.ok) {
    const text = await resp.text().catch(() => "");
    console.warn("[MilestoneWebRTC] ICE POST failed:", resp.status, text);
  }
}

async function pollIceCandidates(
  cameraId: string,
  sessionId: string,
  signal: AbortSignal
): Promise<RTCIceCandidateInit[]> {
  const resp = await fetch(
    `${API}/api/vms/cameras/${cameraId}/webrtc/ice?session_id=${sessionId}`,
    { credentials: "include", signal }
  );
  if (!resp.ok) return [];
  const data = await resp.json().catch(() => ({}));
  return (data.iceCandidates as RTCIceCandidateInit[]) ?? [];
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useMilestoneWebRTC(
  cameraId: string,
  options: MilestoneWebRTCOptions = {}
): UseMilestoneWebRTCResult {
  const {
    autoConnect = false,
    reconnectDelay = 4000,
    maxReconnectAttempts = 5,
    icePollingInterval = 500,
  } = options;

  const [stream, setStream] = useState<MediaStream | null>(null);
  const [status, setStatus] = useState<MilestoneWebRTCStatus>("idle");
  const [error, setError] = useState<string | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const reconnectRef = useRef(0);
  const timerRef = useRef<number>();
  const iceTimerRef = useRef<number>();
  const sessionIdRef = useRef<string>("");
  const manualDisconnect = useRef(false);
  const pendingIce = useRef<RTCIceCandidate[]>([]);
  const commandChannelRef = useRef<RTCDataChannel | null>(null);

  const cleanup = useCallback(() => {
    abortRef.current?.abort();
    if (timerRef.current) clearTimeout(timerRef.current);
    if (iceTimerRef.current) clearTimeout(iceTimerRef.current);

    if (commandChannelRef.current) {
      try {
        commandChannelRef.current.close();
      } catch {
        // ignore
      }
      if (milestonePtzChannels.get(cameraId) === commandChannelRef.current) {
        milestonePtzChannels.delete(cameraId);
      }
      commandChannelRef.current = null;
    }
    milestonePendingDirections.delete(cameraId);

    pcRef.current?.close();
    pcRef.current = null;
    sessionIdRef.current = "";
    pendingIce.current = [];

    setStream(null);
  }, [cameraId]);

  const connect = useCallback(async () => {
    if (status === "connecting" || status === "connected") return;

    manualDisconnect.current = false;
    cleanup();
    setStatus("connecting");
    setError(null);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      // ── Step 1: Get the Milestone session / offerSDP ─────────────────────
      const liveStream = await fetchLiveStream(cameraId, controller.signal);

      if (!liveStream.offer_sdp) {
        throw new Error("Milestone did not return an offerSDP.");
      }

      sessionIdRef.current = liveStream.session_id;

      const iceServers: RTCIceServer[] =
        liveStream.ice_servers?.length > 0
          ? liveStream.ice_servers
          : [{ urls: "stun:stun.l.google.com:19302" }];

      // ── Step 2: Set up RTCPeerConnection ─────────────────────────────────
      const pc = new RTCPeerConnection({ iceServers });
      pcRef.current = pc;

      const commandChannel = pc.createDataChannel(PTZ_CHANNEL_LABEL, {
        protocol: PTZ_CHANNEL_PROTOCOL,
      });
      commandChannelRef.current = commandChannel;
      milestonePtzChannels.set(cameraId, commandChannel);

      commandChannel.onopen = () => {
        const pendingDirection = milestonePendingDirections.get(cameraId);
        if (pendingDirection) {
          try {
            commandChannel.send(
              buildPtzCommand(cameraId, pendingDirection.direction, pendingDirection.speed)
            );
          } catch (err) {
            console.warn(`[MilestoneWebRTC] Error flushing pending direction for camera ${cameraId}:`, err);
          }
          milestonePendingDirections.delete(cameraId);
        }
      };

      commandChannel.onerror = (err) => {
        console.warn(`[MilestoneWebRTC] PTZ command channel error for camera ${cameraId}:`, err);
      };

      commandChannel.onclose = () => {
        if (milestonePtzChannels.get(cameraId) === commandChannel) {
          milestonePtzChannels.delete(cameraId);
        }
      };

      pc.addTransceiver("video", { direction: "recvonly" });
      pc.addTransceiver("audio", { direction: "recvonly" });

      // Collect browser → Milestone ICE candidates
      pc.onicecandidate = (evt) => {
        if (evt.candidate) {
          pendingIce.current.push(evt.candidate);
          // Debounce sends: flush every 200 ms
          clearTimeout(iceTimerRef.current);
          iceTimerRef.current = window.setTimeout(() => {
            const batch = [...pendingIce.current];
            pendingIce.current = [];
            if (batch.length > 0 && sessionIdRef.current) {
              void postIceCandidates(
                cameraId,
                sessionIdRef.current,
                batch,
                controller.signal
              );
            }
          }, 200);
        }
      };

      // Collect stream tracks
      const streamPromise = new Promise<MediaStream>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error("Stream timeout")), 12000);
        pc.ontrack = (evt) => {
          clearTimeout(timeout);
          resolve(evt.streams[0]);
        };
      });

      pc.onconnectionstatechange = () => {
        switch (pc.connectionState) {
          case "connected":
            setStatus("connected");
            reconnectRef.current = 0;
            // Start polling Milestone ICE candidates
            startIcePolling(controller.signal);
            break;
          case "failed":
          case "disconnected":
            setStatus("error");
            setError("Connection lost");
            if (
              !manualDisconnect.current &&
              reconnectRef.current < maxReconnectAttempts
            ) {
              timerRef.current = window.setTimeout(() => {
                reconnectRef.current++;
                void connect();
              }, reconnectDelay);
            }
            break;
          case "closed":
            setStatus("closed");
            break;
        }
      };

      // ── Step 3: Set remote description (Milestone's offer) ───────────────
      await pc.setRemoteDescription({ type: "offer", sdp: liveStream.offer_sdp });

      // ── Step 4: Create and set local SDP answer ───────────────────────────
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      // ── Step 5: Send SDP answer to Milestone via FastAPI proxy ────────────
      await patchAnswer(
        cameraId,
        liveStream.session_id,
        answer.sdp ?? "",
        controller.signal
      );

      // ── Step 6: Wait for media tracks ────────────────────────────────────
      const mediaStream = await streamPromise;
      setStream(mediaStream);
      setStatus("connected");
      reconnectRef.current = 0;
      startIcePolling(controller.signal);
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      const msg = e instanceof Error ? e.message : "Connection failed";
      setError(msg);
      setStatus("error");
    }
  }, [cameraId, cleanup, reconnectDelay, maxReconnectAttempts, status]);

  /**
   * Poll Milestone for ICE candidates it has gathered and add them to the PC.
   * Runs until the abort signal fires.
   */
  const startIcePolling = useCallback(
    (signal: AbortSignal) => {
      const poll = async () => {
        if (signal.aborted || !pcRef.current) return;
        try {
          const candidates = await pollIceCandidates(
            cameraId,
            sessionIdRef.current,
            signal
          );
          for (const c of candidates) {
            if (c.candidate && pcRef.current) {
              await pcRef.current.addIceCandidate(new RTCIceCandidate(c));
            }
          }
        } catch {
          // Non-fatal polling error — keep looping
        }
        if (!signal.aborted) {
          iceTimerRef.current = window.setTimeout(poll, icePollingInterval);
        }
      };
      void poll();
    },
    [cameraId, icePollingInterval]
  );

  const disconnect = useCallback(() => {
    manualDisconnect.current = true;
    cleanup();
    setStatus("closed");
  }, [cleanup]);

  const reconnect = useCallback(async () => {
    reconnectRef.current = 0;
    await connect();
  }, [connect]);

  useEffect(() => {
    if (autoConnect) void connect();
    return cleanup;
  }, [autoConnect]);

  useEffect(() => cleanup, [cameraId]);

  return { stream, status, error, connect, disconnect, reconnect };
}

export default useMilestoneWebRTC;
