import { useEffect, useState } from "react";
import { Circle, Download, Square } from "lucide-react";
import api from "../../../api/axios";
import { getApiBaseUrl } from "../../../api/endpoints";
import { useTheme } from "../../../context/ThemeContext";

type Recording = { id: string; stream_id: string; frequency_hz: number; mode: string; started_at: string; status: string; duration_ms: number; error: string | null; can_stop: boolean };
export default function CarrierRecordings({streamId, signalId, disabled}: {streamId?: string | number | null; signalId?: string | number | null; disabled: boolean}) {
  const {theme} = useTheme();
  const [records, setRecords] = useState<Recording[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    let current = true;
    setRecords([]); setError(null); setLoadError(null);
    const load = async () => {
      if (streamId == null && signalId == null) return;
      try {
        const path = signalId != null ? `/decodio/recordings?signal_id=${encodeURIComponent(signalId)}` : `/decodio/streams/${encodeURIComponent(streamId!)}/recordings`;
        const response = await api.get<Recording[]>(path);
        if (current) {setRecords(response.data); setLoadError(null);}
      } catch { if (current) setLoadError("Unable to load saved recordings. Retrying."); }
    };
    void load(); const refresh = window.setInterval(() => void load(), 3000);
    return () => {current = false; window.clearInterval(refresh);};
  }, [streamId, signalId, reload]);
  useEffect(() => { const clock = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(clock); }, []);
  const perform = async (path: string) => {
    setBusy(true); setError(null);
    try {await api.post(path, {}); setReload(value => value + 1);}
    catch (failure: any) {setError(typeof failure?.response?.data?.detail === "string" ? failure.response.data.detail : "Recording action failed. Retry.");}
    finally {setBusy(false);}
  };
  const active = records.some(record => record.status === "recording");
  return <section aria-label="Audio recordings for selected carrier" style={{display:"grid",gap:8,borderTop:`1px solid ${theme.colors.border}`,paddingTop:10}}>
    <strong>SAVED AUDIO</strong>
    <button type="button" disabled={disabled || streamId == null || busy || active} onClick={() => void perform(`/decodio/streams/${encodeURIComponent(streamId!)}/recordings`)} style={{display:"inline-flex",alignItems:"center",gap:6,justifySelf:"start"}}><Circle size={14} color="red" /> Record selected carrier</button>
    <small style={{color:theme.colors.textSecondary}}>WAV recordings save on the server and stay linked to this carrier. Recording continues when hidden and stops automatically after 5 minutes.</small>
    {!records.length && <small>{streamId == null && signalId == null ? "Select a row to view recordings." : "No saved recordings for this row."}</small>}
    {records.map(record => {
      const duration = record.status === "recording" ? Math.min(300, Math.max(0, (now - Date.parse(record.started_at)) / 1000)) : record.duration_ms / 1000;
      const url = `${getApiBaseUrl()}/decodio/recordings/${record.id}/audio`;
      return <div key={record.id} style={{display:"grid",gap:6,padding:8,border:`1px solid ${theme.colors.border}`,borderRadius:6}}>
        <div style={{fontSize:12}}>{new Date(record.started_at).toLocaleString()}<br />{(record.frequency_hz / 1e6).toFixed(3)} MHz · {record.mode} · {duration.toFixed(1)}s · {record.status}</div>
        {record.status === "recording" && record.can_stop && <button type="button" disabled={busy} onClick={() => void perform(`/decodio/recordings/${record.id}/stop`)} style={{display:"inline-flex",alignItems:"center",gap:6,justifySelf:"start"}}><Square size={14} /> Stop and save</button>}
        {["saved","partial"].includes(record.status) && <><audio controls preload="none" src={url} style={{width:"100%"}} /><a href={`${url}?download=true`} style={{display:"inline-flex",alignItems:"center",gap:6}}><Download size={14} /> Download WAV</a></>}
        {record.error && <small role="status" style={{color:theme.colors.warning}}>{record.error}</small>}
      </div>;
    })}
    {(error || loadError) && <div role="alert" style={{color:theme.colors.danger}}>{error || loadError}</div>}
  </section>;
}
