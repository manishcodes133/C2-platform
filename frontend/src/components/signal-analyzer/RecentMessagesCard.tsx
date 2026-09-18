// import Card from "../ui/Card";
// import { useTheme } from "../../context/ThemeContext";
// import { resolveProtocolTheme, buildNormalizedFieldMap, formatBytes } from "./utils";
// import type { RecentMessage } from "../../types/signalAnalyzer";

// export default function RecentMessagesCard({
//   recentMessages,
// }: {
//   recentMessages: RecentMessage[];
// }) {
//   const { theme } = useTheme();

//   return (
//     <Card>
//       <div style={{ display: "grid", gap: theme.spacing.md }}>
//         <h3 style={{ margin: 0 }}>Recent Messages</h3>
//         <div style={{ overflowX: "auto" }}>
//           <table style={{ width: "100%", borderCollapse: "collapse" }}>
//             <thead>
//               <tr>
//                 {["Time", "Protocol", "Size", "Preview"].map((col) => (
//                   <th
//                     key={col}
//                     style={{
//                       textAlign: "left",
//                       padding: theme.spacing.sm,
//                       borderBottom: `1px solid ${theme.colors.border}`,
//                     }}
//                   >
//                     {col}
//                   </th>
//                 ))}
//               </tr>
//             </thead>
//             <tbody>
//               {recentMessages.map((message, index) => {
//                 const normalized = buildNormalizedFieldMap(message);
//                 const protocolTheme = resolveProtocolTheme(
//                   typeof normalized.standard === "string" ? normalized.standard : null,
//                   message.protocol ?? null,
//                 );
//                 return (
//                   <tr key={`${message.received_at ?? "na"}-${index}`}>
//                     <td style={{ padding: theme.spacing.sm, borderBottom: `1px solid ${theme.colors.border}` }}>
//                       {message.received_at ? new Date(message.received_at).toLocaleTimeString() : "N/A"}
//                     </td>
//                     <td style={{ padding: theme.spacing.sm, borderBottom: `1px solid ${theme.colors.border}` }}>
//                       <span
//                         style={{
//                           padding: "2px 6px",
//                           borderRadius: 999,
//                           fontSize: 12,
//                           fontWeight: 800,
//                           background: protocolTheme.background,
//                           color: protocolTheme.textColor,
//                           border: `1px solid ${protocolTheme.borderColor}`,
//                         }}
//                       >
//                         {protocolTheme.label}
//                       </span>
//                     </td>
//                     <td style={{ padding: theme.spacing.sm, borderBottom: `1px solid ${theme.colors.border}` }}>
//                       {formatBytes(message.byte_length)}
//                     </td>
//                     <td
//                       style={{
//                         padding: theme.spacing.sm,
//                         borderBottom: `1px solid ${theme.colors.border}`,
//                         color: theme.colors.textSecondary,
//                         fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
//                         fontSize: 12,
//                       }}
//                     >
//                       {message.ascii_preview ?? "-"}
//                     </td>
//                   </tr>
//                 );
//               })}
//               {recentMessages.length === 0 && (
//                 <tr>
//                   <td style={{ padding: theme.spacing.sm }} colSpan={4}>
//                     No messages available.
//                   </td>
//                 </tr>
//               )}
//             </tbody>
//           </table>
//         </div>
//       </div>
//     </Card>
//   );
// }