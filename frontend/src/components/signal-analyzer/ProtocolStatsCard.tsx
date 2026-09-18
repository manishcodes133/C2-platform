// import Card from "../ui/Card";
// import { useTheme } from "../../context/ThemeContext";
// import { resolveProtocolTheme, formatBytes, formatDuration } from "./utils";

// type ProtocolStats = Map<string, { count: number; bytes: number; duration: number }>;

// export default function ProtocolStatsCard({
//   loading,
//   error,
//   protocolStats,
// }: {
//   loading: boolean;
//   error: string | null;
//   protocolStats: ProtocolStats;
// }) {
//   const { theme } = useTheme();

//   return (
//     <Card>
//       <div style={{ display: "grid", gap: theme.spacing.md }}>
//         <h3 style={{ margin: 0 }}>Protocol Statistics</h3>
//         {loading ? (
//           <div style={{ color: theme.colors.textSecondary }}>Loading…</div>
//         ) : error ? (
//           <div style={{ color: theme.colors.danger }}>{error}</div>
//         ) : (
//           <div style={{ display: "grid", gap: theme.spacing.sm }}>
//             {Array.from(protocolStats.entries()).map(([protocol, stats]) => {
//               const protocolTheme = resolveProtocolTheme(protocol, protocol);
//               return (
//                 <div
//                   key={protocol}
//                   style={{
//                     padding: theme.spacing.md,
//                     border: `1px solid ${protocolTheme.borderColor}`,
//                     borderRadius: theme.radius.md,
//                     background: protocolTheme.background,
//                   }}
//                 >
//                   <div
//                     style={{
//                       fontWeight: 800,
//                       color: protocolTheme.textColor,
//                       marginBottom: theme.spacing.xs,
//                     }}
//                   >
//                     {protocolTheme.label}
//                   </div>
//                   <div style={{ fontSize: 14, color: theme.colors.textSecondary }}>
//                     <div>Messages: {stats.count}</div>
//                     <div>Data: {formatBytes(stats.bytes)}</div>
//                     <div>Duration: {formatDuration(stats.duration)}</div>
//                   </div>
//                 </div>
//               );
//             })}
//             {protocolStats.size === 0 && (
//               <div style={{ padding: theme.spacing.md, color: theme.colors.textSecondary }}>
//                 No protocol data available.
//               </div>
//             )}
//           </div>
//         )}
//       </div>
//     </Card>
//   );
// }