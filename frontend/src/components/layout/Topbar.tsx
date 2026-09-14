import { useTheme } from "../../context/ThemeContext";
import { useLocation, useNavigate } from "react-router-dom";
import { useState, useEffect } from "react";
import { useAuth } from "../../context/AuthContext";
import { changePassword } from "../../api/auth";
import {
  Settings,
  LogOut,
  Moon,
  Sun,
  Bell,
  Wifi,
  Clock,
  ShieldCheck,
} from "lucide-react";

type TopbarProps = {
  isSidebarVisible: boolean;
  onToggleSidebar: () => void;
};

export default function Topbar({ }: TopbarProps) {
  const { theme, setting, setThemeMode } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();

  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordStatus, setPasswordStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [time, setTime] = useState("");

  const ACCENT = "#11c1ca";
  const isDark = theme.mode === "dark";

  /* LIVE CLOCK */
  useEffect(() => {
    const interval = setInterval(() => {
      const now = new Date();
      setTime(
        now.toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }),
      );
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const hasPermission = (p: string) => {
    const perms = user?.permissions ?? [];
    const [res, act] = p.split(":");
    return (
      perms.includes(p) ||
      perms.includes(`${res}:*`) ||
      perms.includes(`*:${act}`) ||
      perms.includes("*:*")
    );
  };

  const pageTitle = (() => {
    const p = location.pathname;
    if (p.includes("command-center")) return "COMMAND CENTER";
    if (p.includes("users")) return "IDENTITY & ACCESS";
    if (p.includes("assets")) return "ASSETS & SYSTEMS";
    if (p.includes("/vms")) return "VIDEO MANAGEMENT";
    if (p.includes("map")) return "TACTICAL MAP";
    if (p.includes("signal")) return "SIGNAL ANALYZER";
    if (p.includes("jammer")) return "JAMMER CONTROL";
    if (p.includes("radar")) return "RADAR CONTROL";
    return "OPERATIONS";
  })();



  /* GLASS STYLE (REUSABLE) */
  const glassItemStyle: React.CSSProperties = {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",

    minWidth: 64,
    padding: "6px 10px",
    borderRadius: 10,

    background: "rgba(17,193,202,0.08)",
    border: "1px solid rgba(17,193,202,0.25)",

    backdropFilter: "blur(10px)",
    WebkitBackdropFilter: "blur(10px)",

    boxShadow: "0 0 10px rgba(17,193,202,0.15)",

    fontSize: 11,
    color: "var(--text-secondary)",
    letterSpacing: "0.5px",
  };

  return (
    <div
      style={{
        height: 68,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "0 22px",

        background: isDark
          ? "linear-gradient(180deg, rgba(6,12,24,0.85), rgba(8,24,38,0.75))"
          : "rgba(255,255,255,0.7)",

        backdropFilter: "blur(14px)",
        WebkitBackdropFilter: "blur(14px)",

        borderBottom: "1px solid rgba(17,193,202,0.25)",
        boxShadow: "0 6px 30px rgba(0,0,0,0.45)",
        position: "relative",
        zIndex: 10,
      }}
    >
      {/* ================= LEFT ================= */}
      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>

        {/* MAIN TITLE */}
        <div
          style={{
            fontSize: 16,
            fontWeight: 700,
            letterSpacing: "1.5px",
            color: "#11c1ca",

            /*  CYBER GLOW */
            textShadow: "0 0 10px rgba(17,193,202,0.7), 0 0 20px rgba(17,193,202,0.4)",
          }}
        >
          (I)
        </div>

        {/* SUBTITLE */}
        <div
          style={{
            fontSize: 10,
            letterSpacing: "1.8px",
            color: "var(--text-muted)",
            opacity: 0.8,
          }}
        >
          COMMAND CENTER & CONTROL
        </div>

        {/* OPTIONAL UNDERLINE (VERY IMPORTANT FOR PREMIUM LOOK) */}
        <div
          style={{
            marginTop: 4,
            width: 120,
            height: 2,
            background: "linear-gradient(90deg, #11c1ca, transparent)",
            boxShadow: "0 0 8px rgba(17,193,202,0.6)",
          }}
        />
      </div>

      {/* ================= CENTER ================= */}
      {/* CENTER STATUS PANEL (ONE GLASS CONTAINER) */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 24,

          padding: "8px 18px",
          borderRadius: 14,

          /* 🔥 GLASSMORPHISM */
          background: "rgba(17,193,202,0.08)",
          backdropFilter: "blur(12px)",
          border: "1px solid rgba(17,193,202,0.25)",

          boxShadow: "0 0 18px rgba(17,193,202,0.15)",

          fontSize: 12,
          fontWeight: 500,
        }}
      >
        {/* TIME */}
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Clock size={14} color="#11c1ca" />
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              lineHeight: 1.1,
            }}
          >
            <span style={{ fontSize: 13 }}>{time}</span>
            <span style={{ fontSize: 9, opacity: 0.6 }}>SYSTEM TIME</span>
          </div>
        </div>

        {/* DIVIDER */}
        <div
          style={{ width: 1, height: 24, background: "rgba(255,255,255,0.1)" }}
        />

        {/* NETWORK */}
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Wifi size={14} color="#22c55e" />
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              lineHeight: 1.1,
            }}
          >
            <span>ONLINE</span>
            <span style={{ fontSize: 9, opacity: 0.6 }}>NETWORK STATUS</span>
          </div>
        </div>

        {/* DIVIDER */}
        <div
          style={{ width: 1, height: 24, background: "rgba(255,255,255,0.1)" }}
        />

        {/* SYSTEM STATUS */}
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <ShieldCheck size={14} color="#11c1ca" />
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              lineHeight: 1.1,
            }}
          >
            <span>SECURE</span>
            <span style={{ fontSize: 9, opacity: 0.6 }}>
              SYSTEM STATUS
            </span>
          </div>
        </div>
      </div>

      {/* ================= RIGHT ================= */}
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        {/* CRFS */}
        {/* {user?.role === "ADMIN" && hasPermission("crfs:read") && (
          <button
            onClick={() => navigate("/crfs/live")}
            style={{
              background: "rgba(17,193,202,0.12)",
              color: ACCENT,
              border: "1px solid rgba(17,193,202,0.35)",
              padding: "6px 14px",
              borderRadius: 8,
              cursor: "pointer",
              fontWeight: 500,
              boxShadow: "0 0 12px rgba(17,193,202,0.25)",
            }}
          >
            CRFS LIVE
          </button>
        )} */}

        {/* NOTIFICATIONS */}
        <div
          onClick={() => navigate(user?.role === "ADMIN" ? "/admin/alerts" : "/operator/alerts")}
          title="View Alerts & Notifications"
          style={{ ...glassItemStyle, position: "relative", cursor: "pointer" }}
        >
          <Bell size={16} color={ACCENT} />
          {/* <span>Alerts</span>
          <span style={{ fontSize: 9, opacity: 0.7 }}>NOTIFY</span> */}

          <div
            style={{
              position: "absolute",
              top: 4,
              right: 6,
              width: 6,
              height: 6,
              background: "#ff4d4f",
              borderRadius: "50%",
              boxShadow: "0 0 6px #ff4d4f",
            }}
          />
        </div>

        {/* THEME */}
        <div
          onClick={() => setThemeMode(setting === "dark" ? "light" : "dark")}
          style={{ ...glassItemStyle, cursor: "pointer" }}
        >
          {setting === "dark" ? (
            <Sun size={16} color={ACCENT} />
          ) : (
            <Moon size={16} color={ACCENT} />
          )}

          {/* <span>{setting === "dark" ? "Light" : "Dark"}</span> */}
          {/* <span style={{ fontSize: 9, opacity: 0.7 }}>THEME</span> */}
        </div>

        {/* USER */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "6px 12px",
            borderRadius: 10,
            background: "rgba(17,193,202,0.08)",
            border: "1px solid rgba(17,193,202,0.2)",
            boxShadow: "0 0 12px rgba(17,193,202,0.15)",
          }}
        >
          <div style={{ textAlign: "right" }}>
            <div style={{ fontWeight: 600, fontSize: 13 }}>
              {user?.username ?? "User"}
            </div>
            <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>
              {user?.role ?? "-"}
            </div>
          </div>

          <button
            onClick={() => setShowPasswordForm((v) => !v)}
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              color: ACCENT,
            }}
          >
            <Settings size={16} />
          </button>

          <button
            onClick={() => {
              logout();
              navigate("/login", { replace: true });
            }}
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              color: "#ff4d4f",
            }}
          >
            <LogOut size={16} />
          </button>
        </div>
      </div>

      {/* PASSWORD POPUP */}
      {showPasswordForm && (
        <div
          style={{
            position: "absolute",
            top: 78,
            right: 20,
            width: 320,

            /*  GLASSMORPHISM */
            background: "rgba(10, 22, 40, 0.75)",
            backdropFilter: "blur(14px)",
            WebkitBackdropFilter: "blur(14px)",

            border: "1px solid rgba(17,193,202,0.35)",
            borderRadius: 14,

            padding: 18,
            display: "flex",
            flexDirection: "column",
            gap: 14,

            boxShadow:
              "0 0 25px rgba(17,193,202,0.25), inset 0 0 12px rgba(17,193,202,0.08)",

            animation: "fadeSlide 0.25s ease",
          }}
        >
          {/* HEADER */}
          <div
            style={{
              fontWeight: 600,
              color: ACCENT,
              fontSize: 14,
              letterSpacing: "0.6px",
              textShadow: "0 0 8px rgba(17,193,202,0.6)",
            }}
          >
            CHANGE PASSWORD
          </div>

          {/* INPUT */}
          <input
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Current Password"
            style={{
              background: "rgba(255,255,255,0.05)",
              border: "1px solid rgba(255,255,255,0.12)",
              borderRadius: 8,
              padding: "10px 12px",
              color: "#fff",
              outline: "none",
              fontSize: 13,
              transition: "all 0.2s ease",
            }}
            onFocus={(e) => {
              e.currentTarget.style.border = "1px solid rgba(17,193,202,0.6)";
              e.currentTarget.style.boxShadow = "0 0 8px rgba(17,193,202,0.4)";
            }}
            onBlur={(e) => {
              e.currentTarget.style.border = "1px solid rgba(255,255,255,0.12)";
              e.currentTarget.style.boxShadow = "none";
            }}
          />

          {/* INPUT */}
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New Password"
            style={{
              background: "rgba(255,255,255,0.05)",
              border: "1px solid rgba(255,255,255,0.12)",
              borderRadius: 8,
              padding: "10px 12px",
              color: "#fff",
              outline: "none",
              fontSize: 13,
              transition: "all 0.2s ease",
            }}
            onFocus={(e) => {
              e.currentTarget.style.border = "1px solid rgba(17,193,202,0.6)";
              e.currentTarget.style.boxShadow = "0 0 8px rgba(17,193,202,0.4)";
            }}
            onBlur={(e) => {
              e.currentTarget.style.border = "1px solid rgba(255,255,255,0.12)";
              e.currentTarget.style.boxShadow = "none";
            }}
          />

          {/* ACTIONS */}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>

            {/* CANCEL BUTTON */}
            <button
              onClick={() => setShowPasswordForm(false)}
              style={{
                background: "rgba(255,255,255,0.06)",
                border: "1px solid rgba(255,255,255,0.15)",
                color: "#ccc",
                padding: "8px 14px",
                borderRadius: 8,
                cursor: "pointer",
                fontSize: 12,
                transition: "all 0.2s ease",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = "rgba(255,255,255,0.1)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = "rgba(255,255,255,0.06)";
              }}
            >
              Cancel
            </button>

            {/* SAVE BUTTON */}
            <button
              onClick={async () => {
                if (!currentPassword || !newPassword) {
                  setPasswordStatus("Enter all fields");
                  return;
                }
                try {
                  setBusy(true);
                  const res = await changePassword({
                    current_password: currentPassword,
                    new_password: newPassword,
                  });
                  setPasswordStatus(res.data.message || "Updated");
                } catch (err: any) {
                  setPasswordStatus(err?.response?.data?.detail || "Error");
                } finally {
                  setBusy(false);
                }
              }}
              style={{
                background: "rgba(17,193,202,0.15)",
                border: "1px solid rgba(17,193,202,0.5)",
                color: "#11c1ca",
                padding: "8px 16px",
                borderRadius: 8,
                cursor: "pointer",
                fontWeight: 600,
                fontSize: 12,
                letterSpacing: "0.4px",
                boxShadow: "0 0 12px rgba(17,193,202,0.4)",
                transition: "all 0.2s ease",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = "rgba(17,193,202,0.25)";
                e.currentTarget.style.boxShadow = "0 0 18px rgba(17,193,202,0.6)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = "rgba(17,193,202,0.15)";
                e.currentTarget.style.boxShadow = "0 0 12px rgba(17,193,202,0.4)";
              }}
            >
              {busy ? "Saving..." : "Save"}
            </button>
          </div>

          {/* STATUS */}
          {passwordStatus && (
            <div
              style={{
                fontSize: 12,
                color: "#f87171",
                marginTop: 4,
              }}
            >
              {passwordStatus}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
