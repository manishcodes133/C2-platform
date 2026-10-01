import { useLocation } from "react-router-dom";
import { useAuth } from "../../../context/AuthContext";
import { useMapPopupSync } from "../hooks/useMapPopupSync";
import MapPopupPanel from "./MapPopupPanel";

const KEYFRAMES = `
@keyframes mapPopupPulse { 0% { transform: scale(.4); opacity: .7; } 100% { transform: scale(1.3); opacity: 0; } }
@keyframes mapPopupSpin { to { transform: rotate(360deg); } }
`;

function ActiveHost() {
  useMapPopupSync();
  return (
    <>
      <style>{KEYFRAMES}</style>
      <MapPopupPanel />
    </>
  );
}

/**
 * Mounted once at the app root. Runs the pop-up sync and renders the alert
 * panel for any logged-in user, on every page that has the normal app layout
 * (wallboard /screen/* routes are left alone).
 */
export default function MapPopupHost() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  if (!user || pathname.startsWith("/screen") || pathname.startsWith("/login")) return null;
  return <ActiveHost />;
}
