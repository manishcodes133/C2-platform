import { getWsBaseUrl } from "../../../api/endpoints";
import { getApiBaseUrl } from "../../../api/endpoints";
/**
 * VMS Diagnostics Page
 * ====================
 * Displays system health and diagnostics for VMS components:
 * - Provider status (i2V, Mock, Milestone)
 * - i2V connection health
 * - MediaMTX streaming health
 * - WebSocket status
 * - Camera counts and status
 */

import { useEffect, useState, useCallback } from "react";
import {
  RefreshCw,
  CheckCircle,
  XCircle,
  AlertTriangle,
} from "lucide-react";
import AppLayout from "../../../components/layout/AppLayout";
import PageContainer from "../../../components/layout/PageContainer";
import { useTheme } from "../../../context/ThemeContext";
import { vmsCameras, vmsProviderStatus, vmsProviderConfig, vmsProviderReset, vmsMediaMTXHealth, vmsMediaMTXPaths } from "../api";

interface DiagnosticResult {
  name: string;
  status: "ok" | "warning" | "error" | "loading";
  message: string;
  details?: Record<string, unknown>;
}

export default function VMSDiagnosticsPage() {
  const { theme } = useTheme();
  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date());
  
  const [providerDiag, setProviderDiag] = useState<DiagnosticResult>({
    name: "VMS Provider",
    status: "loading",
    message: "Checking...",
  });
  
  const [connectionDiag, setConnectionDiag] = useState<DiagnosticResult>({
    name: "i2V Connection",
    status: "loading",
    message: "Checking...",
  });
  
  const [camerasDiag, setCamerasDiag] = useState<DiagnosticResult>({
    name: "Camera Discovery",
    status: "loading",
    message: "Checking...",
  });
  
  const [mediamtxDiag, setMediamtxDiag] = useState<DiagnosticResult>({
    name: "MediaMTX Streaming",
    status: "loading",
    message: "Checking...",
  });
  
  const [websocketDiag, setWebsocketDiag] = useState<DiagnosticResult>({
    name: "WebSocket Events",
    status: "loading",
    message: "Checking...",
  });
  
  const [providerConfig, setProviderConfig] = useState<any>(null);
  const [resetting, setResetting] = useState(false);

  const handleResetProvider = async () => {
    setResetting(true);
    try {
      await vmsProviderReset();
      // Re-run diagnostics after reset
      await runDiagnostics();
    } catch (err) {
      console.error("Failed to reset provider:", err);
    } finally {
      setResetting(false);
    }
  };

  const runDiagnostics = useCallback(async () => {
    setLoading(true);
    
    // Fetch provider status (new endpoint)
    try {
      const providerRes = await vmsProviderStatus();
      const data = providerRes.data;
      
      const isI2V = data.active_provider === "i2v";
      const isMock = data.active_provider === "mock";
      const isConnected = data.connected === true;
      
      setProviderDiag({
        name: "VMS Provider",
        status: isConnected ? "ok" : data.initialization_error ? "error" : "warning",
        message: data.initialization_error 
          ? `FAILED: ${data.initialization_error}`
          : isI2V 
            ? `i2V Provider Active${isConnected ? ` (${data.camera_count} cameras)` : ""}`
            : isMock 
              ? "⚠️ MockProvider Active (development mode)"
              : `Provider: ${data.active_provider || "NOT INITIALIZED"}`,
        details: {
          configured_provider: data.configured_provider,
          env_var_raw: data.env_var_raw,
          active_provider: data.active_provider,
          provider_class: data.provider_class,
          initialized: data.initialized,
          initialization_error: data.initialization_error,
          connected: data.connected,
          camera_count: data.camera_count,
          sample_cameras: data.sample_cameras,
          provider_details: data.provider_details,
        },
      });
      
      // Set connection diagnostic based on provider status
      if (data.active_provider === "i2v") {
        setConnectionDiag({
          name: "i2V Connection",
          status: isConnected ? "ok" : "error",
          message: isConnected 
            ? `Connected to i2V at ${data.provider_details?.https_url || data.provider_details?.base_url}`
            : data.connection_error || "Connection failed",
          details: isConnected ? {
            url: data.provider_details?.https_url || data.provider_details?.base_url,
            rtsp: `${data.provider_details?.rtsp_host}:${data.provider_details?.rtsp_port}`,
            cameras: data.camera_count,
          } : {
            error: data.connection_error,
            url: data.provider_details?.https_url,
          },
        });
      } else {
        setConnectionDiag({
          name: "i2V Connection",
          status: "warning",
          message: `Provider is ${data.active_provider || 'not set'}, not i2V`,
          details: {
            hint: "Set VMS_PROVIDER=i2v in backend/.env",
            current_provider: data.active_provider,
          },
        });
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "Unknown error";
      setProviderDiag({
        name: "VMS Provider",
        status: "error",
        message: `Failed to check provider: ${errMsg}`,
      });
      setConnectionDiag({
        name: "i2V Connection",
        status: "error",
        message: `Provider check failed: ${errMsg}`,
      });
    }
    
    // Fetch provider config
    try {
      const configRes = await vmsProviderConfig();
      setProviderConfig(configRes.data);
    } catch (err) {
      console.error("Failed to fetch provider config:", err);
    }
    
    // Test camera discovery
    try {
      const res = await vmsCameras();
      const cameras = res.data || [];
      const online = cameras.filter((c: any) => c.status === "online").length;
      const ptz = cameras.filter((c: any) => c.is_ptz).length;
      
      setCamerasDiag({
        name: "Camera Discovery",
        status: cameras.length > 0 ? "ok" : "warning",
        message: cameras.length > 0 
          ? `Found ${cameras.length} cameras (${online} online, ${ptz} PTZ)`
          : "No cameras found",
        details: {
          total: cameras.length,
          online,
          offline: cameras.length - online,
          ptz,
          cameraNames: cameras.slice(0, 5).map((c: any) => c.name),
        },
      });
    } catch (err) {
      setCamerasDiag({
        name: "Camera Discovery",
        status: "error",
        message: "Failed to fetch cameras",
      });
    }
    
    // Test MediaMTX
    try {
      const healthRes = await vmsMediaMTXHealth();
      const pathsRes = await vmsMediaMTXPaths();
      const health = healthRes.data;
      const paths = pathsRes.data;
      
      if (health.status === "disabled") {
        setMediamtxDiag({
          name: "MediaMTX Streaming",
          status: "warning",
          message: "MediaMTX is disabled in configuration",
          details: { enabled: false },
        });
      } else if (health.status === "healthy") {
        setMediamtxDiag({
          name: "MediaMTX Streaming",
          status: "ok",
          message: `MediaMTX healthy (${paths.total} paths, ${paths.ready} ready, ${health.total_readers || 0} readers)`,
          details: {
            api_url: health.api_url,
            webrtc_url: health.webrtc_url,
            total_paths: paths.total,
            ready_paths: paths.ready,
            total_readers: health.total_readers,
            paths: paths.paths.slice(0, 5).map(p => ({
              name: p.name,
              ready: p.ready,
              readers: p.readers,
            })),
          },
        });
      } else {
        setMediamtxDiag({
          name: "MediaMTX Streaming",
          status: "error",
          message: health.error || "MediaMTX connection failed",
          details: health,
        });
      }
    } catch (err) {
      setMediamtxDiag({
        name: "MediaMTX Streaming",
        status: "warning",
        message: "MediaMTX not available (run: docker compose -f docker/docker-compose.mediamtx.yml up -d)",
        details: {
          hint: "Ensure MediaMTX container is running",
        },
      });
    }
    
    // Test WebSocket
    try {
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${getWsBaseUrl()}/api/vms/ws/events`;
      
      const ws = new WebSocket(wsUrl);
      
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => {
          ws.close();
          reject(new Error("WebSocket connection timeout"));
        }, 5000);
        
        ws.onopen = () => {
          clearTimeout(timeout);
          ws.close();
          resolve();
        };
        
        ws.onerror = () => {
          clearTimeout(timeout);
          reject(new Error("WebSocket connection failed"));
        };
      });
      
      setWebsocketDiag({
        name: "WebSocket Events",
        status: "ok",
        message: `WebSocket endpoint available at ${wsUrl}`,
        details: { url: wsUrl },
      });
    } catch (err) {
      setWebsocketDiag({
        name: "WebSocket Events",
        status: "warning",
        message: "WebSocket not available (ensure Vite proxy is configured)",
        details: {
          hint: "Add proxy config to vite.config.ts: proxy: { '/api': { target: getApiBaseUrl(), ws: true } }",
        },
      });
    }
    
    setLoading(false);
    setLastRefresh(new Date());
  }, []);

  useEffect(() => {
    runDiagnostics();
  }, [runDiagnostics]);

  const diagnostics = [providerDiag, connectionDiag, camerasDiag, mediamtxDiag, websocketDiag];
  
  const overallStatus = diagnostics.every(d => d.status === "ok")
    ? "healthy"
    : diagnostics.some(d => d.status === "error")
    ? "error"
    : "warning";

  return (
    <AppLayout>
      <PageContainer title="VMS Diagnostics">
        <div style={{ maxWidth: 900, margin: "0 auto", padding: 20 }}>
          {/* Header */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 24,
            }}
          >
            <div>
              <h1 style={{ fontSize: 24, fontWeight: 700, color: theme.colors.textPrimary, margin: 0 }}>
                VMS System Diagnostics
              </h1>
              <p style={{ fontSize: 13, color: theme.colors.textMuted, margin: "4px 0 0" }}>
                Last checked: {lastRefresh.toLocaleTimeString()}
              </p>
            </div>
            
            <button
              onClick={runDiagnostics}
              disabled={loading}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "10px 20px",
                borderRadius: 8,
                background: "rgba(0,229,255,0.15)",
                border: "1px solid #00E5FF",
                color: "#00E5FF",
                fontSize: 13,
                fontWeight: 600,
                cursor: loading ? "wait" : "pointer",
                opacity: loading ? 0.6 : 1,
              }}
            >
              <RefreshCw size={16} style={loading ? { animation: "spin 1s linear infinite" } : {}} />
              {loading ? "Checking..." : "Run Diagnostics"}
            </button>
          </div>

          {/* Overall Status */}
          <div
            style={{
              background: theme.colors.surface,
              border: `1px solid ${theme.colors.border}`,
              borderRadius: 12,
              padding: 20,
              marginBottom: 20,
              display: "flex",
              alignItems: "center",
              gap: 16,
            }}
          >
            {overallStatus === "healthy" ? (
              <CheckCircle size={48} color="#00FF9C" />
            ) : overallStatus === "error" ? (
              <XCircle size={48} color="#FF3B3B" />
            ) : (
              <AlertTriangle size={48} color="#FFB020" />
            )}
            <div>
              <div style={{ fontSize: 20, fontWeight: 700, color: theme.colors.textPrimary }}>
                {overallStatus === "healthy"
                  ? "All Systems Operational"
                  : overallStatus === "error"
                  ? "System Issues Detected"
                  : "Some Warnings"}
              </div>
              <div style={{ fontSize: 13, color: theme.colors.textMuted }}>
                {diagnostics.filter(d => d.status === "ok").length} of {diagnostics.length} checks passed
              </div>
            </div>
          </div>

          {/* Provider Status Card */}
          {providerConfig && (
            <div
              style={{
                background: theme.colors.surface,
                border: `1px solid ${providerConfig.provider === "i2v" ? "#00E5FF" : "#FFB020"}`,
                borderRadius: 12,
                padding: 20,
                marginBottom: 20,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 }}>
                <div>
                  <h3 style={{ fontSize: 16, fontWeight: 700, color: theme.colors.textPrimary, margin: 0 }}>
                    Active Provider: <span style={{ color: providerConfig.provider === "i2v" ? "#00E5FF" : "#FFB020" }}>
                      {providerConfig.provider?.toUpperCase() || "NOT SET"}
                    </span>
                  </h3>
                  <p style={{ fontSize: 12, color: theme.colors.textMuted, margin: "4px 0 0" }}>
                    {providerConfig.provider === "mock" && "⚠️ Using mock data - set VMS_PROVIDER=i2v for production"}
                    {providerConfig.provider === "i2v" && `Connected to ${providerConfig.i2v.base_url}`}
                  </p>
                </div>
                <button
                  onClick={handleResetProvider}
                  disabled={resetting}
                  style={{
                    padding: "8px 16px",
                    borderRadius: 6,
                    background: "rgba(255,59,59,0.15)",
                    border: "1px solid #FF3B3B",
                    color: "#FF3B3B",
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: resetting ? "wait" : "pointer",
                    opacity: resetting ? 0.6 : 1,
                  }}
                >
                  {resetting ? "Resetting..." : "Reset Provider"}
                </button>
              </div>
              
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                <div>
                  <div style={{ fontSize: 11, color: theme.colors.textMuted, marginBottom: 4 }}>i2V Configuration</div>
                  <div style={{ fontSize: 12, color: theme.colors.textSecondary, fontFamily: "monospace" }}>
                    <div>HTTPS: {providerConfig.i2v.https_url}</div>
                    <div>HTTP: {providerConfig.i2v.http_url}</div>
                    <div>RTSP: {providerConfig.i2v.rtsp_host}:{providerConfig.i2v.rtsp_port}</div>
                    <div>User: {providerConfig.i2v.username}</div>
                    <div>Password: {providerConfig.i2v.password_set ? "***" : "(not set)"}</div>
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: theme.colors.textMuted, marginBottom: 4 }}>MediaMTX Configuration</div>
                  <div style={{ fontSize: 12, color: theme.colors.textSecondary, fontFamily: "monospace" }}>
                    <div>API: {providerConfig.mediamtx.api_url}</div>
                    <div>WebRTC: {providerConfig.mediamtx.webrtc_url}</div>
                    <div>Enabled: {providerConfig.mediamtx.enabled ? "Yes" : "No"}</div>
                  </div>
                </div>
              </div>
              
              {providerConfig.validation && (providerConfig.validation.errors.length > 0 || providerConfig.validation.warnings.length > 0) && (
                <div style={{ marginTop: 16, padding: 12, background: theme.colors.background, borderRadius: 6 }}>
                  {providerConfig.validation.errors.map((err: string, i: number) => (
                    <div key={`err-${i}`} style={{ fontSize: 12, color: "#FF3B3B", marginBottom: 4 }}>
                      ❌ {err}
                    </div>
                  ))}
                  {providerConfig.validation.warnings.map((warn: string, i: number) => (
                    <div key={`warn-${i}`} style={{ fontSize: 12, color: "#FFB020", marginBottom: 4 }}>
                      ⚠️ {warn}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Individual Diagnostics */}
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {diagnostics.map((diag, idx) => (
              <DiagnosticCard key={idx} diagnostic={diag} theme={theme} />
            ))}
          </div>

          {/* Configuration Help */}
          <div
            style={{
              background: theme.colors.surface,
              border: `1px solid ${theme.colors.border}`,
              borderRadius: 12,
              padding: 20,
              marginTop: 24,
            }}
          >
            <h3 style={{ fontSize: 14, fontWeight: 700, color: theme.colors.textPrimary, margin: "0 0 12px" }}>
              Configuration Reference
            </h3>
            <div style={{ fontSize: 12, color: theme.colors.textMuted, fontFamily: "monospace" }}>
              <p style={{ margin: "0 0 8px" }}><strong>Backend .env:</strong></p>
              <pre style={{ 
                background: theme.colors.background, 
                padding: 12, 
                borderRadius: 6, 
                overflow: "auto",
                margin: "0 0 16px",
              }}>
{`VMS_PROVIDER=i2v
I2V_HTTPS_URL=https://203.190.139.10:9090
I2V_HTTP_URL=http://203.190.139.10:8800
I2V_RTSP_HOST=203.190.139.10
I2V_RTSP_PORT=8801
I2V_USERNAME=admin
I2V_PASSWORD=your_password
I2V_VERIFY_SSL=false`}
              </pre>
              
              <p style={{ margin: "0 0 8px" }}><strong>Start MediaMTX:</strong></p>
              <pre style={{ 
                background: theme.colors.background, 
                padding: 12, 
                borderRadius: 6, 
                overflow: "auto",
                margin: "0 0 16px",
              }}>
{`docker-compose -f docker-compose.mediamtx.yml up -d`}
              </pre>
              
              <p style={{ margin: "0 0 8px" }}><strong>Run Database Migration:</strong></p>
              <pre style={{ 
                background: theme.colors.background, 
                padding: 12, 
                borderRadius: 6, 
                overflow: "auto",
              }}>
{`cd backend && alembic upgrade head`}
              </pre>
            </div>
          </div>
        </div>
        
        <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
      </PageContainer>
    </AppLayout>
  );
}

function DiagnosticCard({ diagnostic, theme }: { diagnostic: DiagnosticResult; theme: any }) {
  const [expanded, setExpanded] = useState(false);
  
  const StatusIcon = () => {
    switch (diagnostic.status) {
      case "ok":
        return <CheckCircle size={20} color="#00FF9C" />;
      case "error":
        return <XCircle size={20} color="#FF3B3B" />;
      case "warning":
        return <AlertTriangle size={20} color="#FFB020" />;
      default:
        return <RefreshCw size={20} color={theme.colors.textMuted} style={{ animation: "spin 1s linear infinite" }} />;
    }
  };
  
  const statusColor = {
    ok: "#00FF9C",
    error: "#FF3B3B",
    warning: "#FFB020",
    loading: theme.colors.textMuted,
  }[diagnostic.status];

  return (
    <div
      style={{
        background: theme.colors.surface,
        border: `1px solid ${statusColor}30`,
        borderRadius: 10,
        overflow: "hidden",
      }}
    >
      <div
        onClick={() => diagnostic.details && setExpanded(!expanded)}
        style={{
          padding: "14px 16px",
          display: "flex",
          alignItems: "center",
          gap: 12,
          cursor: diagnostic.details ? "pointer" : "default",
        }}
      >
        <StatusIcon />
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: theme.colors.textPrimary }}>
            {diagnostic.name}
          </div>
          <div style={{ fontSize: 11, color: theme.colors.textMuted }}>
            {diagnostic.message}
          </div>
        </div>
        {diagnostic.details && (
          <span style={{ fontSize: 10, color: theme.colors.textMuted }}>
            {expanded ? "▲" : "▼"}
          </span>
        )}
      </div>
      
      {expanded && diagnostic.details && (
        <div
          style={{
            padding: "12px 16px",
            borderTop: `1px solid ${theme.colors.border}`,
            background: theme.colors.background,
          }}
        >
          <pre style={{ 
            fontSize: 11, 
            color: theme.colors.textSecondary, 
            margin: 0,
            whiteSpace: "pre-wrap",
            wordBreak: "break-word",
          }}>
            {JSON.stringify(diagnostic.details, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}
