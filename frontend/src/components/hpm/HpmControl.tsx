/**
 * HpmControl.tsx
 *
 * Operator card for one HPM (high power microwave) mounted on the dual-axis APU.
 * The HPM is its own asset type and module, separate from the jammer; it is shown in the
 * APU screen because that is where its APU is pointed.
 *
 *   Connect  -> link to the HPM power supply (Modbus/TCP), unit set SAFE
 *   Arm      -> preheat, emission still off
 *   Fire     -> only while the APU is tracking a target AND on target (interlock)
 *   Stop     -> emission off immediately, always available
 *
 * The backend re-checks the interlock continuously and stops emission itself the moment
 * the APU leaves the target; this card only displays and requests.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { AlertTriangle, Crosshair, Octagon, Plug, Power, Radio, ShieldCheck } from "lucide-react";
import { useJammerTheme } from "../../context/JammerThemeContext";
import { hpmApi, hpmErrorMessage, type HpmStatus } from "../../api/hpmApi";
import type { AssetRecord } from "../../api/assets";

const POLL_MS = 500;
const MIN_POWER = 10;
const MAX_POWER = 100;

export interface HpmControlProps {
  asset: AssetRecord;
  /** Optional operator command log (same callback the APU panel uses). */
  onCommand?: (cmd: string, status?: "OK" | "PENDING" | "ERR") => void;
}

