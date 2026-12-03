import { useMemo, type CSSProperties } from "react";
import { Cpu, AlertTriangle, Airplay, Wifi, Radio, Satellite, Activity, Smartphone, HelpCircle, Layers } from "lucide-react";
import SummaryCard from "./SummaryCard";
import type { DecodioCarrier, SignalSummary, SignalSummaryItem } from "../types/signalAnalyzer.types";

export const CANONICAL_PROTOCOLS = [
  "AM",
  "FM",
  "TETRA",
  "DMR",
  "Cellular",
  "LoRa",
  "Aeronautical",
  "Digital",
  "Unknown",
] as const;

export type CanonicalProtocol = (typeof CANONICAL_PROTOCOLS)[number];

function matchProtocolString(str?: string | null): CanonicalProtocol | null {
  if (!str || typeof str !== "string") return null;
  const s = str.trim().toUpperCase();
  if (
    !s ||
    s === "-" ||
    s === "--" ||
    s === "---" ||
    s === "—" ||
    s === "–" ||
    s === "NULL" ||
    s === "UNDEFINED" ||
    s === "UNKNOWN" ||
    s === "UNSPECIFIED" ||
    s === "N/A" ||
    s === "NA" ||
    s === "NONE" ||
    /^[-\s—–./\\]+$/.test(s)
  ) {
    return null;
  }

  // AM
  if (
    s === "AM" ||
    s.startsWith("AM ") ||
    s.endsWith(" AM") ||
    s.includes("AM PROTOCOL") ||
    s.includes("AM MOD") ||
    s.includes("AMPLITUDE MODULATION") ||
    s.includes("DSB-AM") ||
    s.includes("DSB AM") ||
    /\bAM\b/.test(s)
  ) {
    return "AM";
  }

  // FM
  if (
    s === "FM" ||
    s.startsWith("FM ") ||
    s.endsWith(" FM") ||
    s.includes("FM PROTOCOL") ||
    s.includes("FM MOD") ||
    s.includes("FREQUENCY MODULATION") ||
    s.includes("NBFM") ||
    s.includes("WBFM") ||
    s.includes("NB-FM") ||
    s.includes("WB-FM") ||
    /\bFM\b/.test(s)
  ) {
    return "FM";
  }

  // TETRA
  if (s.includes("TETRA") || s.includes("TETRAPOL")) {
    return "TETRA";
  }

  // DMR / DPMR / MOTOTRBO
  if (s.includes("DMR") || s.includes("MOTOTRBO") || s.includes("DPMR") || s.includes("D-PMR")) {
    return "DMR";
  }

  // Cellular
  if (
    s.includes("CELLULAR") ||
    s.includes("GSM") ||
    s.includes("LTE") ||
    s.includes("5G") ||
    s.includes("4G") ||
    s.includes("3G") ||
    s.includes("CDMA") ||
    s.includes("UMTS") ||
    s.includes("WCDMA")
  ) {
    return "Cellular";
  }

  // LoRa / LoRaWAN
  if (s.includes("LORA") || s.includes("LORAWAN")) {
    return "LoRa";
  }

  // Aeronautical (Specific aeronautical indicators: AERONAUTICAL, AERO, ADS-B, ADSB, ACARS, VDL)
  if (
    s.includes("AERONAUTICAL") ||
    s.includes("AERO") ||
    s.includes("ADS-B") ||
    s.includes("ADSB") ||
    s.includes("ACARS") ||
    s.includes("VDL")
  ) {
    return "Aeronautical";
  }

  // Digital (DIGITAL, P25, APCO, NXDN, DSTAR, D-STAR, C4FM, DPSK, QPSK)
  if (
    s.includes("DIGITAL") ||
    s.includes("P25") ||
    s.includes("APCO") ||
    s.includes("NXDN") ||
    s.includes("DSTAR") ||
    s.includes("D-STAR") ||
    s.includes("C4FM") ||
    s.includes("DPSK") ||
    s.includes("QPSK")
  ) {
    return "Digital";
  }

  return null;
}

