/**
 * VMSWorkspaceLayout — Single-Page Video Management System Workspace
 * =================================================================
 * Single container and shell for all VMS modes:
 * - LIVE VIEW
 * - PLAYBACK
 * - BOOKMARKS
 *
 * All modes live on route `/vms`.
 * Clicking tabs switches the activeMode in useVmsStore without changing the URL.
 * Shared camera state (selectedCameraId, playbackCameraId) is preserved.
 */

import React, { useEffect } from "react";
import { Video, Radio, Film, Bookmark } from "lucide-react";
import { useTheme } from "../../../context/ThemeContext";
import { useVmsStore } from "../store/vmsStore";
import { vmsCameras } from "../api";
import PageContainer from "../../../components/layout/PageContainer";
import VMSDashboardPage from "../pages/VMSDashboardPage";
import PlaybackPage from "../pages/PlaybackPage";
import BookmarksPage from "../pages/BookmarksPage";

import { useLicense } from "../../../context/LicenseContext";

const CYAN = "#00E5FF";

export default function VMSWorkspaceLayout() {
  const { theme } = useTheme();
  const { canPage } = useLicense();
  const tabAllowed = (tab: "live" | "playback" | "bookmarks") => canPage(
    tab === "live" ? "/vms/dashboard" : `/vms/${tab}`
  );

  const cameras = useVmsStore((s) => s.cameras);
  const setCameras = useVmsStore((s) => s.setCameras);
  const activeTab = useVmsStore((s) => s.activeMode);
  const setActiveTab = useVmsStore((s) => s.setActiveMode);
  const setSelectedCameraId = useVmsStore((s) => s.setSelectedCameraId);

  // Preload cameras into global VMS store if empty so all tabs share them immediately
  useEffect(() => {
    let active = true;
    if (cameras.length === 0) {
      vmsCameras()
        .then((res) => {
          if (active && Array.isArray(res.data)) {
            setCameras(res.data);
          }
        })
        .catch((err) => {
          console.warn("[VMSWorkspaceLayout] Failed to preload cameras:", err);
        });
    }
    return () => {
      active = false;
    };
  }, [cameras.length, setCameras]);

  // Support initial query params for mode or camera (e.g. ?mode=playback&camera=xyz)
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const mode = params.get("mode");
      if (mode === "playback" || mode === "bookmarks" || mode === "live") {
        setActiveTab(mode);
      }
      const cam = params.get("camera");
      if (cam) {
        setSelectedCameraId(cam);
      }
      // Keep URL clean at /vms without reloading or navigating
      if (window.location.search) {
        window.history.replaceState({}, "", "/vms");
      }
    } catch {
      // Ignore
    }
  }, [setActiveTab, setSelectedCameraId]);

  const handleTabClick = (tab: "live" | "playback" | "bookmarks") => {
    if (tabAllowed(tab)) setActiveTab(tab);
  };

  return (
    <PageContainer title="VMS">
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          height: "calc(100vh - 48px)",
          background: theme.colors.background || "#050B14",
          color: theme.colors.textPrimary || "#e2e8f0",
          overflow: "hidden",
        }}
      >
        {/* ── UNIFIED VMS TOP NAVIGATION BAR ─────────────────────────────────── */}
        <div
          id="vms-workspace-top-bar"
          style={{
            display: "flex",
            alignItems: "center",
            padding: "0 16px",
            borderBottom: `1px solid ${theme.colors.border}`,
            background: theme.colors.surface || "#0a1520",
            flexShrink: 0,
            gap: 2,
            height: 42,
            zIndex: 30,
          }}
        >
          {/* VMS Brand Mark */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 7,
              paddingRight: 16,
              borderRight: `1px solid ${theme.colors.border}`,
              marginRight: 6,
            }}
          >
            <Video size={16} color={CYAN} />
            <span
              style={{
                fontSize: 11,
                fontWeight: 900,
                letterSpacing: "0.15em",
                color: CYAN,
                textTransform: "uppercase",
              }}
            >
              VMS
            </span>
          </div>

          {/* Mode 1: LIVE VIEW */}
          <button
            id="vms-nav-live"
            disabled={!tabAllowed("live")}
            title={tabAllowed("live") ? undefined : "Not included in this license"}
            onClick={() => handleTabClick("live")}
            style={{
              padding: "0 18px",
              height: 42,
              fontSize: 12,
              fontWeight: activeTab === "live" ? 700 : 600,
              cursor: activeTab === "live" ? "default" : "pointer",
              background: "transparent",
              border: "none",
              borderBottom:
                activeTab === "live" ? `2px solid ${CYAN}` : "2px solid transparent",
              color: activeTab === "live" ? CYAN : theme.colors.textMuted,
              transition: "all 0.2s",
              display: "flex",
              alignItems: "center",
              gap: 6,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              fontFamily: "inherit",
            }}
          >
            <Radio size={13} />
            Live View
          </button>

          {/* Mode 2: PLAYBACK */}
          <button
            id="vms-nav-playback"
            disabled={!tabAllowed("playback")}
            title={tabAllowed("playback") ? undefined : "Not included in this license"}
            onClick={() => handleTabClick("playback")}
            style={{
              padding: "0 18px",
              height: 42,
              fontSize: 12,
              fontWeight: activeTab === "playback" ? 700 : 600,
              cursor: activeTab === "playback" ? "default" : "pointer",
              background: "transparent",
              border: "none",
              borderBottom:
                activeTab === "playback" ? `2px solid ${CYAN}` : "2px solid transparent",
              color: activeTab === "playback" ? CYAN : theme.colors.textMuted,
              transition: "all 0.2s",
              display: "flex",
              alignItems: "center",
              gap: 6,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              fontFamily: "inherit",
            }}
          >
            <Film size={13} />
            Playback
          </button>

          {/* Mode 3: BOOKMARKS */}
          <button
            id="vms-nav-bookmarks"
            disabled={!tabAllowed("bookmarks")}
            title={tabAllowed("bookmarks") ? undefined : "Not included in this license"}
            onClick={() => handleTabClick("bookmarks")}
            style={{
              padding: "0 18px",
              height: 42,
              fontSize: 12,
              fontWeight: activeTab === "bookmarks" ? 700 : 600,
              cursor: activeTab === "bookmarks" ? "default" : "pointer",
              background: "transparent",
              border: "none",
              borderBottom:
                activeTab === "bookmarks" ? `2px solid ${CYAN}` : "2px solid transparent",
              color: activeTab === "bookmarks" ? CYAN : theme.colors.textMuted,
              transition: "all 0.2s",
              display: "flex",
              alignItems: "center",
              gap: 6,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              fontFamily: "inherit",
            }}
          >
            <Bookmark size={13} />
            Bookmarks
          </button>

          <div style={{ flex: 1 }} />

          {/* VMS System Health / Status Indicator */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontSize: 11,
              color: theme.colors.textMuted,
            }}
          >
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                padding: "3px 8px",
                borderRadius: 4,
                background: "rgba(0, 255, 156, 0.1)",
                border: "1px solid rgba(0, 255, 156, 0.25)",
                color: "#00FF9C",
                fontSize: 10,
                fontWeight: 700,
                letterSpacing: "0.05em",
              }}
            >
              <span
                style={{
                  width: 5,
                  height: 5,
                  borderRadius: "50%",
                  background: "#00FF9C",
                  boxShadow: "0 0 6px #00FF9C",
                }}
              />
              VMS ONLINE
            </span>
            <span style={{ opacity: 0.5 }}>|</span>
            <span style={{ fontSize: 11, color: theme.colors.textMuted }}>
              {cameras.length > 0 ? `${cameras.length} Cameras Active` : "Syncing…"}
            </span>
          </div>
        </div>

        {/* ── ACTIVE VMS CONTENT (Rendered directly in single workspace) ─────── */}
        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            position: "relative",
          }}
        >
          {!tabAllowed(activeTab) && <p role="alert">This VMS mode is not included in your license. Select an available mode above.</p>}
          {activeTab === "live" && tabAllowed("live") && <VMSDashboardPage />}
          {activeTab === "playback" && tabAllowed("playback") && <PlaybackPage />}
          {activeTab === "bookmarks" && tabAllowed("bookmarks") && <BookmarksPage />}
        </div>
      </div>
    </PageContainer>
  );
}