export default function HpmControl({ asset, onCommand }: HpmControlProps) {
  const { t } = useJammerTheme();
  const [status, setStatus] = useState<HpmStatus | null>(null);
  const [reachable, setReachable] = useState(true);
  const [busy, setBusy] = useState(false);
  const [power, setPower] = useState(50);
  const onCommandRef = useRef(onCommand);
  onCommandRef.current = onCommand;

  const active = (asset.status || "ACTIVE").toUpperCase() === "ACTIVE";

  useEffect(() => {
    let alive = true;
    let timer: number | undefined;
    const tick = async () => {
      try {
        const s = await hpmApi.status(asset.id);
        if (alive) {
          setStatus(s);
          setReachable(true);
        }
      } catch {
        if (alive) setReachable(false);
      }
      if (alive) timer = window.setTimeout(tick, POLL_MS);
    };
    void tick();
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [asset.id]);

  const run = useCallback(
    async (label: string, fn: () => Promise<HpmStatus>) => {
      setBusy(true);
      try {
        const s = await fn();
        setStatus(s);
        onCommandRef.current?.(`HPM ${asset.name} ${label}`, "OK");
        return true;
      } catch (err) {
        const msg = hpmErrorMessage(err);
        onCommandRef.current?.(`HPM ${asset.name} ${label} REFUSED: ${msg}`, "ERR");
        toast.error(msg, { id: `hpm-${asset.id}` });
        return false;
      } finally {
        setBusy(false);
      }
    },
    [asset.id, asset.name]
  );

  const connected = !!status?.connected;
  const intent = status?.intent ?? "SAFE";
  const device = status?.device ?? null;
  const interlock = status?.interlock;
  const firing = intent === "FIRING";
  const armed = intent === "ARMED";
  const deviceReady = device?.state === "READY" || device?.state === "RUN";
  const canFire = connected && armed && deviceReady && !!interlock?.ok && !device?.alarm && !busy;

  const intentColor = firing ? t.red : armed ? t.orange : t.green;

  const confirmAndFire = () => {
    const ok = window.confirm(
      `FIRE ${asset.name} at ${power} % power?\n\nEmission starts immediately and stops automatically if the APU leaves the target.`
    );
    if (ok) void run(`FIRE ${power}%`, () => hpmApi.fire(asset.id, power));
  };

  const monitors = device?.monitors ?? {};

  return (
    <div className="apu-panel apu-control-panel">
      <div className="apu-speed-head">
        <div className="apu-section-title">
          <Radio size={13} />
          HPM · {asset.name}
        </div>
        <div className="apu-badges">
          <span
            className="apu-badge"
            style={{ color: connected ? t.green : t.muted, borderColor: `${connected ? t.green : t.muted}55` }}
          >
            <span className="apu-dot" />
            {connected ? "LINKED" : "NOT CONNECTED"}
          </span>
          {connected && (
            <span
              className="apu-badge"
              style={{ color: intentColor, borderColor: `${intentColor}55`, background: `${intentColor}12` }}
            >
              {intent}
            </span>
          )}
        </div>
      </div>

      <div className="apu-endpoint">
        Modbus/TCP: <strong>{asset.ip_address || "--"}</strong>:<strong>{asset.port ?? "--"}</strong>
        {device && (
          <>
            {" "}
            · unit <strong>{device.state}</strong>
            {device.sw_release ? ` · SW ${device.sw_release.toFixed(2)}` : ""}
          </>
        )}
      </div>

      {!reachable && (
        <div className="apu-alert">
          <AlertTriangle size={14} />
          <div className="apu-alert-message">HPM service unavailable (cannot reach the C2 backend).</div>
        </div>
      )}

      {!active && <div className="apu-notice">{asset.name} is INACTIVE. Set it to ACTIVE in Admin &gt; Assets to connect.</div>}

      {status?.last_error && !connected && <div className="apu-notice">{status.last_error}</div>}

      {device?.alarm && (
        <div className="apu-alert">
          <AlertTriangle size={14} />
          <div className="apu-alert-message">HPM alarm {device.alarm_code} — emission is blocked until it is cleared.</div>
        </div>
      )}

      {!connected ? (
        <div className="apu-manual-row">
          <button
            className="apu-btn apu-btn-primary"
            disabled={busy || !active}
            style={{ opacity: busy || !active ? 0.48 : 1 }}
            onClick={() => void run("CONNECT", () => hpmApi.connect(asset.id))}
          >
            <Plug size={12} /> {busy ? "Connecting..." : "Connect HPM"}
          </button>
        </div>
      ) : (
        <>
          {/* Interlock */}
          <div
            className="apu-notice"
            style={{ display: "flex", gap: 8, alignItems: "flex-start", borderColor: interlock?.ok ? `${t.green}66` : undefined }}
          >
            {interlock?.ok ? <ShieldCheck size={14} color={t.green} /> : <Crosshair size={14} color={t.orange} />}
            <div style={{ flex: 1 }}>
              <strong>INTERLOCK {interlock?.ok ? "CLOSED — APU on target" : "OPEN"}</strong>
              {!interlock?.ok && (interlock?.reasons ?? []).map((r) => <div key={r}>{r}</div>)}
            </div>
          </div>

          {/* Telemetry */}
          <div className="dual-telemetry" style={{ marginTop: 8 }}>
            <div className="apu-metric">
              <div className="apu-metric-label">Unit</div>
              <div className="apu-metric-value" style={{ fontSize: 11, color: device?.state === "RUN" ? t.red : t.text }}>
                {device?.state ?? "--"}
              </div>
            </div>
            <div className="apu-metric">
              <div className="apu-metric-label">Output</div>
              <div className="apu-metric-value">{firing ? `${status?.power_pct ?? 0}%` : "0%"}</div>
            </div>
            {Object.entries(monitors).map(([k, v]) => (
              <div key={k} className="apu-metric">
                <div className="apu-metric-label">{k.replace(/_/g, " ")}</div>
                <div className="apu-metric-value" style={{ fontSize: 11 }}>{v}</div>
              </div>
            ))}
            {firing && status?.firing_s != null && (
              <div className="apu-metric">
                <div className="apu-metric-label">Burst</div>
                <div className="apu-metric-value" style={{ fontSize: 11 }}>
                  {status.firing_s.toFixed(0)} / {status.max_burst_s ?? "--"} s
                </div>
              </div>
            )}
          </div>

          {/* Power */}
          <div className="apu-range-row">
            <span className="apu-range-limit">{MIN_POWER}%</span>
            <input
              aria-label="HPM power"
              type="range"
              min={MIN_POWER}
              max={MAX_POWER}
              step={1}
              value={power}
              onChange={(e) => setPower(Number(e.target.value))}
              disabled={firing}
            />
            <span className="apu-range-limit">{power}%</span>
          </div>

          <div className="apu-manual-row">
            {intent === "SAFE" ? (
              <button
                className="apu-btn apu-btn-primary"
                disabled={busy}
                onClick={() => void run("ARM", () => hpmApi.arm(asset.id))}
                title="Start preheating. Emission stays off."
              >
                <Power size={12} /> Arm
              </button>
            ) : (
              <button
                className="apu-btn"
                disabled={busy}
                onClick={() => void run("DISARM", () => hpmApi.disarm(asset.id))}
                title="Stop emission and put the HPM to SAFE (hibernate)"
              >
                <Power size={12} /> Disarm
              </button>
            )}

            <button
              className="apu-btn apu-btn-primary"
              disabled={!canFire}
              style={{ opacity: canFire ? 1 : 0.48, cursor: canFire ? "pointer" : "not-allowed" }}
              onClick={confirmAndFire}
              title={
                canFire
                  ? "Fire at the selected power"
                  : !armed
                    ? "Arm the HPM first"
                    : !deviceReady
                      ? `HPM not ready (${device?.state ?? "unknown"})`
                      : !interlock?.ok
                        ? "Interlock open"
                        : "Not available"
              }
            >
              <Radio size={12} /> Fire
            </button>

            <div className="apu-button-spacer" />

            <button className="apu-btn apu-btn-stop" onClick={() => void run("STOP", () => hpmApi.stop(asset.id))}>
              <Octagon size={12} /> STOP
            </button>
            <button
              className="apu-btn apu-btn-danger-outline"
              disabled={busy || firing}
              onClick={() => void run("DISCONNECT", () => hpmApi.disconnect(asset.id))}
              title="Disconnect (the HPM is made safe first)"
            >
              <Plug size={12} /> Disconnect
            </button>
          </div>
        </>
      )}

      {status?.last_event && <div className="apu-endpoint">{status.last_event}</div>}
    </div>
  );
}