export function normalizeProtocol(
  protocolInput?: string | null | Record<string, any>,
  labelInput?: string | null,
  notesInput?: string | null,
  additionalCarrierInput?: Record<string, any> | null
): CanonicalProtocol {
  let pIn: string | null = null;
  let lIn: string | null = null;
  let nIn: string | null = null;

  if (protocolInput && typeof protocolInput === "object") {
    const c = protocolInput;
    pIn = typeof c.Protocol === "string" ? c.Protocol : (typeof c.protocol === "string" ? c.protocol : (typeof c.type === "string" ? c.type : null));
    lIn = typeof c.Label === "string" ? c.Label : (typeof c.label === "string" ? c.label : (typeof c.identification === "string" ? c.identification : null));
    nIn = typeof c.Notes === "string" ? c.Notes : (typeof c.notes === "string" ? c.notes : (typeof c.band === "string" ? c.band : null));
  } else {
    pIn = typeof protocolInput === "string" ? protocolInput : null;
    lIn = typeof labelInput === "string" ? labelInput : null;
    nIn = typeof notesInput === "string" ? notesInput : null;

    if (additionalCarrierInput && typeof additionalCarrierInput === "object") {
      const c = additionalCarrierInput;
      if (!pIn && typeof c.Protocol === "string") pIn = c.Protocol;
      if (!lIn && typeof c.Label === "string") lIn = c.Label;
      if (!nIn && typeof c.Notes === "string") nIn = c.Notes;
    }
  }

  // Step 1: Check actual Protocol field FIRST (Priority 1)
  if (pIn) {
    const pMatch = matchProtocolString(pIn);
    if (pMatch) return pMatch;
  }

  // Step 2: Fallback to Label field
  if (lIn) {
    const lMatch = matchProtocolString(lIn);
    if (lMatch) return lMatch;
  }

  // Step 3: Fallback to Notes field
  if (nIn) {
    const nMatch = matchProtocolString(nIn);
    if (nMatch) return nMatch;
  }

  // Step 4: Default fallback is Unknown (NEVER default to Digital)
  return "Unknown";
}

const PROTOCOL_CONFIGS = [
  {
    key: "Total Detections",
    label: "Total Detections",
    icon: Layers,
    accent: "#6366f1",
    gradient: "linear-gradient(135deg, rgba(99,102,241,0.18), rgba(99,102,241,0.05))",
    glowColor: "rgba(99,102,241,0.28)",
  },
  {
    key: "AM",
    label: "AM",
    icon: Activity,
    accent: "#22d3ee",
    gradient: "linear-gradient(135deg, rgba(34,211,238,0.18), rgba(34,211,238,0.05))",
    glowColor: "rgba(34,211,238,0.28)",
  },
  {
    key: "FM",
    label: "FM",
    icon: Radio,
    accent: "#3b82f6",
    gradient: "linear-gradient(135deg, rgba(59,130,246,0.18), rgba(59,130,246,0.05))",
    glowColor: "rgba(59,130,246,0.28)",
  },
  {
    key: "TETRA",
    label: "TETRA",
    icon: Satellite,
    accent: "#22c55e",
    gradient: "linear-gradient(135deg, rgba(34,197,94,0.18), rgba(34,197,94,0.05))",
    glowColor: "rgba(34,197,94,0.28)",
  },
  {
    key: "DMR",
    label: "DMR",
    icon: Cpu,
    accent: "#a855f7",
    gradient: "linear-gradient(135deg, rgba(168,85,247,0.18), rgba(168,85,247,0.05))",
    glowColor: "rgba(168,85,247,0.28)",
  },
  {
    key: "Cellular",
    label: "Cellular",
    icon: Smartphone,
    accent: "#ec4899",
    gradient: "linear-gradient(135deg, rgba(236,72,153,0.18), rgba(236,72,153,0.05))",
    glowColor: "rgba(236,72,153,0.28)",
  },
  {
    key: "LoRa",
    label: "LoRa",
    icon: Wifi,
    accent: "#38bdf8",
    gradient: "linear-gradient(135deg, rgba(56,189,248,0.18), rgba(56,189,248,0.05))",
    glowColor: "rgba(56,189,248,0.28)",
  },
  {
    key: "Aeronautical",
    label: "Aeronautical",
    icon: Airplay,
    accent: "#f97316",
    gradient: "linear-gradient(135deg, rgba(249,115,22,0.18), rgba(249,115,22,0.05))",
    glowColor: "rgba(249,115,22,0.28)",
  },
  {
    key: "Digital",
    label: "Digital",
    icon: AlertTriangle,
    accent: "#facc15",
    gradient: "linear-gradient(135deg, rgba(250,204,21,0.18), rgba(250,204,21,0.05))",
    glowColor: "rgba(250,204,21,0.28)",
  },
  {
    key: "Unknown",
    label: "Unknown",
    icon: HelpCircle,
    accent: "#94a3b8",
    gradient: "linear-gradient(135deg, rgba(148,163,184,0.18), rgba(148,163,184,0.05))",
    glowColor: "rgba(148,163,184,0.28)",
  },
];

