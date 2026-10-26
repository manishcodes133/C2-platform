import { useMemo, type CSSProperties } from "react";
import { useNavigate } from "react-router-dom";
import { Bell } from "lucide-react";
import { useAuth } from "../../../context/AuthContext";
import { useMapPopupStore } from "../store/mapPopupStore";
import { SEVERITY_COLOR, SEVERITY_RANK, normalizeSeverity } from "../utils";
import type { PopupSeverity } from "../../../types/mapPopup";

const ACCENT = "#11c1ca";

interface Props {
  /** The header's shared glass-button style, so this sits flush with the theme toggle. */
  baseStyle: CSSProperties;
}

/**
 * Header active-alerts control (replaces the old header bell).
 *
 * With active pop-up alerts it shows the live count in the top alert's severity
 * colour and toggles the alert panel. With none, it keeps the bell's original
 * job: a shortcut to the full alerts page.
 */
export default function AlertsHeaderButton({ baseStyle }: Props) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const alerts = useMapPopupStore((s) => s.alerts);
  const serverTotal = useMapPopupStore((s) => s.total);
  const panelOpen = useMapPopupStore((s) => s.panelOpen);

  const { count, top } = useMemo(() => {
    const list = Object.values(alerts);
    let best: PopupSeverity | null = null;
    for (const a of list) {
      const s = normalizeSeverity(a.severity);
      if (best === null || SEVERITY_RANK[s] > SEVERITY_RANK[best]) best = s;
    }
    // The panel list is capped server-side; the badge shows every qualifying alert.
    return { count: Math.max(serverTotal, list.length), top: best };
  }, [alerts, serverTotal]);

  const color = top ? SEVERITY_COLOR[top] : ACCENT;
  const alertsPage = user?.role === "ADMIN" ? "/admin/alerts" : "/operator/alerts";

  const onClick = () => {
    if (count === 0) {
      navigate(alertsPage);
      return;
    }
    const store = useMapPopupStore.getState();
    store.setPanelOpen(!store.panelOpen);
  };

  return (
    <button
      type="button"
      data-testid="header-alerts-button"
      data-count={count}
      aria-label={count > 0 ? `${count} active alerts` : "View alerts"}
      aria-pressed={count > 0 ? panelOpen : undefined}
      title={
        count > 0
          ? `${count} active alert${count === 1 ? "" : "s"} (HIGH and above) — click to ${panelOpen ? "hide" : "show"} the panel`
          : "View Alerts & Notifications"
      }
      onClick={onClick}
      style={{
        ...baseStyle,
        position: "relative",
        cursor: "pointer",
        font: "inherit",
        border: count > 0 ? `1px solid ${color}` : baseStyle.border,
        boxShadow: count > 0 ? `0 0 12px ${color}66` : baseStyle.boxShadow,
      }}
    >
      <Bell size={16} color={color} />
      {count > 0 && (
        <span
          data-testid="header-alerts-count"
          style={{
            position: "absolute",
            top: -7,
            right: -7,
            minWidth: 18,
            height: 18,
            padding: "0 5px",
            borderRadius: 9,
            background: color,
            color: "#fff",
            fontSize: 11,
            fontWeight: 700,
            lineHeight: "18px",
            textAlign: "center",
            boxShadow: `0 0 8px ${color}`,
          }}
        >
          {count}
        </span>
      )}
    </button>
  );
}
