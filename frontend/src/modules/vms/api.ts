import axios from "../../api/axios";

export type VMSCamera = {
  id: string;
  name: string;
  group_id: string;
  group_name: string;
  location: string;
  status: "online" | "offline";
  recording: boolean;
  stream_url: string;
  resolution: string;
  codec: string;
  ptz_capable: boolean;
};

export type VMSEvent = {
  id: string;
  type: string;
  title: string;
  severity: string;
  camera_id: string;
  camera_name: string;
  location: string;
  timestamp: string;
  acknowledged: boolean;
};

export type VMSIncident = {
  id: string;
  severity: string;
  camera_id: string;
  camera_name: string;
  location: string;
  title: string;
  status: string;
  assigned_to: string | null;
  created_at: string;
};

export type VMSDashboard = {
  status: string;
  total_cameras: number;
  cameras_online: number;
  cameras_offline: number;
  recording_active: number;
  recording_servers: { status: string; count: number };
  storage: { total_tb: number; used_tb: number; percent: number };
  incidents_active: number;
  events_unacked: number;
  recent_events: VMSEvent[];
};

export const vmsDashboard = () => axios.get<VMSDashboard>("/api/vms/dashboard");
export const vmsCameras = () => axios.get<VMSCamera[]>("/api/vms/cameras");
export const vmsEvents = (limit = 50) => axios.get<VMSEvent[]>("/api/vms/events", { params: { limit } });
export const vmsIncidents = () => axios.get<VMSIncident[]>("/api/vms/incidents");
export const vmsGroups = () => axios.get<{ id: string; name: string }[]>("/api/vms/groups");
export const vmsHealth = () => axios.get("/api/vms/health");
