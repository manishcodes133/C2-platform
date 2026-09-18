// import React from "react";

// ======================================================
// TEMPORARILY DISABLED - SIGNAL VIEW FEATURE
// Reason: Signal View is being disabled for testing.
// ======================================================
// import React, { useEffect, useState } from "react";
// import AppLayout from "../../components/layout/AppLayout";
// import PageContainer from "../../components/layout/PageContainer";
// import { useTheme } from "../../context/ThemeContext";
// import { launchDecodio } from "../../api/signalView";
// import { AlertCircle, CheckCircle, Loader2, Play } from "lucide-react";
//
// export default function OperatorSignalView() {
//   const { theme } = useTheme();
//   const [status, setStatus] = useState<"idle" | "loading" | "already_running" | "launched" | "failed">("idle");
//   const [message, setMessage] = useState<string>("");
//
//   useEffect(() => {
//     let active = true;
//     const executeLaunch = async () => {
//       setStatus("loading");
//       setMessage("Launching Decodio...");
//       try {
//         const response = await launchDecodio();
//         if (!active) return;
//         const data = response.data;
//         if (data.success) {
//           if (data.status === "already_running") {
//             setStatus("already_running");
//             setMessage("Decodio is already running.");
//           } else {
//             setStatus("launched");
//             setMessage("Decodio launched successfully.");
//           }
//         } else {
//           setStatus("failed");
//           setMessage(data.message || "Failed to launch Decodio.");
//         }
//       } catch (error: any) {
//         if (!active) return;
//         const errorText = error?.response?.data?.detail || error?.message || "Connection error";
//         setStatus("failed");
//         setMessage(`Failed to launch Decodio: ${errorText}`);
//       }
//     };
//
//     void executeLaunch();
//
//     return () => {
//       active = false;
//     };
//   }, []);
//
//   return (
//     <AppLayout>
//       <PageContainer title="Signal View">
//         <div
//           style={{
//             display: "flex",
//             flexDirection: "column",
//             gap: "24px",
//             width: "100%",
//             boxSizing: "border-box",
//             height: "100%",
//           }}
//         >
//           {/* Keyframe spinner style injection */}
//           <style dangerouslySetInnerHTML={{
//             __html: `
//             @keyframes osa-spin {
//               0% { transform: rotate(0deg); }
//               100% { transform: rotate(360deg); }
//             }
//             .osa-loading-spinner {
//               animation: osa-spin 1s linear infinite;
//             }
//           `}} />
//
//           {/* Header Title */}
//           <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
//             <h1
//               style={{
//                 fontSize: "30px",
//                 fontWeight: 800,
//                 margin: 0,
//                 letterSpacing: "-0.5px",
//                 color: theme.colors.textPrimary,
//               }}
//             >
//               Signal View
//             </h1>
//           </div>
//
//           {/* Minimal Launch Status Indicator */}
//           <div
//             style={{
//               display: "flex",
//               alignItems: "center",
//               gap: "12px",
//               padding: "16px",
//               borderRadius: "8px",
//               background: "rgba(255, 255, 255, 0.02)",
//               border: `1px solid ${theme.colors.border}`,
//               maxWidth: "500px",
//               boxShadow: "0 4px 12px rgba(0, 0, 0, 0.15)",
//             }}
//           >
//             {status === "loading" && (
//               <Loader2 className="osa-loading-spinner" size={20} color={theme.colors.primary} />
//             )}
//             {status === "launched" && (
//               <CheckCircle size={20} color={theme.colors.success} />
//             )}
//             {status === "already_running" && (
//               <Play size={20} color={theme.colors.primary} />
//             )}
//             {status === "failed" && (
//               <AlertCircle size={20} color={theme.colors.danger} />
//             )}
//
//             <span
//               style={{
//                 fontSize: "14px",
//                 fontWeight: 500,
//                 color: theme.colors.textPrimary,
//               }}
//             >
//               {message}
//             </span>
//           </div>
//         </div>
//       </PageContainer>
//     </AppLayout>
//   );
// }
// ======================================================
// END TEMPORARY DISABLE
// ======================================================

// export default function OperatorSignalView() {
//   return (
//     <div style={{ padding: 40 }}>
//       <h2>Signal View is temporarily disabled.</h2>
//     </div>
//   );
// }
