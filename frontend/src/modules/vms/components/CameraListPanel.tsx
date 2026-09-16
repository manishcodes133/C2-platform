/**
 * CameraListPanel
 * ===============
 * Left sidebar showing searchable/filterable list of cameras.
 * Clicking a camera can add it to the grid or open playback.
 */

import { useMemo } from "react";
import { Search, ChevronDown, Star, Circle } from "lucide-react";
import { useTheme } from "../../../context/ThemeContext";
import type { VMSCamera } from "../api";
import { useVmsStore } from "../store/vmsStore";

interface CameraGroup {
  id: string;
  name: string;
}

export default function CameraListPanel({
  cameras,
  groups,
  onSelectCamera,
}: {
  cameras: VMSCamera[];
  groups: CameraGroup[];
  onSelectCamera: (cam: VMSCamera) => void;
}) {
  const { theme } = useTheme();
  const search = useVmsStore((s) => s.cameraSearch);
  const setSearch = useVmsStore((s) => s.setCameraSearch);
  const groupFilter = useVmsStore((s) => s.cameraGroupFilter);
  const setGroupFilter = useVmsStore((s) => s.setCameraGroupFilter);
  const favoriteIds = useVmsStore((s) => s.favoriteIds);
  const toggleFavorite = useVmsStore((s) => s.toggleFavorite);

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return cameras.filter((c) => {
      if (groupFilter !== "all" && c.group_id !== groupFilter) return false;
if (
  q &&
  !c.name.toLowerCase().includes(q) &&
  !(c.location ?? "").toLowerCase().includes(q)
)        return false;
      return true;
    });
  }, [cameras, search, groupFilter]);

  // Sort: favorites first, then by name
  const sorted = useMemo(() => {
    return [...filtered].sort((a, b) => {
      const aFav = favoriteIds.includes(a.id) ? 0 : 1;
      const bFav = favoriteIds.includes(b.id) ? 0 : 1;
      if (aFav !== bFav) return aFav - bFav;
      return a.name.localeCompare(b.name);
    });
  }, [filtered, favoriteIds]);

  return (
    <div
      style={{
        width: 220,
        background: theme.colors.surface,
        borderRight: `1px solid ${theme.colors.border}`,
        display: "flex",
        flexDirection: "column",
        height: "100%",
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: "12px 14px",
          borderBottom: `1px solid ${theme.colors.border}`,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <span style={{ fontSize: 11, fontWeight: 700, color: theme.colors.textMuted, letterSpacing: 1 }}>
          CAMERA LIST
        </span>
        <select
          value={groupFilter}
          onChange={(e) => setGroupFilter(e.target.value)}
          style={{
            padding: "4px 6px",
            borderRadius: 5,
            background: theme.colors.background,
            border: `1px solid ${theme.colors.border}`,
            color: theme.colors.textSecondary,
            fontSize: 10,
            cursor: "pointer",
          }}
        >
          <option value="all">All Cameras</option>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </div>

      {/* Search */}
      <div style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.colors.border}` }}>
        <div style={{ position: "relative" }}>
          <Search
            size={14}
            style={{
              position: "absolute",
              left: 8,
              top: "50%",
              transform: "translateY(-50%)",
              color: theme.colors.textMuted,
            }}
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search cameras..."
            style={{
              width: "100%",
              padding: "7px 10px 7px 28px",
              borderRadius: 6,
              background: theme.colors.background,
              border: `1px solid ${theme.colors.border}`,
              color: theme.colors.textPrimary,
              fontSize: 12,
              outline: "none",
              boxSizing: "border-box",
            }}
          />
        </div>
      </div>

      {/* Camera list */}
      <div style={{ flex: 1, overflowY: "auto", padding: "6px 0" }}>
        {sorted.map((cam) => {
          const isFav = favoriteIds.includes(cam.id);
          const isOnline = cam.status === "online";
          return (
            <div
              key={cam.id}
              onClick={() => onSelectCamera(cam)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "10px 14px",
                cursor: "pointer",
                borderBottom: `1px solid ${theme.colors.border}`,
                background: "transparent",
                transition: "background 0.15s",
              }}
              onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(0,229,255,0.05)")}
              onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
            >
              {/* Status dot */}
              <Circle
                size={10}
                fill={isOnline ? "#00FF9C" : "#FF3B3B"}
                color={isOnline ? "#00FF9C" : "#FF3B3B"}
                style={{ flexShrink: 0 }}
              />
              {/* Info */}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: theme.colors.textPrimary,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {cam.name}
                </div>
                <div
                  style={{
                    fontSize: 10,
                    color: theme.colors.textMuted,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {cam.location}
                </div>
              </div>
              {/* Favorite toggle */}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  toggleFavorite(cam.id);
                }}
                style={{
                  background: "transparent",
                  border: "none",
                  cursor: "pointer",
                  padding: 2,
                  color: isFav ? "#FFD700" : theme.colors.textMuted,
                }}
              >
                <Star size={14} fill={isFav ? "#FFD700" : "none"} />
              </button>
              <ChevronDown size={14} color={theme.colors.textMuted} />
            </div>
          );
        })}
        {sorted.length === 0 && (
          <div style={{ padding: 20, textAlign: "center", color: theme.colors.textMuted, fontSize: 12 }}>
            No cameras found
          </div>
        )}
      </div>
    </div>
  );
}
