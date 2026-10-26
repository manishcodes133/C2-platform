import { getApiBaseUrl } from "../../../api/endpoints";
/**
 * useMilestonePlaybackWebRTC.ts
 * =============================
 * Dedicated WebRTC hook for Milestone XProtect recorded playback streams.
 *
 * Milestone WebRTC Playback pipeline:
 *   1. Playback session is initiated via backend (POST /api/vms/cameras/{id}/playback)
 *      which returns { session_id, offer_sdp, ice_servers, protocol: "WebRTC" }.
 *   2. Browser creates RTCPeerConnection and sets offer_sdp as remoteDescription.
 *   3. Browser creates an SDP answer.
 *   4. PATCH /api/vms/cameras/{id}/webrtc/answer?session_id=…&answer_sdp=…
 *   5. POST /api/vms/cameras/{id}/webrtc/ice (browser → Milestone ICE)
 *   6. GET  /api/vms/cameras/{id}/webrtc/ice (Milestone → browser ICE, polled)
 *
 * Media packets flow directly via WebRTC peer connection to the browser video element.
 */

import { useState, useCallback, useRef, useEffect } from "react";
import type { VMSPlaybackResponse } from "../api";

export type MilestonePlaybackStatus =
  | "idle"
  | "connecting"
  | "connected"
  | "error"
  | "closed";

const env = (import.meta as unknown as { env?: Record<string, string> }).env;
const API = env?.VITE_API_URL ?? env?.VITE_API_BASE_URL ?? getApiBaseUrl();

async function patchAnswer(
  cameraId: string,
  sessionId: string,
  answerSdp: string,
  signal: AbortSignal
): Promise<void> {
  const answerDescription = answerSdp.trim().startsWith("{")
    ? answerSdp
    : JSON.stringify({ type: "answer", sdp: answerSdp });

  const params = new URLSearchParams({
    session_id: sessionId,
    answer_sdp: answerDescription,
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
    candidates: candidates.map((c) => JSON.stringify(c)),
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
    console.warn("[MilestonePlaybackWebRTC] ICE POST failed:", resp.status, text);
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

export function useMilestonePlaybackWebRTC(
  cameraId: string,
  playbackData: VMSPlaybackResponse | null
) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [status, setStatus] = useState<MilestonePlaybackStatus>("idle");
  const [error, setError] = useState<string | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const iceTimerRef = useRef<number>();
  const pendingIce = useRef<RTCIceCandidate[]>([]);

  const cleanup = useCallback(() => {
    abortRef.current?.abort();
    if (iceTimerRef.current) clearInterval(iceTimerRef.current);

    if (pcRef.current) {
      pcRef.current.ontrack = null;
      pcRef.current.onicecandidate = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }

    setStream(null);
    pendingIce.current = [];
  }, []);

  const connect = useCallback(async () => {
    if (!cameraId || !playbackData || !playbackData.offer_sdp || !playbackData.session_id) {
      return;
    }

    cleanup();

    const controller = new AbortController();
    abortRef.current = controller;
    const signal = controller.signal;

    setStatus("connecting");
    setError(null);

    try {
      const sessionId = String(playbackData.session_id);
      const offerSdp = playbackData.offer_sdp;
      const iceServers = playbackData.ice_servers ?? [];

      const pc = new RTCPeerConnection({
        iceServers: iceServers.length > 0 ? iceServers : [{ urls: "stun:stun.l.google.com:19302" }],
      });
      pcRef.current = pc;

      // Create commands DataChannel to match Milestone's offer SDP (m=application 9 UDP/DTLS/SCTP webrtc-datachannel)
      pc.createDataChannel("commands", { protocol: "videoos-commands" });

      pc.ontrack = (evt) => {
        if (evt.streams && evt.streams[0]) {
          setStream(evt.streams[0]);
          setStatus("connected");
        }
      };

      pc.onconnectionstatechange = () => {
        if (!pcRef.current) return;
        const state = pcRef.current.connectionState;
        if (state === "connected") {
          setStatus("connected");
        } else if (state === "failed" || state === "disconnected") {
          setStatus("error");
          setError(`WebRTC connection state: ${state}`);
        } else if (state === "closed") {
          setStatus("closed");
        }
      };

      pc.onicecandidate = (evt) => {
        if (evt.candidate) {
          pendingIce.current.push(evt.candidate);
        }
      };

      // Set offer SDP
      const formattedOffer = offerSdp.startsWith("v=")
        ? offerSdp
        : offerSdp;

      await pc.setRemoteDescription(
        new RTCSessionDescription({ type: "offer", sdp: formattedOffer })
      );

      if (signal.aborted) return;

      // Create & set answer SDP
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      if (signal.aborted) return;

      // Send SDP answer to Milestone via proxy endpoint
      await patchAnswer(cameraId, sessionId, answer.sdp || "", signal);

      // Flush local ICE candidates
      if (pendingIce.current.length > 0) {
        await postIceCandidates(cameraId, sessionId, pendingIce.current, signal);
        pendingIce.current = [];
      }

      // Periodically poll Milestone for remote ICE candidates
      const seenCandidates = new Set<string>();
      iceTimerRef.current = window.setInterval(async () => {
        if (signal.aborted || !pcRef.current) return;
        try {
          const candidates = await pollIceCandidates(cameraId, sessionId, signal);
          for (const candInit of candidates) {
            const key = JSON.stringify(candInit);
            if (!seenCandidates.has(key)) {
              seenCandidates.add(key);
              if (pcRef.current && pcRef.current.remoteDescription) {
                await pcRef.current.addIceCandidate(candInit).catch((e) => {
                  console.warn("[MilestonePlaybackWebRTC] addIceCandidate failed:", e);
                });
              }
            }
          }
        } catch {
          // ignore transient poll errors
        }
      }, 500);

    } catch (err: any) {
      if (signal.aborted) return;
      console.error("[MilestonePlaybackWebRTC] Connection error:", err);
      setStatus("error");
      setError(err.message ?? "WebRTC playback connection failed");
    }
  }, [cameraId, playbackData, cleanup]);

  useEffect(() => {
    if (playbackData?.offer_sdp && playbackData?.session_id) {
      connect();
    } else {
      cleanup();
      setStatus("idle");
    }

    return () => {
      cleanup();
    };
  }, [playbackData?.session_id, playbackData?.offer_sdp, cameraId]);

  return {
    stream,
    status,
    error,
    reconnect: connect,
  };
}
