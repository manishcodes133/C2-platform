import React, { useState, useEffect } from "react";
import { DFProvider, useDFContext } from "./context/DFContext";
// import DFDevicePanel, { DF_REMOTES } from "./components/DFDevicePanel";
import DFDevicePanel from "./components/DFDevicePanel";
// import MapView from "./components/MapView";  --old map
import SpectrumChart from "./components/SpectrumChart";
import WaterfallChart from "./components/WaterfallChart";
import FrequencyTable from "./components/FrequencyTable";
import { useTheme } from "../../context/ThemeContext";
import MapView from "../../components/MapView";
 
function iframeGridStyle(count: number): React.CSSProperties {
  if (count === 1)
    return {
      display: "grid",
      gridTemplateColumns: "1fr",
      gridTemplateRows: "1fr",
      gap: 4,
      height: "100%",
    };
 
  if (count === 2)
    return {
      display: "grid",
      gridTemplateColumns: "1fr 1fr",
      gridTemplateRows: "1fr",
      gap: 4,
      height: "100%",
    };
 
  return {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gridTemplateRows: "1fr 1fr",
    gap: 4,
    height: "100%",
  };
}
 
//Df Remote Device
const DF_REMOTES = [
  {
    id: "df1",
    label: "DF1",
    location: "Bangalore",
    clientId: "MQBjAHBvc3RncmVzcWw=",
  },
  {
    id: "df2",
    label: "DF2",
    location: "Delhi",
    clientId: "MQBjAHBvc3RncmVzcWw=",
  },
  {
    id: "df3",
    label: "DF3",
    location: "Border",
    clientId: "MQBjAHBvc3RncmVzcWw=",
  },
];
 
 
function RemotePanel({
  activeDFs,
  onClose,
  isFullScreen,
  setIsFullScreen,
}: {
  activeDFs: string[];
  onClose: (id: string) => void;
  isFullScreen: boolean;
  setIsFullScreen: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  const { theme } = useTheme();
  const colors = theme.colors;
 
  const BG = colors.background;
  const CARD = colors.surface;
  const BORDER = colors.border;
  const CYAN = colors.primary;
 
  // const systems = DF_REMOTES.filter((s) => activeDFs.includes(s.id));
 
  const systems = DF_REMOTES.filter((s: any) =>
  activeDFs.includes(s.id)
);
 
  return (
    <div
      style={{
        position: isFullScreen ? "fixed" : "relative",
        top: isFullScreen ? 0 : undefined,
        left: isFullScreen ? 0 : undefined,
        width: "100%",
        height: isFullScreen ? "100vh" : "100%",
        minHeight: 0,
        zIndex: isFullScreen ? 9999 : "auto",
        background: BG,
        borderRadius: isFullScreen ? 0 : 10,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* HEADER */}
      <div
        style={{
          padding: "8px 14px",
          borderBottom: `1px solid ${BORDER}`,
          background: "rgba(0,229,255,0.04)",
          display: "flex",
          alignItems: "center",
          gap: 8,
        }}
      >
        <span style={{ fontSize: 11, fontWeight: 600, color: CYAN }}>
          DF REMOTE VIEW
        </span>
 
        <div style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
          {systems.map((sys) => (
            <button
              key={sys.id}
              onClick={() => onClose(sys.id)}
              style={{
                padding: "2px 9px",
                borderRadius: 4,
                border: `1px solid ${BORDER}`,
                background: CARD,
                color: CYAN,
                fontSize: 10,
                cursor: "pointer",
              }}
            >
              {sys.label} ×
            </button>
          ))}
 
          <button
            onClick={() => setIsFullScreen((p) => !p)}
            style={{
              padding: "3px 10px",
              borderRadius: 6,
              border: `1px solid ${BORDER}`,
              background: CARD,
              color: CYAN,
              fontSize: 10,
              cursor: "pointer",
            }}
          >
            {isFullScreen ? "Exit" : "Fullscreen"}
          </button>
        </div>
      </div>
 
      {/* GRID */}
      <div
        style={{
          flex: 1,
          padding: 6,
          ...iframeGridStyle(systems.length),
        }}
      >
        {systems.map((sys) => (
          <div
            key={sys.id}
            style={{
              border: `1px solid ${BORDER}`,
              borderRadius: 6,
              overflow: "hidden",
            }}
          >
            <iframe
              src={`http://localhost:8080/guacamole/#/client/${sys.clientId}`}
              style={{ width: "100%", height: "100%", border: "none" }}
              title={sys.label}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
 
function Dashboard() {
  const { filteredRecords, systemIds, selectedSystems, wsStatus } =
    useDFContext();
 
  const { theme, mode } = useTheme();
  const colors = theme.colors;
 
  const BG = colors.background;
  const CARD = colors.surface;
  const BORDER = colors.border;
  const CYAN = colors.primary;
  const MUTED = colors.textMuted;
 
  const [activeDFs, setActiveDFs] = useState<string[]>([]);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [showHint, setShowHint] = useState(false);
 
  useEffect(() => {
    if (isFullScreen) {
      setShowHint(true);
      const t = setTimeout(() => setShowHint(false), 2500);
      return () => clearTimeout(t);
    }
  }, [isFullScreen]);
 
useEffect(() => {
  const handleEsc = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      setIsFullScreen(false);
      setActiveDFs([]); //
    }
  };
 
  window.addEventListener("keydown", handleEsc, true); //
 
  return () => {
    window.removeEventListener("keydown", handleEsc, true);
  };
}, []);
 
 
  useEffect(() => {
  const handleClick = () => {
    window.focus();
  };
 
  document.addEventListener("click", handleClick);
  return () => document.removeEventListener("click", handleClick);
}, []);
 
useEffect(() => {
  if (activeDFs.length === 0) {
    setIsFullScreen(false);
  }
}, [activeDFs]);



 
//  const toggleDF = (id: string) =>
//   setActiveDFs((prev) => {
//     const isAdding = !prev.includes(id);
 
//     if (isAdding) {
//       setIsFullScreen(true); // AUTO fullscreen
//       return [...prev, id];
//     } else {
//       const updated = prev.filter((x) => x !== id);
//       if (updated.length === 0) setIsFullScreen(false);
//       return updated;
//     }
//   });
 
  
   const toggleDF = (id: string) =>
    setActiveDFs((p) =>
      p.includes(id) ? p.filter((x) => x !== id) : [...p, id]
    );


const closeDF = (id: string) =>
    setActiveDFs((p) => p.filter((x) => x !== id));
 
  const activeIds =
    selectedSystems.length > 0 ? selectedSystems : systemIds;
 
  const wsColor =
    wsStatus === "live"
      ? "#4ade80"
      : wsStatus === "connecting"
      ? "#fbbf24"
      : "#f87171";
 
  const showRemote = activeDFs.length > 0;
 
  return (
  <div
    style={
      isFullScreen
        ? {
            position: "fixed",
            inset: 0,
            background: BG,
            zIndex: 9999,
          }
        : {
            // background: BG,
            // display: "flex",
            // flexDirection: "column",
            // height: "100%",
            // padding: 14,
            // gap: 12,
            background: BG,
            display: "flex",
            flexDirection: "column",
            height: "calc(100vh - 28px)",
            padding: 14,
            gap: 12,
            minHeight: 0,
          }
    }
  >
    {/* ================= FULLSCREEN MODE ================= */}
    {isFullScreen ? (
      <>
        {/* ESC HINT */}
        {showHint && (
          <div
            style={{
              position: "fixed",
              top: 20,
              left: "50%",
              transform: "translateX(-50%)",
              background: "rgba(0,0,0,0.75)",
              color: "#fff",
              padding: "8px 14px",
              borderRadius: 6,
              fontSize: 13,
              zIndex: 10000,
            }}
          >
            Press Esc to exit full screen
          </div>
        )}
 
        {/* FULLSCREEN REMOTE ONLY */}
        <RemotePanel
          activeDFs={activeDFs}
          onClose={closeDF}
          isFullScreen={true}
          setIsFullScreen={setIsFullScreen}
        />
      </>
    ) : (
      <>
        {/* ================= HEADER ================= */}
        {/* <div
          style={{
            display: "flex",
            alignItems: "center",
            padding: 12,
            background: CARD,
            border: `1px solid ${BORDER}`,
            borderRadius: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div
              style={{
                width: 8,
                height: 8,
                borderRadius: "50%",
                background: wsColor,
                boxShadow: `0 0 8px ${wsColor}`,
              }}
            />
            <span
              style={{
                fontSize: 13,
                fontWeight: 700,
                color: CYAN,
                letterSpacing: "1px",
              }}
            >
              DF INTELLIGENCE
            </span>
            <span style={{ fontSize: 11, color: MUTED }}>
              DIRECTION FINDER COMMAND CENTER
            </span>
          </div>
 
          <div
            style={{
              display: "flex",
              gap: 20,
              marginLeft: "auto",
              flexWrap: "wrap",
            }}
          >
            {[
              { label: "SYSTEMS", value: systemIds.length, color: CYAN },
              { label: "SELECTED", value: activeIds.length, color: "#4ade80" },
              {
                label: "RECORDS",
                value: filteredRecords.length,
                color: "#fbbf24",
              },
            ].map((item) => (
              <div key={item.label} style={{ textAlign: "center" }}>
                <div
                  style={{
                    fontSize: 20,
                    fontWeight: 700,
                    color: item.color,
                  }}
                >
                  {item.value}
                </div>
                <div style={{ fontSize: 10, color: MUTED }}>
                  {item.label}
                </div>
              </div>
            ))}
          </div>
 
          <div
            style={{
              padding: "5px 14px",
              borderRadius: 20,
              background: `${wsColor}15`,
              border: `1px solid ${wsColor}40`,
              fontSize: 11,
              color: wsColor,
            }}
          >
            WS: {wsStatus.toUpperCase()}
          </div>
        </div> */}
 
        {/* ================= MAIN GRID ================= */}
        <div
          // style={{
          //   flex: 1,
          //   display: "grid",
          //   gridTemplateColumns: "220px 1fr 300px",
          //   gap: 12,
          // }}
          style={{
          flex: 1,
          display: "grid",
          gridTemplateColumns: "220px minmax(0,1fr) 300px",
          gap: 12,
          minHeight: 0,
          overflow: "hidden",
        }}
        >
          {/* LEFT PANEL */}
          <DFDevicePanel
            activeDFs={activeDFs}
            onToggleDF={toggleDF}
          />
 
          {/* CENTER */}
          <div
            style={{
              background: CARD,
              border: `1px solid ${BORDER}`,
              borderRadius: 10,
              overflow: "hidden",
              display: "flex",
              minHeight: 0,
            }}
          >
            {showRemote ? (
              <RemotePanel
                activeDFs={activeDFs}
                onClose={closeDF}
                isFullScreen={true}
                setIsFullScreen={setIsFullScreen}
              />
            ) : (
              // <DFProvider>
              <MapView />
              //  </DFProvider>
            )}
          </div>
          

 
          {/* RIGHT PANEL */}
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <SpectrumChart />
            <WaterfallChart />
          </div>
        </div>
 
        {/* BOTTOM */}
        <FrequencyTable />
      </>
    )}
  </div>
);
}
 
export default function DFIntelligencePage() {
  return (
    <DFProvider>
      <Dashboard />
    </DFProvider>
  );
}