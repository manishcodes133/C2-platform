import { getApiBaseUrl } from "./endpoints";
import axios from "axios";
import toast from "react-hot-toast";

const resolveApiBaseUrl = () => {
  const configuredBaseUrl = (import.meta as any).env?.VITE_API_BASE_URL as string | undefined;
  if (configuredBaseUrl && configuredBaseUrl.trim().length > 0) {
    return configuredBaseUrl;
  }

  if (typeof window !== "undefined") {
    return getApiBaseUrl();
  }

  return getApiBaseUrl();
};

const api = axios.create({
  baseURL: resolveApiBaseUrl(),
  withCredentials: true,
});

api.interceptors.request.use((config) => {
  const csrf = document.cookie.split("; ").find(value => value.startsWith("csrf_token="))?.split("=")[1];
  if (csrf) config.headers.set("X-CSRF-Token", decodeURIComponent(csrf));
  return config;
});

let _redirectingToLogin = false;

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error?.response?.data?.detail?.code === 'AGREEMENT_REQUIRED') {
      window.dispatchEvent(new Event('agreement-required'));
    }
    if (String(error?.response?.data?.code || "").startsWith("LICENSE_")) {
      toast.error(error.response.data.detail || "License access denied", { id: "license-error" });
      if (!String(error.config?.url || "").startsWith("/licensing/")) window.dispatchEvent(new Event("license-denied"));
    }
    if (
      error?.response?.status === 401 &&
      !_redirectingToLogin &&
      typeof window !== "undefined" &&
      !window.location.pathname.startsWith("/login")
    ) {
      _redirectingToLogin = true;
      window.location.href = "/login";
    }
    return Promise.reject(error);
  }
);

export default api;
