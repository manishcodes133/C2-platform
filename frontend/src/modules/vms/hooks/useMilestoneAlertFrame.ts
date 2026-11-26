/**
 * useMilestoneAlertFrame.ts
 * =========================
 * Milestone alarms carry no snapshot (GET /alarms/{id}/snapshots is empty for
 * camera events), so the alert card captures one still frame itself:
 *
 *   1. open a short Milestone WebRTC playback at the alarm time (existing
 *      POST /api/vms/cameras/{id}/playback + useMilestonePlaybackWebRTC),
 *   2. draw the first decoded frame onto a canvas -> JPEG data URL,
 *   3. close the playback session immediately.
 *
 * Frames are cached per alert for the browser session, so re-expanding a card
 * shows the image instantly without opening another stream.
 */
import { useEffect, useRef, useState } from "react";
import { vmsPlaybackUrl, type VMSPlaybackResponse } from "../api";
import { useMilestonePlaybackWebRTC } from "./useMilestonePlaybackWebRTC";

export type AlertFrameStatus = "idle" | "loading" | "ready" | "unavailable";

const CAPTURE_TIMEOUT_MS = 15000;
const PLAYBACK_WINDOW_MS = 60000;
const frameCache = new Map<string, string>();

function grabFrame(stream: MediaStream): Promise<string> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;

    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      video.pause();
      video.srcObject = null;
      fn();
    };

    const draw = () => {
      if (!video.videoWidth || !video.videoHeight) return false;
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        finish(() => reject(new Error("Canvas unavailable")));
        return true;
      }
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL("image/jpeg", 0.85);
      finish(() => resolve(url));
      return true;
    };

    // Wait until a real frame is decoded (dimensions known), polling briefly.
    const tryDraw = () => {
      if (settled) return;
      if (!draw()) window.setTimeout(tryDraw, 150);
    };
    video.onloadeddata = tryDraw;
    window.setTimeout(() => finish(() => reject(new Error("No frame decoded"))), 8000);
    video.play().catch(() => {
      /* autoplay of a muted element is allowed; loadeddata still fires */
    });
  });
}

/**
 * @param cameraId  C2 camera UUID, or null to stay idle (e.g. card collapsed / not Milestone)
 * @param alarmTime ISO timestamp of the alarm
 * @param cacheKey  alert id, used to cache the captured frame
 */
export function useMilestoneAlertFrame(
  cameraId: string | null,
  alarmTime: string | undefined,
  cacheKey: string,
) {
  const cached = frameCache.get(cacheKey) ?? null;
  const [frameUrl, setFrameUrl] = useState<string | null>(cached);
  const [status, setStatus] = useState<AlertFrameStatus>(cached ? "ready" : "idle");
  const [playbackData, setPlaybackData] = useState<VMSPlaybackResponse | null>(null);
  const capturingRef = useRef<string | null>(null);
  const latestKeyRef = useRef(cacheKey);
  latestKeyRef.current = cacheKey;

  // The same component may switch alerts (e.g. the Alerts page detail panel): reset per alert.
  const [stateKey, setStateKey] = useState(cacheKey);
  if (stateKey !== cacheKey) {
    const next = frameCache.get(cacheKey) ?? null;
    setStateKey(cacheKey);
    setFrameUrl(next);
    setStatus(next ? "ready" : "idle");
    setPlaybackData(null);
  }

  const active = Boolean(cameraId && alarmTime) && status !== "ready" && status !== "unavailable";
  const { stream, status: rtcStatus } = useMilestonePlaybackWebRTC(
    cameraId ?? "",
    active ? playbackData : null,
  );

  // 1. Request a playback session at the alarm time.
  useEffect(() => {
    if (!cameraId || !alarmTime || frameCache.has(cacheKey)) return;
    const start = new Date(alarmTime);
    if (isNaN(start.getTime())) {
      setStatus("unavailable");
      return;
    }
    let cancelled = false;
    setStatus("loading");
    const end = new Date(start.getTime() + PLAYBACK_WINDOW_MS);
    vmsPlaybackUrl(cameraId, start.toISOString(), end.toISOString())
      .then(({ data }) => {
        if (cancelled) return;
        if (data?.offer_sdp && data?.session_id) {
          setPlaybackData(data);
        } else {
          setStatus("unavailable");
        }
      })
      .catch(() => {
        if (!cancelled) setStatus("unavailable");
      });
    const timer = window.setTimeout(() => {
      if (!cancelled && !frameCache.has(cacheKey)) {
        setStatus("unavailable");
        setPlaybackData(null);
      }
    }, CAPTURE_TIMEOUT_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      setPlaybackData(null); // closes the WebRTC session via the playback hook
    };
  }, [cameraId, alarmTime, cacheKey]);

  // 2. Grab one frame once the stream arrives, then close the session.
  useEffect(() => {
    // playbackData is reset on alert switch, so a stale stream from the previous alert is never captured.
    if (!stream || !playbackData || capturingRef.current === cacheKey || frameCache.has(cacheKey)) return;
    const key = cacheKey;
    capturingRef.current = key;
    grabFrame(stream)
      .then((url) => {
        frameCache.set(key, url);
        if (latestKeyRef.current !== key) return; // user moved to another alert
        setFrameUrl(url);
        setStatus("ready");
      })
      .catch(() => {
        if (latestKeyRef.current === key) setStatus("unavailable");
      })
      .finally(() => {
        if (capturingRef.current === key) capturingRef.current = null;
        if (latestKeyRef.current === key) setPlaybackData(null);
      });
  }, [stream, playbackData, cacheKey]);

  // 3. WebRTC failure -> give up quietly.
  useEffect(() => {
    if (rtcStatus === "error" && status === "loading") {
      setStatus("unavailable");
      setPlaybackData(null);
    }
  }, [rtcStatus, status]);

  return { frameUrl, status };
}
