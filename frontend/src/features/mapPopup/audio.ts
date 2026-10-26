/** Optional audio cue for HIGH/CRITICAL pop-ups (off unless the operator enables it). */

let ctx: AudioContext | null = null;

export const playAlertCue = (severity: "HIGH" | "CRITICAL"): void => {
  try {
    ctx = ctx ?? new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    const beeps = severity === "CRITICAL" ? 3 : 2;
    for (let i = 0; i < beeps; i += 1) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = ctx.currentTime + i * 0.22;
      osc.type = "square";
      osc.frequency.value = severity === "CRITICAL" ? 988 : 784;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.12, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.2);
    }
  } catch {
    // Autoplay policy or no audio device — the cue is best-effort.
  }
};
