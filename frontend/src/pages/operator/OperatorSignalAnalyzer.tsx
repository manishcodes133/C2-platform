// import { useState, useEffect, useCallback, useMemo } from "react";
// import axios from "axios";
// import AppLayout from "../../components/layout/AppLayout";
// import PageContainer from "../../components/layout/PageContainer";
// import {
//   getTcpClientStatus,
//   getTcpListenerHealth,
//   type TcpClientStatus,
//   type TcpListenerHealth,
// } from "../../api/tcpListener";
// import { useTheme } from "../../context/ThemeContext";

// // Signal Analyzer Cards
// import OperationModeCard from "../../components/signal-analyzer/OperationModeCard";
// import LicenseOptionsCard from "../../components/signal-analyzer/LicenseOptionsCard";
// import DeviceControlCard from "../../components/signal-analyzer/DeviceControlCard";
// import FrequencyPowerCard from "../../components/signal-analyzer/FrequencyPowerCard";
// import WaterfallCard from "../../components/signal-analyzer/WaterfallCard";
// import ProtocolStatsCard from "../../components/signal-analyzer/ProtocolStatsCard";
// import RecentMessagesCard from "../../components/signal-analyzer/RecentMessagesCard";
// import StreamerCard from "../../components/signal-analyzer/StreamerCard";

// import type { SignalData } from "../../types/signalAnalyzer";

// const REFRESH_MS = 5000;
// const DEFAULT_POWER_MIN = -120;
// const DEFAULT_POWER_MAX = -20;

// export default function OperatorSignalAnalyzerPage() {
//   const { theme } = useTheme();

//   // TCP Listener state
//   const [tcpClientStatus, setTcpClientStatus] = useState<TcpClientStatus | null>(null);
//   const [tcpListenerHealth, setTcpListenerHealth] = useState<TcpListenerHealth | null>(null);
//   const [loading, setLoading] = useState(true);
//   const [error, setError] = useState<string | null>(null);

//   // Chart state — updated by StreamerCard via callbacks
//   const [latestSpectrum, setLatestSpectrum] = useState<SignalData | null>(null);
//   const [waterfallRows, setWaterfallRows] = useState<number[][]>([]);

//   // powerRange — used by FrequencyPowerCard and WaterfallCard
//   const powerRange = useMemo(() => {
//     const p = latestSpectrum?.power ?? [];
//     if (p.length === 0) return { min: DEFAULT_POWER_MIN, max: DEFAULT_POWER_MAX };
//     let min = p[0] ?? DEFAULT_POWER_MIN;
//     let max = p[0] ?? DEFAULT_POWER_MAX;
//     for (const v of p) {
//       if (v < min) min = v;
//       if (v > max) max = v;
//     }
//     return { min: Math.floor(min - 5), max: Math.ceil(max + 5) };
//   }, [latestSpectrum]);

//   // Protocol stats — derived from TCP data
//   const protocolStats = useMemo(() => {
//     const stats = new Map<string, { count: number; bytes: number; duration: number }>();
//     const msgs = tcpClientStatus?.recent_messages ?? [];
//     for (const message of msgs) {
//       const protocol = message.protocol ?? "unknown";
//       const existing = stats.get(protocol) ?? { count: 0, bytes: 0, duration: 0 };
//       existing.count += 1;
//       existing.bytes += (message.byte_length ?? 0) as number;
//       existing.duration += (message.duration_seconds ?? 0) as number;
//       stats.set(protocol, existing);
//     }
//     return stats;
//   }, [tcpClientStatus?.recent_messages]);

//   // Recent messages — derived from TCP data
//   const recentMessages = useMemo(() => {
//     const msgs = tcpClientStatus?.recent_messages ?? [];
//     return msgs.slice().reverse().slice(0, 20);
//   }, [tcpClientStatus?.recent_messages]);

//   // TCP polling
//   const fetchData = useCallback(async () => {
//     try {
//       setError(null);
//       const [statusResponse, healthResponse] = await Promise.all([
//         getTcpClientStatus(),
//         getTcpListenerHealth(),
//       ]);
//       setTcpClientStatus(statusResponse.data);
//       setTcpListenerHealth(healthResponse.data);
//     } catch (err) {
//       setError(
//         axios.isAxiosError(err)
//           ? (err.response?.data?.detail ?? err.message)
//           : "Failed to fetch TCP client data",
//       );
//     } finally {
//       setLoading(false);
//     }
//   }, []);

//   useEffect(() => {
//     fetchData();
//     const interval = window.setInterval(fetchData, REFRESH_MS);
//     return () => window.clearInterval(interval);
//   }, [fetchData]);

//   return (
//     <AppLayout>
//       <PageContainer title="SIGNAL ANALYZER">
//         <div
//           style={{
//             display: "grid",
//             gap: theme.spacing.lg,
//             width: "100%",
//             minHeight: "100vh",
//           }}
//         >
//           {/* Card 1 + Card 2 — alag alag, grid mein saath dikhenge */}
//           <div
//             style={{
//               display: "grid",
//               gap: theme.spacing.lg,
//               gridTemplateColumns: "repeat(auto-fit, minmax(400px, 1fr))",
//             }}
//           >
//             <OperationModeCard />
//             <LicenseOptionsCard />
//           </div>

//           {/* Card 3 */}
//           <DeviceControlCard tcpListenerHealth={tcpListenerHealth} />

//           {/* Card 4 + Card 5 */}
//           <div
//             style={{
//               display: "grid",
//               gap: theme.spacing.lg,
//               gridTemplateColumns: "repeat(auto-fit, minmax(400px, 1fr))",
//             }}
//           >
//             <FrequencyPowerCard spectrum={latestSpectrum} powerRange={powerRange} />
//             <WaterfallCard rows={waterfallRows} powerRange={powerRange} />
//           </div>

