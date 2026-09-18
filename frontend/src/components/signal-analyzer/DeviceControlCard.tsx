// import { useState, useCallback } from "react";
// import Card from "../ui/Card";
// import AdaptiveInput from "../ui/AdaptiveInput";
// import SidebarItem from "../ui/SidebarItem";
// import { useTheme } from "../../context/ThemeContext";
// import type { TcpListenerHealth } from "../../api/tcpListener";

// type ConnectionStatus = "connected" | "disconnected";

// const TABS = ["Device", "Protocols", "Tools", "Windows", "Settings", "Projects", "Info"] as const;

// const DROPDOWN_ITEMS: Record<string, string[]> = {
//   Protocols: [
//     "Recording", "Classifier", "Digital", "TETRA", "Tetrapol",
//     "DMR", "dPMR", "P25", "P25 Phase 2", "NXDN",
//     "DSTAR", "MPT 1327", "POCSAG", "AM", "FM", "SSB",
//     "C4FM", "Packet Radio", "Hopper", "LoRa",
//     "Aeronautical", "Nautical", "Cellular", "Broadcast",
//   ],
//   Tools: [
//     "DF", "Signal Marker", "Emission Detection", "Device Control",
//     "Channel Scanning", "Task Management", "Alert System",
//   ],
//   Windows: ["Project", "Device", "Time Domain", "Map"],
//   Info: ["About", "License info", "Technical support", "Available Licenses"],
//   Settings: ["Global Configuration", "GNSS Settings", "Server Lock", "Disable All Scanners"],
//   Projects: [
//     "New Project", "Open Project", "Open Recent Project", "Add Project",
//     "Save Project", "Save Project As", "Undo", "Redo",
//   ],
// };

// const DEVICE_SIDEBAR_ITEMS = [
//   "File", "Stream Recording", "Network Stream", "IZT R3000", "IZT R5000", "DDF",
// ];

// export default function DeviceControlCard({
//   tcpListenerHealth,
// }: {
//   tcpListenerHealth: TcpListenerHealth | null;
// }) {
//   const { theme } = useTheme();
//   const [activeTab, setActiveTab] = useState("Device");
//   const [activeDropdown, setActiveDropdown] = useState<string | null>(null);
//   const [activeDeviceItem, setActiveDeviceItem] = useState<string | null>("File");
//   const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>("disconnected");

//   const handleTabClick = useCallback((tabName: string) => {
//     setActiveTab(tabName);
//     const hasDropdown = ["Protocols", "Tools", "Windows", "Info", "Settings", "Projects"];
//     if (hasDropdown.includes(tabName)) {
//       setActiveDropdown((prev) => (prev === tabName.toLowerCase() ? null : tabName.toLowerCase()));
//     } else {
//       setActiveDropdown(null);
//     }
//   }, []);

//   const handleDropdownItemClick = useCallback((item: string) => {
//     console.log(`${item} selected`);
//     setActiveDropdown(null);
//   }, []);

//   const handleDeviceItemClick = useCallback((item: string) => {
//     setActiveDeviceItem(item);
//   }, []);

//   const renderDropdown = (tab: string) => {
//     const key = tab.toLowerCase();
//     const items = DROPDOWN_ITEMS[tab];
//     if (!items || activeDropdown !== key) return null;

//     return (
//       <div
//         style={{
//           position: "absolute",
//           top: "100%",
//           left: 0,
//           backgroundColor: theme.colors.surface,
//           border: `1px solid ${theme.colors.border}`,
//           borderRadius: theme.radius.sm,
//           padding: theme.spacing.xs,
//           marginTop: theme.spacing.xs,
//           zIndex: 10,
//           minWidth: "200px",
//           maxHeight: "300px",
//           overflowY: "auto",
//           boxShadow: `0 2px 8px ${theme.colors.border}50`,
//         }}
//       >
//         {items.map((item) => (
//           <button
//             key={item}
//             type="button"
//             onClick={() => handleDropdownItemClick(item)}
//             style={{
//               display: "block",
//               width: "100%",
//               padding: `${theme.spacing.xs} ${theme.spacing.sm}`,
//               backgroundColor: "transparent",
//               color: theme.colors.textPrimary,
//               border: "none",
//               borderRadius: theme.radius.xs,
//               cursor: "pointer",
//               fontSize: "0.9em",
//               textAlign: "left",
//               transition: "all 0.2s ease",
//               outline: "none",
//             }}
//             onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = theme.colors.primary + "20"; }}
//             onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = "transparent"; }}
//           >
//             {item}
//           </button>
//         ))}
//       </div>
//     );
//   };

