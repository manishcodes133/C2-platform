import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isAxiosError } from "axios";
import api from "../../api/axios";
import AppLayout from "../../components/layout/AppLayout";
import PageContainer from "../../components/layout/PageContainer";
import {
  getTcpClientStatus,
  getTcpListenerHealth,
  type TcpClientStatus,
  type TcpListenerHealth,
} from "../../api/tcpListener";
import { useTheme } from "../../context/ThemeContext";

// Signal Analyzer Cards
//import OperationModeCard from "../../components/signal-analyzer/OperationModeCard";
//import LicenseOptionsCard from "../../components/signal-analyzer/LicenseOptionsCard";
//import DeviceControlCard from "../../components/signal-analyzer/DeviceControlCard";
import FrequencyPowerCard from "../../components/signal-analyzer/FrequencyPowerCard";
import WaterfallCard from "../../components/signal-analyzer/WaterfallCard";
// import ProtocolStatsCard from "../../components/signal-analyzer/ProtocolStatsCard";
// import RecentMessagesCard from "../../components/signal-analyzer/RecentMessagesCard";
import StreamerCard from "../../components/signal-analyzer/StreamerCard";
import Card from "../../components/ui/Card";

import type { SignalData } from "../../types/signalAnalyzer";

const REFRESH_MS = 5000;
const DEFAULT_POWER_MIN = -120;
const DEFAULT_POWER_MAX = 60;
const DEFAULT_SAMPLE_RATE = 1024;
const MAX_WATERFALL_ROWS = 64;
const LOG_LIMIT = 20;

const EMPTY_SPECTRUM: SignalData = {
  frequencies: [],
  power: [],
  sampleRate: DEFAULT_SAMPLE_RATE,
};

type SignalLogEntry = {
  id: number;
  frequency_hz: number | null;
  power_dbm: number | null;
  timestamp: string;
  source_id?: string | null;
  center_frequency_hz?: number | null;
  modulation: string;
  snr_db?: number | null;
  classification?: string | null;
  confidence?: number | null;
};


