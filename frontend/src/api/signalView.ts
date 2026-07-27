import api from "./axios";

export interface LaunchStatusResponse {
  success: boolean;
  status: "already_running" | "launched" | "failed";
  message?: string;
}

export const launchDecodio = () =>
  api.post<LaunchStatusResponse>("/signal-view/launch");