//   const renderTabContent = () => {
//     if (activeTab === "Device") {
//       return (
//         <div
//           style={{
//             display: "grid",
//             gridTemplateColumns: "130px 1fr",
//             gap: theme.spacing.md,
//             minHeight: 300,
//             width: "100%",
//           }}
//         >
//           {/* Sidebar */}
//           <div
//             style={{
//               display: "grid",
//               gap: theme.spacing.xs,
//               borderRight: `1px solid ${theme.colors.border}`,
//               paddingRight: theme.spacing.sm,
//               minHeight: 300,
//             }}
//           >
//             {DEVICE_SIDEBAR_ITEMS.map((item) => (
//               <SidebarItem
//                 key={item}
//                 label={item}
//                 isActive={activeDeviceItem === item}
//                 onClick={() => handleDeviceItemClick(item)}
//               />
//             ))}
//           </div>

//           {/* Content */}
//           <div style={{ display: "grid", gap: theme.spacing.sm, alignItems: "end", minHeight: 300 }}>
//             <div style={{ display: "grid", gap: theme.spacing.sm }}>
//               <AdaptiveInput label="Frequency" defaultValue="433.5" />
//               <AdaptiveInput label="Bandwidth" defaultValue="2.0" />
//               <AdaptiveInput label="IP Address" defaultValue="192.168.1.100" />
//               <AdaptiveInput label="Streaming port" defaultValue="8080" />
//             </div>

//             <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap" }}>
//               {/* Device action buttons */}
//               <div style={{ display: "flex", gap: theme.spacing.sm, flexWrap: "wrap" }}>
//                 {[
//                   { label: "Start", color: theme.colors.primary },
//                   { label: "Modify", color: theme.colors.info },
//                   { label: "Stop", color: theme.colors.warning },
//                   { label: "Delete", color: theme.colors.danger },
//                 ].map(({ label, color }) => (
//                   <button
//                     key={label}
//                     type="button"
//                     onClick={() => console.log(`${label} Device clicked`)}
//                     style={{
//                       padding: `${theme.spacing.sm} ${theme.spacing.lg}`,
//                       backgroundColor: color,
//                       color: theme.colors.surface,
//                       border: `1px solid ${color}`,
//                       borderRadius: theme.radius.sm,
//                       cursor: "pointer",
//                       fontSize: "0.9em",
//                       fontWeight: 700,
//                       transition: "all 0.2s ease",
//                       boxShadow: "0 2px 4px rgba(0,0,0,0.1)",
//                     }}
//                     onMouseEnter={(e) => {
//                       e.currentTarget.style.backgroundColor = color + "dd";
//                       e.currentTarget.style.transform = "translateY(-2px)";
//                       e.currentTarget.style.boxShadow = "0 4px 8px rgba(0,0,0,0.2)";
//                     }}
//                     onMouseLeave={(e) => {
//                       e.currentTarget.style.backgroundColor = color;
//                       e.currentTarget.style.transform = "translateY(0)";
//                       e.currentTarget.style.boxShadow = "0 2px 4px rgba(0,0,0,0.1)";
//                     }}
//                   >
//                     {label}
//                   </button>
//                 ))}
//               </div>

//               {/* Connect / Disconnect buttons */}
//               <div style={{ display: "flex", gap: theme.spacing.sm, flexWrap: "wrap" }}>
//                 {[
//                   {
//                     label: "Connect",
//                     disabled: connectionStatus === "connected",
//                     activeColor: theme.colors.primary,
//                     onClick: () => setConnectionStatus("connected"),
//                   },
//                   {
//                     label: "Disconnect",
//                     disabled: connectionStatus === "disconnected",
//                     activeColor: theme.colors.danger,
//                     onClick: () => setConnectionStatus("disconnected"),
//                   },
//                 ].map(({ label, disabled, activeColor, onClick }) => (
//                   <button
//                     key={label}
//                     type="button"
//                     onClick={onClick}
//                     disabled={disabled}
//                     style={{
//                       padding: `${theme.spacing.sm} ${theme.spacing.lg}`,
//                       backgroundColor: disabled ? theme.colors.surfaceAlt : activeColor,
//                       color: disabled ? theme.colors.textSecondary : theme.colors.surface,
//                       border: `1px solid ${disabled ? theme.colors.border : activeColor}`,
//                       borderRadius: theme.radius.sm,
//                       cursor: disabled ? "not-allowed" : "pointer",
//                       fontSize: "0.9em",
//                       fontWeight: 700,
//                       transition: "all 0.2s ease",
//                       boxShadow: disabled ? "none" : "0 2px 4px rgba(0,0,0,0.1)",
//                     }}
//                     onMouseEnter={(e) => {
//                       if (!disabled) {
//                         e.currentTarget.style.backgroundColor = activeColor + "dd";
//                         e.currentTarget.style.transform = "translateY(-2px)";
//                         e.currentTarget.style.boxShadow = "0 4px 8px rgba(0,0,0,0.2)";
//                       }
//                     }}
//                     onMouseLeave={(e) => {
//                       if (!disabled) {
//                         e.currentTarget.style.backgroundColor = activeColor;
//                         e.currentTarget.style.transform = "translateY(0)";
//                         e.currentTarget.style.boxShadow = "0 2px 4px rgba(0,0,0,0.1)";
//                       }
//                     }}
//                   >
//                     {label}
//                   </button>
//                 ))}
//               </div>
//             </div>
//           </div>
//         </div>
//       );
//     }

