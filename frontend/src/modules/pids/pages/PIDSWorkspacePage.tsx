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

import { useEffect, useState } from "react";

import AppLayout from "../../../components/layout/AppLayout";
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

  useEffect(() => {
    async function init() {
      try {
        const { default: api } = await import("../../../api/axios");
        const assetsResp = await api.get("/assets");
        
        const allNodes = assetsResp.data.filter((a: any) => a.type === "PIDS_NODE");
        setAllPidsAssets(allNodes);  // Keep all for display
        // Only ACTIVE assets are selectable and drive the workspace
        const nodes = allNodes.filter((a: any) => a.status === "ACTIVE");
        setPidsAssets(nodes);
        
        let currentAssetIds = selectedPidsAssetIds.filter(id => nodes.some((n: any) => n.id === id));
        if (nodes.length > 0 && currentAssetIds.length === 0) {
            currentAssetIds = nodes.map((n: any) => n.id);
            setSelectedPidsAssetIds(currentAssetIds);
        } else if (currentAssetIds.length !== selectedPidsAssetIds.length) {
            setSelectedPidsAssetIds(currentAssetIds);
        }

        if (currentAssetIds.length > 0) {
            const [activeResp, historyResp] = await Promise.all([
              pidsAlarms({ limit: 500, status: "ACTIVE", asset_ids: currentAssetIds }),
              pidsRecentAlarmHistory(100, currentAssetIds), 
            ]);
            setLiveAlarms(activeResp.data.items);
            setTimelineEvents(historyResp.data);
        } else {
            setLiveAlarms([]);
            setTimelineEvents([]);
        }

      } catch (err) {
        console.error("Failed to initialize PIDS workspace:", err);
      } finally {
        setIsInitialized(true);
      }
    }
    init();
  }, [setTimelineEvents, setLiveAlarms, selectedPidsAssetIds, setSelectedPidsAssetIds]);

  // Single WebSocket connection for the whole workspace.
  // Wait until initial state is fetched to avoid race conditions.
  const { events, connected } = usePIDSWebSocket({ 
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
    <AppLayout>
      <PageContainer title="Perimeter Security">
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            height: "100%",
            minHeight: 0,
          }}
        >
          {/* ── Workspace header ─────────────────────────────────────── */}
          <div
            style={{
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "space-between",
              gap: 16,
              paddingBottom: 8,
            }}
          >
            <div>
              <div
                style={{
                  fontSize: 10,
                  letterSpacing: 2,
                  color: theme.colors.textSecondary ?? "#8fa0b8",
                  textTransform: "uppercase",
                  marginBottom: 4,
                }}
              >
                Perimeter Intrusion Detection
              </div>
              <div style={{ fontSize: 20, fontWeight: 700, letterSpacing: 0.4, display: "flex", alignItems: "center", gap: 12 }}>
                PIDS Workspace
                {pidsAssets.length > 0 && (
                  <div style={{ position: "relative" }}>
                    <div 
                      onClick={() => setDropdownOpen(!dropdownOpen)}
                      style={{
                        fontSize: 14,
                        fontWeight: 500,
                        padding: "6px 12px",
                        borderRadius: 6,
                        background: theme.colors.surface,
                        border: `1px solid ${theme.colors.border}`,
                        color: theme.colors.text,
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        minWidth: 200,
                      }}
                    >
                      <span>
                        {selectedPidsAssetIds.length === 0 
                          ? "None selected"
                          : selectedPidsAssetIds.length === pidsAssets.length
                            ? "All Assets Selected"
                            : `${selectedPidsAssetIds.length} Assets Selected`}
                      </span>
                      <svg style={{ marginLeft: "auto" }} width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6"/></svg>
                    </div>
                    
                    {dropdownOpen && (
                      <div style={{
                        position: "absolute",
                        top: "100%",
                        left: 0,
                        marginTop: 4,
                        background: theme.colors.surface,
                        border: `1px solid ${theme.colors.border}`,
                        borderRadius: 6,
                        padding: 8,
                        zIndex: 1000,
                        width: "100%",
                        minWidth: 250,
                        boxShadow: "0 10px 15px -3px rgba(0,0,0,0.1), 0 4px 6px -4px rgba(0,0,0,0.1)"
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
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontSize: 11,
                letterSpacing: 0.5,
                color: theme.colors.textSecondary ?? "#8fa0b8",
              }}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 999,
                  background: connected ? "#4dd884" : "#8f97a8",
                  boxShadow: connected ? "0 0 6px #4dd884" : "none",
                }}
              />
              {connected ? "Live · WebSocket connected" : "Realtime channel offline"}
            </div>
          </div>

          <div
            style={{
              flex: 1,
              minHeight: 0,
              paddingTop: 12,
              display: "flex",
              flexDirection: "column",
            }}
          >
            <OverviewTab pidsAssets={pidsAssets} allPidsAssets={allPidsAssets} onOpenDevice={openDevice} onFocusAlarm={focusAlarm} />
          </div>
        </div>

        <DeviceDetailsDrawer
          deviceId={selectedDeviceId}
          onClose={() => setSelectedDeviceId(null)}
        />
      </PageContainer>
    </AppLayout>
  );
}
