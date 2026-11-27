/**
 * VMS Store (zustand)
 * ===================
 * Global state for the enhanced VMS Dashboard:
 * - Camera list, groups, favorites, grid layout
 * - Maximized camera, PTZ panel, playback drawer
 * - Saved video wall layouts, auto-rotate
 * - Alert interactions
 */

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { VMSCamera } from "../api";

export type GridLayout = "1x1" | "2x2" | "3x3" | "4x4" | "5x5";
export type StreamQuality = "auto" | "high" | "medium" | "low";

export interface SavedLayout {
  id: string;
  name: string;
  layout: GridLayout;
  cameraIds: string[]; // ordered camera IDs for the grid
}

interface VMSState {
  // Camera data (shared across components)
  cameras: VMSCamera[];
  setCameras: (cameras: VMSCamera[]) => void;
  getCameraById: (id: string) => VMSCamera | undefined;
  getCameraByProviderId: (providerId: string) => VMSCamera | undefined;

  // Grid
  layout: GridLayout;
  setLayout: (l: GridLayout) => void;
  maximizedCameraId: string | null;
  setMaximizedCamera: (id: string | null) => void;

  // Camera order (for drag reorder)
  cameraOrder: string[];
  setCameraOrder: (ids: string[]) => void;

  // Favorites & priority
  favoriteIds: string[];
  toggleFavorite: (id: string) => void;
  priorityIds: string[];
  togglePriority: (id: string) => void;

  // PTZ panel
  ptzCameraId: string | null;
  openPtz: (id: string) => void;
  closePtz: () => void;

  // Playback drawer & selection
  playbackCameraId: string | null;
  openPlayback: (id: string) => void;
  closePlayback: () => void;
  selectedCameraId: string | null;
  setSelectedCameraId: (id: string | null) => void;

  // Active VMS mode (single-page workspace tab)
  activeMode: "live" | "playback" | "bookmarks";
  setActiveMode: (mode: "live" | "playback" | "bookmarks") => void;

  // Bookmarks integration & cross-tab triggers
  bookmarkRevision: number;
  triggerBookmarkRefresh: () => void;
  playbackTargetBookmark: {
    cameraId: string;
    time: string;
    start?: string;
    end?: string;
    header?: string;
    /** "alert": open the start–end window and begin playing at `time`. Default: bookmark behaviour. */
    source?: "bookmark" | "alert";
  } | null;
  setPlaybackTargetBookmark: (
    bm: {
      cameraId: string;
      time: string;
      start?: string;
      end?: string;
      header?: string;
      source?: "bookmark" | "alert";
    } | null
  ) => void;

  // Stream quality per camera
  streamQuality: Record<string, StreamQuality>;
  setStreamQuality: (camId: string, q: StreamQuality) => void;

  // Saved layouts (video wall)
  savedLayouts: SavedLayout[];
  saveLayout: (name: string, layout: GridLayout, cameraIds: string[]) => void;
  deleteLayout: (id: string) => void;
  activeLayoutId: string | null;
  loadLayout: (id: string) => void;

  // Auto-rotate
  autoRotate: boolean;
  autoRotateInterval: number; // seconds
  setAutoRotate: (on: boolean) => void;
  setAutoRotateInterval: (sec: number) => void;

  // Camera list filter
  cameraSearch: string;
  setCameraSearch: (q: string) => void;
  cameraGroupFilter: string;
  setCameraGroupFilter: (g: string) => void;

  // Recording control (mock)
  manualRecording: Record<string, boolean>;
  toggleManualRecording: (camId: string) => void;

  // Audio mute
  mutedCameras: Record<string, boolean>;
  toggleMute: (camId: string) => void;
}