//     const contentMap: Record<string, { title: string; description: string }> = {
//       Protocols: {
//         title: "Protocol Configuration",
//         description: "Configure and manage communication protocols including TETRA, DMR, P25, NXDN, and more. Select protocols from the dropdown menu above to access specific settings.",
//       },
//       Tools: {
//         title: "Analysis Tools",
//         description: "Access specialized tools for signal analysis, direction finding, emission detection, and device control. Select a tool from the dropdown menu above.",
//       },
//       Windows: {
//         title: "Window Management",
//         description: "Manage and organize different analysis windows including Project, Device, Time Domain, and Map views. Select a window type from the dropdown menu above.",
//       },
//       Settings: {
//         title: "System Settings",
//         description: "Configure global system settings, GNSS parameters, server locks, and scanner configurations. Select a setting category from the dropdown menu above.",
//       },
//       Projects: {
//         title: "Project Management",
//         description: "Create, open, save, and manage analysis projects. Use the dropdown menu above to access project operations like New Project, Open Project, Save Project, etc.",
//       },
//       Info: {
//         title: "Information & Support",
//         description: "Access system information, licensing details, technical support contacts.",
//       },
//     };

//     const content = contentMap[activeTab];

//     return (
//       <div
//         style={{
//           padding: theme.spacing.lg,
//           color: theme.colors.textSecondary,
//           minHeight: 300,
//           display: "flex",
//           flexDirection: "column",
//           width: "100%",
//         }}
//       >
//         <div style={{ fontSize: "1.2em", fontWeight: 600, marginBottom: theme.spacing.md, color: theme.colors.primary }}>
//           {content?.title ?? activeTab}
//         </div>
//         <div style={{ fontSize: "0.9em", opacity: 0.8, lineHeight: 1.6 }}>
//           {content?.description ?? `${activeTab} content will be displayed here.`}
//         </div>
//       </div>
//     );
//   };

//   return (
//     <Card>
//       <div style={{ display: "grid", gap: theme.spacing.md, width: "100%", minHeight: 400 }}>
//         {/* Header */}
//         <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
//           <h3 style={{ margin: 0 }}>Device Connection Control</h3>
//           <div style={{ display: "flex", gap: 10, alignItems: "center", color: theme.colors.textSecondary }}>
//             <span>TCP Listener:</span>
//             <strong style={{ color: theme.colors.textPrimary }}>
//               {tcpListenerHealth?.running ? "RUNNING" : "STOPPED"}
//             </strong>
//           </div>
//         </div>

//         {/* Tabs */}
//         <div
//           style={{
//             display: "flex",
//             gap: theme.spacing.xs,
//             borderBottom: `1px solid ${theme.colors.border}`,
//             paddingBottom: theme.spacing.xs,
//             flexWrap: "wrap",
//             position: "relative",
//           }}
//         >
//           {TABS.map((tab) => (
//             <div key={tab} style={{ position: "relative" }}>
//               <button
//                 type="button"
//                 onClick={() => handleTabClick(tab)}
//                 style={{
//                   padding: `${theme.spacing.xs} ${theme.spacing.sm}`,
//                   backgroundColor: activeTab === tab ? theme.colors.primary : "transparent",
//                   color: activeTab === tab ? theme.colors.surface : theme.colors.textSecondary,
//                   border: activeTab === tab ? `1px solid ${theme.colors.primary}` : "1px solid transparent",
//                   borderRadius: theme.radius.sm,
//                   cursor: "pointer",
//                   fontSize: "0.9em",
//                   transition: "all 0.2s ease",
//                   outline: "none",
//                 }}
//               >
//                 {tab}
//               </button>
//               {renderDropdown(tab)}
//             </div>
//           ))}
//         </div>

//         {/* Tab Content */}
//         {renderTabContent()}
//       </div>
//     </Card>
//   );
// }