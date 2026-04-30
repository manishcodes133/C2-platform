/**
 * useRadarHistory — history buffer + frame-by-frame replay engine
 *
 * Responsibilities:
 *   - Accumulate live target snapshots into a ring buffer (max 500 frames)
 *   - When history mode activates: freeze live updates, replay buffered frames
 *   - Expose replay controls: play/pause, speed, frame index
 *   - Return the "active" target list (live OR replayed)
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { ScopeTarget } from "./RadarCanvas";

const MAX_FRAMES = 500;

export interface ReplayControls {
  playing:    boolean;
  speed:      number;       // 1 | 2 | 5
  frameIndex: number;
  totalFrames: number;
  play:       () => void;
  pause:      () => void;
  setSpeed:   (s: number) => void;
  seek:       (idx: number) => void;
}

export function useRadarHistory(
  liveTargets: ScopeTarget[],
  historyActive: boolean,
): { displayTargets: ScopeTarget[]; replay: ReplayControls } {
  // ── Ring buffer of live snapshots ─────────────────────────────────────────
  const bufferRef   = useRef<ScopeTarget[][]>([]);
  const rafRef      = useRef<number | null>(null);
  const lastTickRef = useRef<number>(0);

  // ── Replay state (use refs for rAF loop, state for UI) ────────────────────
  const [frameIndex,  setFrameIndex]  = useState(0);
  const [playing,     setPlaying]     = useState(true);
  const [speed,       setSpeedState]  = useState(1);
  const [replayFrame, setReplayFrame] = useState<ScopeTarget[]>([]);

  const frameIndexRef = useRef(0);
  const playingRef    = useRef(true);
  const speedRef      = useRef(1);

  // ── Accumulate live frames when NOT in history mode ───────────────────────
  useEffect(() => {
    if (historyActive) return;
    if (liveTargets.length === 0) return;

    const snapshot = liveTargets.map((t) => ({ ...t }));
    bufferRef.current.push(snapshot);
    if (bufferRef.current.length > MAX_FRAMES) {
      bufferRef.current.shift();
    }
  }, [liveTargets, historyActive]);

  // ── Start / stop replay loop ──────────────────────────────────────────────
  useEffect(() => {
    if (!historyActive) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      frameIndexRef.current = 0;
      setFrameIndex(0);
      setPlaying(true);
      playingRef.current = true;
      console.log("[RADAR] HISTORY mode OFF — live data resumed");
      return;
    }

    const total = bufferRef.current.length;
    console.log("[RADAR] HISTORY mode ON — frames:", total);
    if (total === 0) {
      console.warn("[RADAR] History buffer empty — no frames to replay");
      return;
    }

    // ms per frame based on speed (target ~10 fps replay)
    const MS_PER_FRAME = () => 100 / speedRef.current;

    const tick = (ts: number) => {
      if (!playingRef.current) {
        rafRef.current = requestAnimationFrame(tick);
        return;
      }
      if (ts - lastTickRef.current >= MS_PER_FRAME()) {
        lastTickRef.current = ts;
        const buf = bufferRef.current;
        if (buf.length === 0) { rafRef.current = requestAnimationFrame(tick); return; }

        const idx = frameIndexRef.current % buf.length;
        setReplayFrame(buf[idx]);
        frameIndexRef.current = (idx + 1) % buf.length;
        setFrameIndex(frameIndexRef.current);
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [historyActive]);

  // ── Controls ──────────────────────────────────────────────────────────────
  const play = useCallback(() => {
    playingRef.current = true;
    setPlaying(true);
  }, []);

  const pause = useCallback(() => {
    playingRef.current = false;
    setPlaying(false);
  }, []);

  const setSpeed = useCallback((s: number) => {
    speedRef.current = s;
    setSpeedState(s);
  }, []);

  const seek = useCallback((idx: number) => {
    const clamped = Math.max(0, Math.min(idx, bufferRef.current.length - 1));
    frameIndexRef.current = clamped;
    setFrameIndex(clamped);
    if (bufferRef.current[clamped]) {
      setReplayFrame(bufferRef.current[clamped]);
    }
  }, []);

  const displayTargets = historyActive ? replayFrame : liveTargets;

  return {
    displayTargets,
    replay: {
      playing,
      speed,
      frameIndex,
      totalFrames: bufferRef.current.length,
      play,
      pause,
      setSpeed,
      seek,
    },
  };
}
