import { useCallback, useEffect, useRef, useState } from "react";
import { getApiBaseUrl } from "../../../api/endpoints";

export default function useLiveNarrowband(streamId: string | null, enabled: boolean) {
  const abort = useRef<AbortController | null>(null);
  const context = useRef<AudioContext | null>(null);
  const playAt = useRef(0);
  const audioAttempt = useRef(0);
  const [running, setRunning] = useState(false);
  const [connected, setConnected] = useState(false);
  const [listening, setListening] = useState(false);
  const [samples, setSamples] = useState<number[]>([]);
  const [mode, setMode] = useState("IQ");
  const [error, setError] = useState<string | null>(null);
  const release = useCallback(() => {
    audioAttempt.current += 1;
    abort.current?.abort(); abort.current = null;
    if (context.current) void context.current.close();
    context.current = null; playAt.current = 0;
  }, []);
  const stop = useCallback(() => { release(); setRunning(false); setConnected(false); setListening(false); setSamples([]); }, [release]);
  useEffect(() => { stop(); setError(null); return release; }, [streamId, enabled, stop, release]);
  const toggleAudio = async () => {
    const attempt = ++audioAttempt.current;
    if (context.current) { void context.current.close(); context.current = null; setListening(false); return; }
    let audio: AudioContext | null = null;
    try { const request = abort.current; audio = new AudioContext(); await audio.resume(); if (!request || request.signal.aborted || request !== abort.current || attempt !== audioAttempt.current) { void audio.close(); return; } context.current = audio; playAt.current = 0; setListening(true); }
    catch { if (audio && audio.state !== "closed") void audio.close(); if (attempt === audioAttempt.current) setError("Audio could not start. Retry Listen."); }
  };
  const start = async () => {
    if (!enabled || !streamId) return;
    stop(); setError(null); setMode("IQ");
    const controller = new AbortController(); abort.current = controller; setRunning(true);
    try {
      const response = await fetch(`${getApiBaseUrl()}/decodio/streams/${encodeURIComponent(streamId)}/samples`, {credentials: "include", signal: controller.signal});
      if (!response.ok) { const body = await response.json(); throw new Error(body.detail || "Live sample connection failed"); }
      if (!response.body) throw new Error("Streaming responses are unavailable in this browser");
      const reader = response.body.getReader(), decoder = new TextDecoder();
      let pending = "", lastDraw = 0;
      while (!controller.signal.aborted) {
        const {value, done} = await reader.read();
        if (controller.signal.aborted || abort.current !== controller) break;
        if (done) throw new Error("Live sample stream ended. Retry Start.");
        pending += decoder.decode(value, {stream: true});
        let end: number;
        while ((end = pending.indexOf("\n")) >= 0) {
          const line = pending.slice(0, end); pending = pending.slice(end + 1);
          if (!line.trim()) continue;
          const frame = JSON.parse(line);
          if (frame.error) throw new Error(frame.error);
          setConnected(true);
          setMode(frame.mode);
          if (Date.now() - lastDraw >= 50) { setSamples(frame.waveform); lastDraw = Date.now(); }
          const audio = context.current;
          if (audio && frame.audio?.length) {
            const buffer = audio.createBuffer(1, frame.audio.length, frame.sample_rate);
            buffer.copyToChannel(new Float32Array(frame.audio), 0);
            const source = audio.createBufferSource(); source.buffer = buffer;
            const gain = audio.createGain(); gain.gain.value = 0.5;
            source.connect(gain); gain.connect(audio.destination);
            source.onended = () => { source.disconnect(); gain.disconnect(); };
            if (playAt.current < audio.currentTime || playAt.current > audio.currentTime + 1) playAt.current = audio.currentTime + 0.1;
            source.start(playAt.current); playAt.current += buffer.duration;
          }
        }
      }
    } catch (failure) {
      if (!controller.signal.aborted) { setError(failure instanceof Error ? failure.message : "Live sample connection failed"); stop(); }
    }
  };
  return {start, stop, toggleAudio, running, connected, listening, samples, mode, error};
}