export default function OperatorSignalAnalyzerPage() {
  const { theme } = useTheme();
  const mountedRef = useRef(true);


  // TCP Listener state
  const [tcpClientStatus, setTcpClientStatus] = useState<TcpClientStatus | null>(null);
  const [tcpListenerHealth, setTcpListenerHealth] = useState<TcpListenerHealth | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Controlled streaming state
  const [isRunning, setIsRunning] = useState(false);

  // Chart state — updated from /signal/spectrum
  const [latestSpectrum, setLatestSpectrum] = useState<SignalData>(EMPTY_SPECTRUM);
  const [waterfallRows, setWaterfallRows] = useState<number[][]>([[]]);
  const [signalLogs, setSignalLogs] = useState<SignalLogEntry[]>([]);
  const [logsLoading, setLogsLoading] = useState(true);
  const [logsError, setLogsError] = useState<string | null>(null);
  const [spectrumLoading, setSpectrumLoading] = useState(true);
  const [spectrumError, setSpectrumError] = useState<string | null>(null);

  // powerRange — shared by FrequencyPowerCard + WaterfallCard (fixed scale)
  const powerRange = useMemo(() => {
    return { min: DEFAULT_POWER_MIN, max: DEFAULT_POWER_MAX };
  }, []);

  // Protocol stats
  // const protocolStats = useMemo(() => {
  //   const stats = new Map<string, { count: number; bytes: number; duration: number }>();
  //   for (const message of tcpClientStatus?.recent_messages ?? []) {
  //     const protocol = message.protocol ?? "unknown";
  //     const existing = stats.get(protocol) ?? { count: 0, bytes: 0, duration: 0 };
  //     existing.count += 1;
  //     existing.bytes += (message.byte_length ?? 0) as number;
  //     existing.duration += (message.duration_seconds ?? 0) as number;
  //     stats.set(protocol, existing);
  //   }
  //   return stats;
  // }, [tcpClientStatus?.recent_messages]);

  // Recent messages
  // const recentMessages = useMemo(() => {
  //   return (tcpClientStatus?.recent_messages ?? []).slice().reverse().slice(0, 20);
  // }, [tcpClientStatus?.recent_messages]);

  const hasSpectrumData = latestSpectrum.power.length > 0 && latestSpectrum.frequencies.length > 0;

  // TCP polling
  const fetchData = useCallback(async () => {
    try {
      setError(null);
      const [statusResponse, healthResponse] = await Promise.all([
        getTcpClientStatus(),
        getTcpListenerHealth(),
      ]);
      if (!mountedRef.current) return;
      setTcpClientStatus(statusResponse.data);
      setTcpListenerHealth(healthResponse.data);
    } catch (err) {
      if (!mountedRef.current) return;
      setError(
        (isAxiosError(err as any)
          ? ((err as any).response?.data?.detail ?? (err as any).message)
          : "Failed to fetch TCP client data") as string,
      );

    } finally {
      if (!mountedRef.current) return;
      setLoading(false);
    }
  }, []);


  const fetchSpectrum = useCallback(async () => {
    try {
      setSpectrumError(null);
      setSpectrumLoading(true);
      const response = await api.get<{
        frequencies: number[];
        powers: number[];
        timestamp: string;
      }>("/signal/spectrum");

      console.log("[SignalAnalyzer] /signal/spectrum response", response.data);

      const spectrum: SignalData = {
        frequencies: Array.isArray(response.data.frequencies)
          ? response.data.frequencies
          : [],
        power: Array.isArray(response.data.powers) ? response.data.powers : [],
        sampleRate: DEFAULT_SAMPLE_RATE,
      };

      if (!mountedRef.current) return;
      setLatestSpectrum(spectrum);
      setWaterfallRows((prev: number[][]) => [spectrum.power, ...prev].slice(0, MAX_WATERFALL_ROWS));
      console.log("[SignalAnalyzer] chart update", spectrum);
    } catch (err: unknown) {
      if (!mountedRef.current) return;
      console.error("[SignalAnalyzer] Failed to fetch signal spectrum", err);
      const e = err as any;
      setSpectrumError(
        isAxiosError(e)
          ? (e.response?.data?.detail ?? e.message)
          : "Failed to fetch signal spectrum",
      );
      // IMPORTANT: keep last known spectrum to prevent UI blinking on poll restarts.
    } finally {
      if (!mountedRef.current) return;
      setSpectrumLoading(false);
    }
  }, []);

  const fetchSignalLogs = useCallback(async () => {
    try {
      setLogsError(null);
      setLogsLoading(true);
      const response = await api.get<SignalLogEntry[]>("/signal/logs", {
        params: { limit: LOG_LIMIT },
      });

      console.log("[SignalAnalyzer] /signal/logs response", response.data);

      if (!mountedRef.current) return;
      setSignalLogs(Array.isArray(response.data) ? response.data : []);
    } catch (err: unknown) {
      if (!mountedRef.current) return;
      console.error("[SignalAnalyzer] Failed to fetch signal logs", err);

      const e = err as any;
      setLogsError(
        isAxiosError(e)
          ? (e.response?.data?.detail ?? e.message)
          : "Failed to fetch signal logs",
      );
      // IMPORTANT: keep last known logs to prevent UI blinking on poll restarts.
    } finally {
      if (!mountedRef.current) return;
      setLogsLoading(false);
    }
  }, []);

  useEffect(() => {
    console.log("[SignalAnalyzer] mount");
    mountedRef.current = true;

    // Initial load — fetch TCP data only
    fetchData();

    return () => {
      mountedRef.current = false;
      console.log("[SignalAnalyzer] unmount");
    };
  }, [fetchData]);

  // Controlled polling based on isRunning state
  useEffect(() => {
    // When isRunning is false, don't set up any polling and freeze UI.
    if (!isRunning) {
      console.log("[SignalAnalyzer] isRunning = false — polling STOPPED");
      return;
    }

    console.log("[SignalAnalyzer] isRunning = true — polling STARTED");

    // Fetch data immediately on start
    if (mountedRef.current) {
      void fetchSpectrum();
      void fetchSignalLogs();
    }

    const intervalId = window.setInterval(() => {
      // Single source of truth: only update while running
      if (!mountedRef.current || !isRunning) return;
      void fetchSpectrum();
      void fetchSignalLogs();
    }, REFRESH_MS);

    return () => {
      window.clearInterval(intervalId);
      console.log("[SignalAnalyzer] Polling cleanup — interval cleared");
    };
  }, [isRunning, fetchSpectrum, fetchSignalLogs]);


  return (
    <AppLayout>
      <PageContainer title="SIGNAL ANALYZER">
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: theme.spacing.lg,
            width: "100%",
            minHeight: "100%",
            height: "100%",
            flexWrap: "wrap",
          }}
        >
          <div
            style={{
              flex: "2 1 700px",
              minWidth: 320,
              display: "grid",
              gap: theme.spacing.lg,
              minHeight: 0,
            }}
          >
            <FrequencyPowerCard spectrum={latestSpectrum} powerRange={powerRange} />
            <WaterfallCard
              rows={waterfallRows}
              powerRange={powerRange}
              sampleRate={latestSpectrum.sampleRate ?? DEFAULT_SAMPLE_RATE}
            />
            {!spectrumLoading && spectrumError ? (
              <div style={{ color: theme.colors.danger, fontSize: "0.95em" }}>
                {spectrumError}
              </div>
            ) : !spectrumLoading && !hasSpectrumData ? (
              <div style={{ color: theme.colors.textSecondary, fontSize: "0.95em" }}>
                No spectrum data available.
              </div>
            ) : null}
            <StreamerCard
              onSpectrumUpdate={setLatestSpectrum}
              onWaterfallUpdate={setWaterfallRows}
              onRunningChange={setIsRunning}
            />
          </div>

          <div
            style={{
              flex: "1 1 360px",
              minWidth: 320,
              display: "grid",
              gap: theme.spacing.lg,
              minHeight: 0,
            }}
          >
            <Card style={{ display: "flex", flexDirection: "column", minHeight: 0, overflow: "hidden" }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: theme.spacing.sm,
                  paddingBottom: theme.spacing.sm,
                  borderBottom: `1px solid ${theme.colors.border}`,
                }}
              >
                <div style={{ fontWeight: 800, color: theme.colors.primary }}>Signal Logs</div>
                <div style={{ color: theme.colors.textSecondary, fontSize: "0.9em" }}>
                  Latest {LOG_LIMIT}
                </div>
              </div>

              {logsLoading ? (
                <div style={{ padding: theme.spacing.md, color: theme.colors.textSecondary }}>Loading logs...</div>
              ) : logsError ? (
                <div style={{ padding: theme.spacing.md, color: theme.colors.danger }}>{logsError}</div>
              ) : signalLogs.length === 0 ? (
                <div style={{ padding: theme.spacing.md, color: theme.colors.textSecondary }}>No signal logs available.</div>
              ) : (
                <div style={{ overflowX: "auto", overflowY: "auto", minHeight: 0, flex: 1 }}>
                  <table
                    style={{
                      width: "100%",
                      borderCollapse: "collapse",
                      fontSize: "0.85em",
                    }}
                  >

                    <thead style={{ position: "sticky", top: 0, zIndex: 10 }}>
                      <tr style={{ backgroundColor: theme.colors.surface }}>
                        <th
                          style={{
                            textAlign: "left",
                            padding: `${theme.spacing.xs} ${theme.spacing.sm}`,
                            borderBottom: `2px solid ${theme.colors.border}`,
                            fontWeight: 700,
                            color: theme.colors.primary,
                          }}
                        >
                          S.No
                        </th>
                        <th
                          style={{
                            textAlign: "left",
                            padding: `${theme.spacing.xs} ${theme.spacing.sm}`,
                            borderBottom: `2px solid ${theme.colors.border}`,
                            fontWeight: 700,
                            color: theme.colors.primary,
                          }}
                        >
                          Time
                        </th>
                        <th
                          style={{
                            textAlign: "left",
                            padding: `${theme.spacing.xs} ${theme.spacing.sm}`,
                            borderBottom: `2px solid ${theme.colors.border}`,
                            fontWeight: 700,
                            color: theme.colors.primary,
                          }}
                        >
                          Source
                        </th>
                        <th
                          style={{
                            textAlign: "left",
                            padding: `${theme.spacing.xs} ${theme.spacing.sm}`,
                            borderBottom: `2px solid ${theme.colors.border}`,
                            fontWeight: 700,
                            color: theme.colors.primary,
                          }}
                        >
                          Freq (GHz)
                        </th>
                        <th
                          style={{
                            textAlign: "left",
                            padding: `${theme.spacing.xs} ${theme.spacing.sm}`,
                            borderBottom: `2px solid ${theme.colors.border}`,
                            fontWeight: 700,
                            color: theme.colors.primary,
                          }}
                        >
                          Power (dBm)
                        </th>
                        <th
                          style={{
                            textAlign: "left",
                            padding: `${theme.spacing.xs} ${theme.spacing.sm}`,
                            borderBottom: `2px solid ${theme.colors.border}`,
                            fontWeight: 700,
                            color: theme.colors.primary,
                          }}
                        >
                          Modulation
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {signalLogs.slice().reverse().map((log) => (
                        <tr key={log.id} style={{ borderBottom: `1px solid ${theme.colors.border}` }}>
                          <td
                            style={{
                              padding: `${theme.spacing.xs} ${theme.spacing.sm}`,
                              color: theme.colors.textPrimary,
                            }}
                          >
                            {log.id}
                          </td>
                          <td
                            style={{
                              padding: `${theme.spacing.xs} ${theme.spacing.sm}`,
                              color: theme.colors.textPrimary,
                              whiteSpace: "nowrap",
                            }}
                          >
                            {log.timestamp
                              ? new Date(log.timestamp).toLocaleTimeString()
                              : "—"}
                          </td>
                          <td
                            style={{
                              padding: `${theme.spacing.xs} ${theme.spacing.sm}`,
                              color: theme.colors.textSecondary,
                            }}
                          >
                            {log.source_id ?? "—"}
                          </td>
                          <td
                            style={{
                              padding: `${theme.spacing.xs} ${theme.spacing.sm}`,
                              color: theme.colors.textPrimary,
                            }}
                          >
                            {log.frequency_hz != null
                              ? (log.frequency_hz / 1e9).toFixed(3)
                              : "—"}
                          </td>
                          <td
                            style={{
                              padding: `${theme.spacing.xs} ${theme.spacing.sm}`,
                              color: theme.colors.textPrimary,
                            }}
                          >
                            {log.power_dbm != null
                              ? log.power_dbm.toFixed(1)
                              : "—"}
                          </td>
                          <td
                            style={{
                              padding: `${theme.spacing.xs} ${theme.spacing.sm}`,
                              color: theme.colors.textSecondary,
                            }}
                          >
                            {log.modulation ?? "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>
        </div>
      </PageContainer>
    </AppLayout>
  );
}