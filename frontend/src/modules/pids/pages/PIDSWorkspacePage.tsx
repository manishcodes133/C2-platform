/**
 * PIDS Workspace — the single page mounted at /pids.
 *
 * The C2 sidebar exposes only one PIDS entry (Perimeter Security). All
 * sub-views are tabs inside this workspace, matching the operational C4ISR
 * pattern the platform uses elsewhere.
 *
 * The workspace also owns:
 *   - the singleton WebSocket subscription (via usePIDSWebSocket)
 *   - the device drawer (opened by any tab through onOpenDevice)
 *   - the store bridge that fans WS events into the shared Zustand slice
 */

import { useEffect, useRef, useState } from "react";

import PageContainer from "../../../components/layout/PageContainer";
import { useTheme } from "../../../context/ThemeContext";
import usePIDSWebSocket from "../hooks/usePIDSWebSocket";
import { usePIDSStore } from "../store/pidsStore";
import { usePIDSEventDispatcher } from "../hooks/usePIDSEventDispatcher";
import type { PIDSAlarm } from "../api";
import { pidsAlarms, pidsRecentAlarmHistory } from "../api";

import DeviceDetailsDrawer from "../components/DeviceDetailsDrawer";
import OverviewTab from "../tabs/OverviewTab";

export default function PIDSWorkspacePage() {
  const { theme } = useTheme();

  // NEW PATH: Delegate all state updates to the synchronous dispatcher
  const handleWebSocketMessage = usePIDSEventDispatcher();

  const [isInitialized, setIsInitialized] = useState(false);
  const setTimelineEvents = usePIDSStore((s) => s.setTimelineEvents);
  const setLiveAlarms = usePIDSStore((s) => s.setLiveAlarms);
  const selectedDeviceId = usePIDSStore((s) => s.selectedDeviceId);
  const setSelectedDeviceId = usePIDSStore((s) => s.setSelectedDeviceId);
  const setAlarmUI = usePIDSStore((s) => s.setAlarmUI);
  const alarmUI = usePIDSStore((s) => s.alarmUI);
  const selectedPidsAssetIds = usePIDSStore((s) => s.selectedPidsAssetIds);
  const setSelectedPidsAssetIds = usePIDSStore((s) => s.setSelectedPidsAssetIds);
  const [pidsAssets, setPidsAssets] = useState<any[]>([]);
  const [allPidsAssets, setAllPidsAssets] = useState<any[]>([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    }
    if (dropdownOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [dropdownOpen]);

  // 1. Discover assets once on mount
  useEffect(() => {
    let cancelled = false;
    async function loadAssets() {
      try {
        const { default: api } = await import("../../../api/axios");
        const assetsResp = await api.get("/assets");
        if (cancelled) return;

        const allNodes = assetsResp.data.filter((a: any) => a.type === "PIDS_NODE");
        setAllPidsAssets(allNodes);
        const nodes = allNodes.filter((a: any) => a.status === "ACTIVE");
        setPidsAssets(nodes);

        const activeIds: string[] = nodes.map((n: any) => n.id);
        const validSelected = selectedPidsAssetIds.filter((id: string) => activeIds.includes(id));
        if (validSelected.length === 0 && activeIds.length > 0) {
          setSelectedPidsAssetIds(activeIds);
        } else if (validSelected.length !== selectedPidsAssetIds.length) {
          setSelectedPidsAssetIds(validSelected);
        }
      } catch (err) {
        console.error("Failed to initialize PIDS assets:", err);
      } finally {
        if (!cancelled) setIsInitialized(true);
      }
    }
    loadAssets();
    return () => {
      cancelled = true;
    };
  }, []);

  // 2. Fetch live alarms & timeline events when selected assets change
  const selectedIdsKey = selectedPidsAssetIds.slice().sort().join(",");

  useEffect(() => {
    let cancelled = false;
    async function loadAlarms() {
      if (!isInitialized) return;
      if (selectedPidsAssetIds.length > 0) {
        try {
          const [activeResp, historyResp] = await Promise.all([
            pidsAlarms({ limit: 500, status: "ACTIVE", asset_ids: selectedPidsAssetIds }),
            pidsRecentAlarmHistory(100, selectedPidsAssetIds),
          ]);
          if (!cancelled) {
            setLiveAlarms(activeResp.data.items);
            setTimelineEvents(historyResp.data);
          }
        } catch (err) {
          console.error("Failed to load PIDS alarms:", err);
        }
      } else {
        setLiveAlarms([]);
        setTimelineEvents([]);
      }
    }
    loadAlarms();
    return () => {
      cancelled = true;
    };
  }, [selectedIdsKey, isInitialized, setLiveAlarms, setTimelineEvents]);

  // Single WebSocket connection for the whole workspace.
  // Wait until initial state is fetched to avoid race conditions.
  usePIDSWebSocket({
    autoConnect: isInitialized,
    onMessage: handleWebSocketMessage,
  });
  const openDevice = (id: string) => setSelectedDeviceId(id);
  const focusAlarm = (a: PIDSAlarm) => {
    if (alarmUI.focusedAlarmId === a.id) {
      setAlarmUI({ focusedAlarmId: null });
    } else {
      setAlarmUI({ focusedAlarmId: a.id, focusedPoint: null });
    }
  };

  return (
    <PageContainer title="Perimeter Security">
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          height: "100%",
          minHeight: 0,
        }}
      >
        <OverviewTab
          pidsAssets={pidsAssets}
          allPidsAssets={allPidsAssets}
          onOpenDevice={openDevice}
          onFocusAlarm={focusAlarm}
          headerLeft={
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                height: "100%",
                whiteSpace: "nowrap",
                flexShrink: 0,
                boxSizing: "border-box",
              }}
            >
              <span style={{ fontSize: 13, fontWeight: 700, letterSpacing: "0.02em", color: theme.colors.textPrimary, whiteSpace: "nowrap", flexShrink: 0 }}>
                PIDS Workspace
              </span>
              {pidsAssets.length > 0 && (
                <div ref={dropdownRef} style={{ position: "relative", width: 145, flexShrink: 0 }}>
                  <div
                    onClick={() => setDropdownOpen(!dropdownOpen)}
                    style={{
                      fontSize: 11,
                      fontWeight: 500,
                      padding: "4px 8px",
                      borderRadius: 6,
                      background: theme.colors.surface,
                      border: `1px solid ${theme.colors.border}`,
                      color: theme.colors.textPrimary,
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: 4,
                      whiteSpace: "nowrap",
                      minHeight: 30,
                      boxSizing: "border-box",
                    }}
                  >
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                      {selectedPidsAssetIds.length === 0
                        ? "None selected"
                        : selectedPidsAssetIds.length === pidsAssets.length
                          ? "All Assets Selected"
                          : `${selectedPidsAssetIds.length} Assets Selected`}
                    </span>
                    <svg style={{ marginLeft: "auto", flexShrink: 0 }} width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
                  </div>

                  {dropdownOpen && (
                    <div style={{
                      position: "absolute",
                      top: "calc(100% + 4px)",
                      left: 0,
                      background: theme.colors.surface,
                      border: `1px solid ${theme.colors.border}`,
                      borderRadius: 6,
                      padding: 8,
                      zIndex: 2000,
                      width: "100%",
                      minWidth: 240,
                      boxShadow: "0 10px 25px -3px rgba(0,0,0,0.5), 0 4px 6px -4px rgba(0,0,0,0.3)"
                    }}>
                      <div
                        style={{ padding: "6px 8px", cursor: "pointer", display: "flex", alignItems: "center", gap: 8, fontSize: 13, borderBottom: `1px solid ${theme.colors.border}`, marginBottom: 4 }}
                        onClick={() => {
                          if (selectedPidsAssetIds.length === pidsAssets.length) {
                            setSelectedPidsAssetIds([]);
                          } else {
                            setSelectedPidsAssetIds(pidsAssets.map(a => a.id));
                          }
                        }}
                      >
                        <input type="checkbox" checked={selectedPidsAssetIds.length === pidsAssets.length} readOnly />
                        <span style={{ fontWeight: 600 }}>Select All</span>
                      </div>
                      <div style={{ maxHeight: 300, overflowY: "auto" }}>
                        {pidsAssets.map(asset => (
                          <div
                            key={asset.id}
                            style={{ padding: "6px 8px", cursor: "pointer", display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}
                            onClick={() => {
                              if (selectedPidsAssetIds.includes(asset.id)) {
                                setSelectedPidsAssetIds(selectedPidsAssetIds.filter(id => id !== asset.id));
                              } else {
                                setSelectedPidsAssetIds([...selectedPidsAssetIds, asset.id]);
                              }
                            }}
                          >
                            <input type="checkbox" checked={selectedPidsAssetIds.includes(asset.id)} readOnly />
                            <span>{asset.name}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          }
        />
      </div>

      <DeviceDetailsDrawer
        deviceId={selectedDeviceId}
        onClose={() => setSelectedDeviceId(null)}
      />
    </PageContainer>
  );
}
