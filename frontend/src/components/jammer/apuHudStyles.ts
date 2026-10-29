/**
 * apuHudStyles.ts
 * Shared tactical HUD stylesheet and theme variables for the single-axis
 * and dual-axis antenna positioner controls.
 */
import type React from "react";
import type { JammerTheme } from "../../context/JammerThemeContext";

export function buildApuHudVars(t: JammerTheme, isDark: boolean): React.CSSProperties {
  return {
    "--apu-bg": t.bg,
    "--apu-panel": t.panelSecondary,
    "--apu-elevated": t.panelElevated,
    "--apu-surface": t.surface,
    "--apu-text": t.text,
    "--apu-muted": t.muted,
    "--apu-border": t.darkBorder,
    "--apu-accent": t.accent,
    "--apu-green": t.green,
    "--apu-orange": t.orange,
    "--apu-red": t.red,
    "--apu-glass": isDark
      ? "rgba(8, 19, 36, 0.32)"
      : "rgba(255, 255, 255, 0.56)",
    "--apu-shadow": isDark
      ? "0 10px 28px rgba(0,0,0,0.24)"
      : "0 8px 22px rgba(23,43,77,0.10)",
  } as React.CSSProperties;
}

export const APU_HUD_CSS = `
        /* Glossy tactical panel */
        .apu-hud {
          --apu-accent-soft: color-mix(in srgb, var(--apu-accent) 12%, transparent);
          width: 100%;
          min-width: 0;
          box-sizing: border-box;
          color: var(--apu-text);
          font-family: Inter, "Segoe UI", system-ui, sans-serif;
          font-size: 12px;
          line-height: 1.4;
          isolation: isolate;
        }

        .apu-hud *,
        .apu-hud *::before,
        .apu-hud *::after {
          box-sizing: border-box;
        }

        .apu-hud button,
        .apu-hud input {
          font: inherit;
        }

        .apu-hud button {
          -webkit-tap-highlight-color: transparent;
        }

        .apu-hud button:focus-visible,
        .apu-hud input:focus-visible {
          outline: 2px solid var(--apu-accent);
          outline-offset: 2px;
        }

        .apu-hud .apu-panel {
          position: relative;
          min-width: 0;
          overflow: hidden;
          border: 1px solid var(--apu-border);
          border-radius: 13px;
          background:
            radial-gradient(ellipse at 8% 0%, var(--apu-accent-soft), transparent 42%),
            linear-gradient(145deg, var(--apu-panel), var(--apu-bg));
          box-shadow:
            var(--apu-shadow),
            inset 0 1px 0 rgba(255,255,255,.045);
        }

        .apu-hud .apu-glass {
          background: linear-gradient(
            135deg,
            var(--apu-glass),
            var(--apu-panel)
          );
          backdrop-filter: blur(14px) saturate(135%);
          -webkit-backdrop-filter: blur(14px) saturate(135%);
        }

        .apu-hud .apu-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 12px;
          min-width: 0;
          padding: 12px 14px;
          border: 1px solid var(--apu-border);
          border-radius: 13px;
          background:
            linear-gradient(120deg, var(--apu-glass), var(--apu-panel));
          box-shadow:
            var(--apu-shadow),
            inset 0 1px 0 rgba(255,255,255,.05);
          position: relative;
          overflow: hidden;
        }

        .apu-hud .apu-header::before {
          content: "";
          position: absolute;
          top: 0;
          left: 14px;
          right: 14px;
          height: 2px;
          background: linear-gradient(
            90deg,
            transparent,
            var(--apu-accent),
            var(--apu-green),
            transparent
          );
          opacity: .8;
        }

        .apu-hud .apu-brand {
          display: flex;
          align-items: center;
          gap: 10px;
          min-width: 0;
        }

        .apu-hud .apu-brand-icon {
          width: 38px;
          height: 38px;
          flex: 0 0 38px;
          display: grid;
          place-items: center;
          border: 1px solid color-mix(in srgb, var(--apu-accent) 38%, transparent);
          border-radius: 10px;
          color: var(--apu-accent);
          background: linear-gradient(
            145deg,
            color-mix(in srgb, var(--apu-accent) 17%, transparent),
            color-mix(in srgb, var(--apu-accent) 5%, transparent)
          );
          box-shadow:
            inset 0 1px 0 rgba(255,255,255,.08),
            0 5px 14px rgba(0,0,0,.12);
        }

        .apu-hud .apu-title {
          color: var(--apu-text);
          font-size: 13px;
          line-height: 1.35;
          font-weight: 850;
          letter-spacing: .55px;
          overflow-wrap: anywhere;
        }

        .apu-hud .apu-subtitle {
          margin-top: 3px;
          color: var(--apu-muted);
          font-size: 9px;
          font-weight: 650;
          letter-spacing: 1px;
        }

        .apu-hud .apu-badges {
          display: flex;
          align-items: center;
          justify-content: flex-end;
          flex-wrap: wrap;
          gap: 6px;
          min-width: 0;
        }

        .apu-hud .apu-badge {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          min-height: 25px;
          max-width: 100%;
          padding: 4px 8px;
          border: 1px solid var(--apu-border);
          border-radius: 7px;
          font-size: 9px;
          font-weight: 800;
          letter-spacing: .45px;
          white-space: nowrap;
        }

        .apu-hud .apu-dot {
          width: 6px;
          height: 6px;
          flex: 0 0 6px;
          border-radius: 50%;
          background: currentColor;
          box-shadow: 0 0 7px currentColor;
        }

        .apu-hud .apu-endpoint {
          min-width: 0;
          color: var(--apu-muted);
          font-size: 10px;
          overflow-wrap: anywhere;
        }

        .apu-hud .apu-endpoint strong {
          color: var(--apu-text);
          font-weight: 750;
        }

        .apu-hud .apu-section-title {
          display: flex;
          align-items: center;
          gap: 7px;
          min-width: 0;
          color: var(--apu-muted);
          font-size: 9px;
          font-weight: 850;
          letter-spacing: .9px;
          text-transform: uppercase;
        }

        .apu-hud .apu-section-title svg {
          flex-shrink: 0;
          color: var(--apu-accent);
        }

        /* Telemetry */
        .apu-hud .apu-telemetry {
          display: grid;
          grid-template-columns: repeat(5, minmax(0, 1fr));
          gap: 7px;
          min-width: 0;
        }

        .apu-hud .apu-metric {
          min-width: 0;
          padding: 10px 6px;
          text-align: center;
          color: var(--apu-text);
          border: 1px solid var(--apu-border);
          border-radius: 10px;
          background: linear-gradient(
            145deg,
            var(--apu-glass),
            var(--apu-panel)
          );
          box-shadow: inset 0 1px 0 rgba(255,255,255,.035);
        }

        .apu-hud .apu-metric-label {
          color: var(--apu-muted);
          font-size: 8px;
          font-weight: 850;
          letter-spacing: .7px;
          text-transform: uppercase;
        }

        .apu-hud .apu-metric-value {
          margin-top: 5px;
          color: var(--apu-text);
          font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
          font-size: 12px;
          line-height: 1.3;
          font-weight: 850;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .apu-hud .apu-metric-hint {
          margin-top: 3px;
          color: var(--apu-muted);
          font-size: 8px;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        /* Speed panel */
        .apu-hud .apu-speed-panel,
        .apu-hud .apu-control-panel {
          min-width: 0;
          padding: 12px;
        }

        .apu-hud .apu-speed-head {
          display: flex;
          justify-content: space-between;
          align-items: center;
          flex-wrap: wrap;
          gap: 8px;
          margin-bottom: 8px;
        }

        .apu-hud .apu-speed-value {
          color: var(--apu-accent);
          font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
          font-size: 11px;
          font-weight: 850;
          white-space: nowrap;
        }

        .apu-hud .apu-speed-value small {
          color: var(--apu-muted);
          font-size: 9px;
          font-weight: 500;
        }

        .apu-hud .apu-range-row {
          display: flex;
          align-items: center;
          gap: 9px;
          min-width: 0;
        }

        .apu-hud .apu-range-limit {
          flex-shrink: 0;
          color: var(--apu-muted);
          font-size: 9px;
          font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
          white-space: nowrap;
        }

        .apu-hud input[type="range"] {
          display: block;
          width: 100%;
          min-width: 0;
          height: 5px;
          margin: 8px 0;
          accent-color: var(--apu-accent);
          cursor: pointer;
        }

        .apu-hud input[type="range"]:disabled {
          cursor: not-allowed;
        }

        /* Manual controls */
        .apu-hud .apu-manual-row {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 7px;
          min-width: 0;
          margin-top: 10px;
        }

        .apu-hud .apu-angle-input {
          display: flex;
          align-items: center;
          gap: 7px;
          flex: 1 1 125px;
          min-width: 95px;
          padding: 6px 8px;
          border: 1px solid var(--apu-border);
          border-radius: 8px;
          background: var(--apu-bg);
        }

        .apu-hud .apu-angle-input label {
          color: var(--apu-muted);
          font-size: 9px;
          font-weight: 850;
          letter-spacing: .5px;
        }

        .apu-hud .apu-angle-input input {
          width: 100%;
          min-width: 0;
          padding: 1px;
          border: 0;
          outline: none;
          background: transparent;
          color: var(--apu-text);
          font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
          font-size: 12px;
          font-weight: 800;
        }

        .apu-hud .apu-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          min-height: 32px;
          padding: 7px 10px;
          border: 1px solid var(--apu-border);
          border-radius: 8px;
          background: linear-gradient(
            145deg,
            var(--apu-elevated),
            var(--apu-panel)
          );
          color: var(--apu-text);
          font-size: 10px;
          line-height: 1.1;
          font-weight: 800;
          white-space: nowrap;
          cursor: pointer;
          box-shadow: inset 0 1px 0 rgba(255,255,255,.045);
          transition:
            border-color .16s ease,
            background .16s ease,
            box-shadow .16s ease,
            transform .16s ease;
        }

        .apu-hud .apu-btn:not(:disabled):hover {
          border-color: var(--apu-accent);
          box-shadow:
            0 0 0 1px color-mix(in srgb, var(--apu-accent) 12%, transparent),
            0 4px 12px rgba(0,0,0,.12),
            inset 0 1px 0 rgba(255,255,255,.06);
        }

        .apu-hud .apu-btn:not(:disabled):active {
          transform: translateY(1px);
        }

        .apu-hud .apu-btn:disabled {
          cursor: not-allowed;
        }

        .apu-hud .apu-btn-primary {
          border-color: var(--apu-accent);
          background: linear-gradient(
            135deg,
            var(--apu-accent),
            color-mix(in srgb, var(--apu-accent) 78%, white)
          );
          color: #071522;
          box-shadow: 0 3px 10px color-mix(
            in srgb, var(--apu-accent) 17%, transparent
          );
        }

        .apu-hud .apu-btn-stop {
          border-color: var(--apu-red);
          background: linear-gradient(
            135deg,
            var(--apu-red),
            color-mix(in srgb, var(--apu-red) 78%, white)
          );
          color: #231016;
        }

        .apu-hud .apu-btn-danger-outline {
          color: var(--apu-red);
          border-color: color-mix(
            in srgb, var(--apu-red) 45%, var(--apu-border)
          );
        }

        .apu-hud .apu-btn-active {
          color: var(--apu-accent);
          border-color: var(--apu-accent);
          background: color-mix(
            in srgb, var(--apu-accent) 12%, var(--apu-panel)
          );
          box-shadow: inset 0 0 12px color-mix(
            in srgb, var(--apu-accent) 6%, transparent
          );
        }

        .apu-hud .apu-button-spacer {
          flex: 1 1 auto;
        }

        /* Positioning cards */
        .apu-hud .apu-position-grid {
          display: grid;
          grid-template-columns: 1.2fr 1fr 1fr;
          gap: 8px;
          min-width: 0;
        }

        .apu-hud .apu-position-cell {
          min-width: 0;
          padding: 10px;
          border: 1px solid var(--apu-border);
          border-radius: 10px;
          background: linear-gradient(
            145deg,
            var(--apu-glass),
            var(--apu-panel)
          );
        }

        .apu-hud .apu-position-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 5px;
          margin-bottom: 6px;
        }

        .apu-hud .apu-position-label {
          color: var(--apu-muted);
          font-size: 9px;
          font-weight: 850;
          letter-spacing: .5px;
        }

        .apu-hud .apu-position-value {
          color: var(--apu-accent);
          font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
          font-size: 10px;
          font-weight: 850;
          white-space: nowrap;
        }

        .apu-hud .apu-position-range {
          width: 100%;
          display: block;
          margin: 8px 0 5px;
        }

        .apu-hud .apu-range-foot {
          display: flex;
          justify-content: space-between;
          gap: 6px;
          color: var(--apu-muted);
          font-size: 8px;
        }

        .apu-hud .apu-polarization {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 5px;
        }

        .apu-hud .apu-polarization .apu-btn {
          min-width: 0;
          padding: 7px 3px;
          font-size: 9px;
        }

        /* Alerts */
        .apu-hud .apu-alert {
          display: flex;
          align-items: flex-start;
          gap: 8px;
          padding: 10px 11px;
          border: 1px solid color-mix(
            in srgb, var(--apu-red) 45%, transparent
          );
          border-radius: 10px;
          background: color-mix(
            in srgb, var(--apu-red) 8%, var(--apu-panel)
          );
          color: var(--apu-red);
          font-size: 10px;
          font-weight: 700;
          overflow-wrap: anywhere;
        }

        .apu-hud .apu-alert > svg {
          flex-shrink: 0;
          margin-top: 1px;
        }

        .apu-hud .apu-alert-message {
          flex: 1;
          min-width: 0;
        }

        .apu-hud .apu-alert-action {
          flex-shrink: 0;
        }

        .apu-hud .apu-notice {
          padding: 9px 11px;
          border: 1px solid color-mix(
            in srgb, var(--apu-orange) 40%, transparent
          );
          border-radius: 9px;
          background: color-mix(
            in srgb, var(--apu-orange) 8%, var(--apu-panel)
          );
          color: var(--apu-orange);
          font-size: 10px;
          font-weight: 650;
          overflow-wrap: anywhere;
        }

        /* Dial */
        .apu-hud .apu-dial-wrap {
          display: flex;
          justify-content: center;
          align-items: center;
          min-width: 0;
          padding: 5px;
        }

        .apu-hud .apu-dial {
          display: block;
          max-width: 100%;
          height: auto;
          touch-action: none;
          cursor: crosshair;
          filter: drop-shadow(0 6px 12px rgba(0,0,0,.15));
        }

        .apu-hud .apu-dial-layout {
          display: grid;
          grid-template-columns: minmax(0, 1.1fr) minmax(0, .9fr);
          align-items: center;
          gap: 12px;
          padding: 12px;
        }

        .apu-hud .apu-dial-side {
          display: grid;
          gap: 8px;
          min-width: 0;
        }

        .apu-hud .apu-empty {
          padding: 12px 8px;
          color: var(--apu-muted);
          font-size: 10px;
          text-align: center;
        }

        /* Compact mode */
        .apu-hud.apu-compact {
          font-size: 10px;
        }

        .apu-hud.apu-compact .apu-header {
          padding: 8px 10px;
          border-radius: 10px;
        }

        .apu-hud.apu-compact .apu-brand-icon {
          width: 29px;
          height: 29px;
          flex-basis: 29px;
        }

        .apu-hud.apu-compact .apu-title {
          font-size: 10px;
        }

        .apu-hud.apu-compact .apu-subtitle,
        .apu-hud.apu-compact .apu-endpoint {
          font-size: 8px;
        }

        .apu-hud.apu-compact .apu-badge {
          min-height: 22px;
          padding: 3px 6px;
          font-size: 8px;
        }

        .apu-hud.apu-compact .apu-telemetry {
          gap: 4px;
        }

        .apu-hud.apu-compact .apu-metric {
          padding: 7px 3px;
          border-radius: 8px;
        }

        .apu-hud.apu-compact .apu-metric-label {
          font-size: 7px;
          letter-spacing: .35px;
        }

        .apu-hud.apu-compact .apu-metric-value {
          margin-top: 4px;
          font-size: 10px;
        }

        .apu-hud.apu-compact .apu-metric-hint {
          font-size: 7px;
        }

        .apu-hud.apu-compact .apu-section-title {
          font-size: 8px;
        }

        .apu-hud.apu-compact .apu-speed-panel,
        .apu-hud.apu-compact .apu-control-panel {
          padding: 9px;
        }

        .apu-hud.apu-compact .apu-speed-value {
          font-size: 10px;
        }

        .apu-hud.apu-compact .apu-speed-value small,
        .apu-hud.apu-compact .apu-range-limit {
          font-size: 8px;
        }

        .apu-hud.apu-compact .apu-btn {
          min-height: 28px;
          padding: 6px 7px;
          font-size: 9px;
        }

        .apu-hud.apu-compact .apu-angle-input {
          padding: 5px 6px;
        }

        .apu-hud.apu-compact .apu-angle-input input {
          font-size: 11px;
        }

        .apu-hud.apu-compact .apu-position-grid {
          gap: 5px;
        }

        .apu-hud.apu-compact .apu-position-cell {
          padding: 7px;
        }

        .apu-hud.apu-compact .apu-position-label {
          font-size: 8px;
        }

        .apu-hud.apu-compact .apu-position-value {
          font-size: 9px;
        }

        .apu-hud.apu-compact .apu-polarization .apu-btn {
          padding: 5px 2px;
          font-size: 8px;
        }

        .apu-hud.apu-compact .apu-alert,
        .apu-hud.apu-compact .apu-notice {
          padding: 7px 8px;
          font-size: 9px;
        }

        @media (min-width: 600px) {
          .apu-hud.apu-compact .apu-control-layout {
            display: grid;
            grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
            gap: 8px;
            align-items: stretch;
          }

          .apu-hud.apu-compact .apu-control-layout > * {
            min-width: 0;
          }

          .apu-hud.apu-compact .apu-control-layout .apu-manual-row {
            margin-top: 7px;
          }

          .apu-hud.apu-compact .apu-control-layout .apu-button-spacer {
            display: none;
          }
        }

        @media (max-width: 599px) {
          .apu-hud .apu-header {
            align-items: flex-start;
          }

          .apu-hud .apu-badges {
            justify-content: flex-start;
          }

          .apu-hud .apu-dial-layout {
            grid-template-columns: minmax(0, 1fr);
          }

          .apu-hud .apu-dial-side {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }

          .apu-hud .apu-dial-side > .apu-section-title,
          .apu-hud .apu-dial-side > .apu-endpoint {
            grid-column: 1 / -1;
          }
        }

        @media (max-width: 430px) {
          .apu-hud .apu-telemetry {
            gap: 3px;
          }

          .apu-hud .apu-metric {
            padding: 7px 2px;
          }

          .apu-hud .apu-metric-label {
            font-size: 7px;
            letter-spacing: 0;
          }

          .apu-hud .apu-metric-value {
            font-size: 9px;
          }

          .apu-hud .apu-metric-hint {
            font-size: 7px;
          }

          .apu-hud .apu-position-grid {
            grid-template-columns: minmax(0, 1fr);
          }

          .apu-hud .apu-position-cell {
            padding: 8px;
          }

          .apu-hud .apu-dial-side {
            grid-template-columns: minmax(0, 1fr);
          }

          .apu-hud .apu-dial-side > * {
            grid-column: auto;
          }

          .apu-hud .apu-badges {
            gap: 4px;
          }

          .apu-hud .apu-badge {
            padding: 3px 5px;
            font-size: 8px;
          }
        }

        @media (prefers-reduced-motion: reduce) {
          .apu-hud .apu-btn {
            transition: none;
          }
        }
`;