//           {/* Card 6 + Card 7 */}
//           <div
//             style={{
//               display: "grid",
//               gap: theme.spacing.lg,
//               gridTemplateColumns: "repeat(auto-fit, minmax(420px, 1fr))",
//             }}
//           >
//             <ProtocolStatsCard
//               loading={loading}
//               error={error}
//               protocolStats={protocolStats}
//             />
//             <RecentMessagesCard recentMessages={recentMessages} />
//           </div>

//           {/* Card 8 */}
//           <StreamerCard
//             onSpectrumUpdate={setLatestSpectrum}
//             onWaterfallUpdate={setWaterfallRows}
//           />
//         </div>
//       </PageContainer>
//     </AppLayout>
//   );
// }


import { useState, useEffect, useCallback, useMemo } from "react";
import axios from "axios";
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
import ProtocolStatsCard from "../../components/signal-analyzer/ProtocolStatsCard";
import RecentMessagesCard from "../../components/signal-analyzer/RecentMessagesCard";
import StreamerCard from "../../components/signal-analyzer/StreamerCard";

import type { SignalData } from "../../types/signalAnalyzer";

const REFRESH_MS = 5000;
const DEFAULT_POWER_MIN = -120;
const DEFAULT_POWER_MAX = -20;

export default function OperatorSignalAnalyzerPage() {
  const { theme } = useTheme();

  // TCP Listener state
  const [tcpClientStatus, setTcpClientStatus] = useState<TcpClientStatus | null>(null);
  const [tcpListenerHealth, setTcpListenerHealth] = useState<TcpListenerHealth | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Chart state — updated by StreamerCard via callbacks
  const [latestSpectrum, setLatestSpectrum] = useState<SignalData | null>(null);
  const [waterfallRows, setWaterfallRows] = useState<number[][]>([]);

  // powerRange — shared by FrequencyPowerCard + WaterfallCard
  const powerRange = useMemo(() => {
    const p = latestSpectrum?.power ?? [];
    if (p.length === 0) return { min: DEFAULT_POWER_MIN, max: DEFAULT_POWER_MAX };
    let min = p[0] ?? DEFAULT_POWER_MIN;
    let max = p[0] ?? DEFAULT_POWER_MAX;
    for (const v of p) {
      if (v < min) min = v;
      if (v > max) max = v;
    }
    return { min: Math.floor(min - 5), max: Math.ceil(max + 5) };
  }, [latestSpectrum]);

  // Protocol stats
  const protocolStats = useMemo(() => {
    const stats = new Map<string, { count: number; bytes: number; duration: number }>();
    for (const message of tcpClientStatus?.recent_messages ?? []) {
      const protocol = message.protocol ?? "unknown";
      const existing = stats.get(protocol) ?? { count: 0, bytes: 0, duration: 0 };
      existing.count += 1;
      existing.bytes += (message.byte_length ?? 0) as number;
      existing.duration += (message.duration_seconds ?? 0) as number;
      stats.set(protocol, existing);
    }
    return stats;
  }, [tcpClientStatus?.recent_messages]);

  // Recent messages
  const recentMessages = useMemo(() => {
    return (tcpClientStatus?.recent_messages ?? []).slice().reverse().slice(0, 20);
  }, [tcpClientStatus?.recent_messages]);

  // TCP polling
  const fetchData = useCallback(async () => {
    try {
      setError(null);
      const [statusResponse, healthResponse] = await Promise.all([
        getTcpClientStatus(),
        getTcpListenerHealth(),
      ]);
      setTcpClientStatus(statusResponse.data);
      setTcpListenerHealth(healthResponse.data);
    } catch (err) {
      setError(
        axios.isAxiosError(err)
          ? (err.response?.data?.detail ?? err.message)
          : "Failed to fetch TCP client data",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    const interval = window.setInterval(fetchData, REFRESH_MS);
    return () => window.clearInterval(interval);
  }, [fetchData]);

  return (
    <AppLayout>
      <PageContainer title="SIGNAL ANALYZER">
        <div
          style={{
            display: "grid",
            gap: theme.spacing.lg,
            width: "100%",
            minHeight: "100vh",
          }}
        >
          {/* Card 1 + Card 2 */}
          {/*<div
            style={{
              display: "grid",
              gap: theme.spacing.lg,
              gridTemplateColumns: "repeat(auto-fit, minmax(400px, 1fr))",
            }}
          >
            <OperationModeCard />
            <LicenseOptionsCard />
          </div>*/}

          {/* Card 3 */}
          {/*<DeviceControlCard tcpListenerHealth={tcpListenerHealth} />*/}

          {/* Card 4 + Card 5 */}
          <div
            style={{
              display: "grid",
              gap: theme.spacing.lg,
              gridTemplateColumns: "repeat(auto-fit, minmax(400px, 1fr))",
            }}
          >
            <FrequencyPowerCard spectrum={latestSpectrum} powerRange={powerRange} />
            <WaterfallCard rows={waterfallRows} powerRange={powerRange} />
          </div>

          {/* Card 6 + Card 7 */}
          <div
            style={{
              display: "grid",
              gap: theme.spacing.lg,
              gridTemplateColumns: "repeat(auto-fit, minmax(420px, 1fr))",
            }}
          >
            <ProtocolStatsCard
              loading={loading}
              error={error}
              protocolStats={protocolStats}
            />
            <RecentMessagesCard recentMessages={recentMessages} />
          </div>

          {/* Card 8 */}
          <StreamerCard
            onSpectrumUpdate={setLatestSpectrum}
            onWaterfallUpdate={setWaterfallRows}
          />
        </div>
      </PageContainer>
    </AppLayout>
  );
}