export const useVmsStore = create<VMSState>()(
  persist(
    (set, get) => ({
      cameras: [],
      setCameras: (cameras) => set({ cameras }),
      getCameraById: (id) => get().cameras.find((c) => c.id === id),
      getCameraByProviderId: (providerId) =>
        get().cameras.find((c) => c.provider_camera_id === providerId),

      layout: "4x4",
      setLayout: (l) => set({ layout: l, maximizedCameraId: null }),
      maximizedCameraId: null,
      setMaximizedCamera: (id) => set({ maximizedCameraId: id }),

      cameraOrder: [],
      setCameraOrder: (ids) => set({ cameraOrder: ids }),

      favoriteIds: [],
      toggleFavorite: (id) =>
        set((s) => ({
          favoriteIds: s.favoriteIds.includes(id)
            ? s.favoriteIds.filter((x) => x !== id)
            : [...s.favoriteIds, id],
        })),

      priorityIds: [],
      togglePriority: (id) =>
        set((s) => ({
          priorityIds: s.priorityIds.includes(id)
            ? s.priorityIds.filter((x) => x !== id)
            : [...s.priorityIds, id],
        })),

      ptzCameraId: null,
      openPtz: (id) => set({ ptzCameraId: id }),
      closePtz: () => set({ ptzCameraId: null }),

      playbackCameraId: null,
      openPlayback: (id) =>
        set({ playbackCameraId: id, selectedCameraId: id, ptzCameraId: null, activeMode: "playback" }),
      closePlayback: () => set({ playbackCameraId: null }),
      selectedCameraId: null,
      setSelectedCameraId: (id) => set({ selectedCameraId: id }),

      activeMode: "live",
      setActiveMode: (mode) => set({ activeMode: mode }),

      bookmarkRevision: 0,
      triggerBookmarkRefresh: () =>
        set((s) => ({ bookmarkRevision: s.bookmarkRevision + 1 })),
      playbackTargetBookmark: null,
      setPlaybackTargetBookmark: (bm) => set({ playbackTargetBookmark: bm }),

      streamQuality: {},
      setStreamQuality: (camId, q) =>
        set((s) => ({ streamQuality: { ...s.streamQuality, [camId]: q } })),

      savedLayouts: [],
      saveLayout: (name, layout, cameraIds) =>
        set((s) => ({
          savedLayouts: [
            ...s.savedLayouts,
            { id: `layout-${Date.now()}`, name, layout, cameraIds },
          ],
        })),
      deleteLayout: (id) =>
        set((s) => ({
          savedLayouts: s.savedLayouts.filter((l) => l.id !== id),
          activeLayoutId: s.activeLayoutId === id ? null : s.activeLayoutId,
        })),
      activeLayoutId: null,
      loadLayout: (id) => {
        const layout = get().savedLayouts.find((l) => l.id === id);
        if (layout) {
          set({
            activeLayoutId: id,
            layout: layout.layout,
            cameraOrder: layout.cameraIds,
            maximizedCameraId: null,
          });
        }
      },

      autoRotate: false,
      autoRotateInterval: 30,
      setAutoRotate: (on) => set({ autoRotate: on }),
      setAutoRotateInterval: (sec) => set({ autoRotateInterval: sec }),

      cameraSearch: "",
      setCameraSearch: (q) => set({ cameraSearch: q }),
      cameraGroupFilter: "all",
      setCameraGroupFilter: (g) => set({ cameraGroupFilter: g }),

      manualRecording: {},
      toggleManualRecording: (camId) =>
        set((s) => ({
          manualRecording: {
            ...s.manualRecording,
            [camId]: !s.manualRecording[camId],
          },
        })),

      mutedCameras: {},
      toggleMute: (camId) =>
        set((s) => ({
          mutedCameras: { ...s.mutedCameras, [camId]: !s.mutedCameras[camId] },
        })),
    }),
    {
      name: "vms-store",
      partialize: (state) => ({
        favoriteIds: state.favoriteIds,
        priorityIds: state.priorityIds,
        savedLayouts: state.savedLayouts,
        layout: state.layout,
        autoRotateInterval: state.autoRotateInterval,
      }),
    }
  )
);