export default function SignalSummaryCards({
  summary,
  carriers,
  signals,
}: {
  summary?: SignalSummary;
  carriers?: DecodioCarrier[];
  signals?: any[];
}) {
  const cards = useMemo(() => {
    const list = carriers !== undefined
      ? carriers
      : (signals && signals.length > 0)
        ? signals
        : [];

    const counts: Record<string, number> = {
      "Total Detections": list.length,
      AM: 0,
      FM: 0,
      TETRA: 0,
      DMR: 0,
      Cellular: 0,
      LoRa: 0,
      Aeronautical: 0,
      Digital: 0,
      Unknown: 0,
    };

    for (const c of list) {
      const protocolInput = c.Protocol ?? c.protocol ?? c.type ?? c.modulation;
      const labelInput = c.Label ?? c.label ?? c.identification;
      const notesInput = c.Notes ?? c.notes ?? c.band;
      const p = normalizeProtocol(protocolInput, labelInput, notesInput);
      if (counts[p] !== undefined) {
        counts[p]++;
      } else {
        counts["Unknown"]++;
      }
    }

    return PROTOCOL_CONFIGS.map((config) => {
      const value = counts[config.key] ?? 0;

      return {
        ...config,
        value,
        trend: undefined,
        trendPositive: undefined,
      } as SignalSummaryItem;
    });
  }, [summary, carriers, signals]);

  return (
    <div className="osa-summary-wrap">
      <style>{`
        .osa-summary-wrap{container-type:inline-size;min-width:0;overflow-x:auto;overflow-y:hidden;padding:.25rem;scrollbar-width:thin}
        /* One row: tracks share the width equally and never shrink below the smallest card that still fits its content; beyond that the row scrolls inside the panel. */
        .osa-summary-grid{--osa-min:4rem;--osa-gap:clamp(.125rem,.6cqw,.5rem);display:grid;grid-auto-flow:column;grid-auto-columns:minmax(var(--osa-min),1fr);gap:var(--osa-gap);width:max(100%,calc(var(--osa-count) * var(--osa-min) + (var(--osa-count) - 1) * var(--osa-gap)))}
        @container (max-width:8rem){.osa-summary-top-row{flex-direction:column;align-items:flex-start}.osa-summary-label{text-align:left!important}}
      `}</style>
      <div className="osa-summary-grid" style={{ "--osa-count": cards.length } as CSSProperties}>
        {cards.map((card) => (
          <SummaryCard key={card.label} {...card} />
        ))}
      </div>
    </div>
  );
}


