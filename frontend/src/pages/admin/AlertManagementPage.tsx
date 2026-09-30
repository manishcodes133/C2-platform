import React, { useCallback, useEffect, useMemo, useState } from "react";
import AppLayout from "../../components/layout/AppLayout";
import PageContainer from "../../components/layout/PageContainer";
import { useTheme } from "../../context/ThemeContext";
import toast from "react-hot-toast";
import {
  Bell,
  Shield,
  Plus,
  Search,
  Edit2,
  Trash2,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RefreshCw,
  Layers,
  X,
  Info,
} from "lucide-react";
import {
  getAdminModules,
  getAdminSeverities,
  getAdminAlertTypes,
  createAdminAlertType,
  updateAdminAlertType,
  deleteAdminAlertType,
  createAdminSeverity,
  updateAdminSeverity,
  deleteAdminSeverity,
  type ModuleMetadata,
  type AlertSeverity,
  type AlertType,
  type CreateAlertTypeRequest,
  type UpdateAlertTypeRequest,
  type CreateSeverityRequest,
  type UpdateSeverityRequest,
} from "../../api/alertManagement";

const ACCENT = "#11c1ca";

const PRESET_COLORS = [
  "#EF4444", // Red
  "#F97316", // Orange
  "#EAB308", // Yellow
  "#10B981", // Emerald
  "#3B82F6", // Blue
  "#8B5CF6", // Purple
  "#EC4899", // Pink
  "#06B6D4", // Cyan
  "#64748B", // Slate
];

export default function AlertManagementPage() {
  const { theme, mode } = useTheme();
  const isDark = mode === "dark";

  // Active Tab: "types" | "severities"
  const [activeTab, setActiveTab] = useState<"types" | "severities">("types");

  // Data state
  const [modules, setModules] = useState<ModuleMetadata[]>([]);
  const [severities, setSeverities] = useState<AlertSeverity[]>([]);
  const [alertTypes, setAlertTypes] = useState<AlertType[]>([]);

  // Loading & refreshing state
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Filters for Alert Types
  const [selectedModule, setSelectedModule] = useState<string>("ALL");
  const [selectedSeverityFilter, setSelectedSeverityFilter] = useState<string>("ALL");
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("" );

  // Modals state
  const [isTypeModalOpen, setIsTypeModalOpen] = useState(false);
  const [editingType, setEditingType] = useState<AlertType | null>(null);

  const [isSeverityModalOpen, setIsSeverityModalOpen] = useState(false);
  const [editingSeverity, setEditingSeverity] = useState<AlertSeverity | null>(null);

  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState<{
    kind: "type" | "severity";
    id: string;
    name: string;
  } | null>(null);
  const [conflictError, setConflictError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // ── Load All Master Data ───────────────────────────────────────────────────

  const loadAllData = useCallback(async (showToast = false) => {
    try {
      if (showToast) setIsRefreshing(true);
      const [modulesRes, severitiesRes, typesRes] = await Promise.all([
        getAdminModules(),
        getAdminSeverities(true),
        getAdminAlertTypes({ include_inactive: true }),
      ]);
      setModules(modulesRes.data || []);
      setSeverities(severitiesRes.data || []);
      setAlertTypes(typesRes.data || []);
      if (showToast) {
        toast.success("Alert configuration refreshed");
      }
    } catch (err: any) {
      const msg = err?.response?.data?.detail || "Failed to load alert management data";
      toast.error(typeof msg === "string" ? msg : "Failed to load data");
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadAllData();
  }, [loadAllData]);

  // ── Computed Filtered Alert Types ──────────────────────────────────────────

  const filteredAlertTypes = useMemo(() => {
    return alertTypes.filter((item) => {
      // Module filter: Selecting VMS must only show VMS alert types
      if (selectedModule !== "ALL" && item.module_id !== selectedModule) {
        return false;
      }
      // Severity filter
      if (selectedSeverityFilter !== "ALL" && item.severity_id !== selectedSeverityFilter) {
        return false;
      }
      // Status filter
      if (selectedStatusFilter === "ACTIVE" && !item.is_active) {
        return false;
      }
      if (selectedStatusFilter === "INACTIVE" && item.is_active) {
        return false;
      }
      // Search filter (Name, Code, Description, Module Name)
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        const matchesName = item.name.toLowerCase().includes(query);
        const matchesCode = item.code.toLowerCase().includes(query);
        const matchesDesc = (item.description || "").toLowerCase().includes(query);
        const matchesMod = (item.module_name || item.module_id).toLowerCase().includes(query);
        if (!matchesName && !matchesCode && !matchesDesc && !matchesMod) {
          return false;
        }
      }
      return true;
    });
  }, [alertTypes, selectedModule, selectedSeverityFilter, selectedStatusFilter, searchQuery]);

  // ── Handlers: Alert Type Operations ────────────────────────────────────────

  const handleToggleTypeStatus = async (item: AlertType) => {
    try {
      const updatedStatus = !item.is_active;
      await updateAdminAlertType(item.id, { is_active: updatedStatus });
      toast.success(`Alert type "${item.name}" ${updatedStatus ? "enabled" : "disabled"}`);
      setAlertTypes((prev) =>
        prev.map((t) => (t.id === item.id ? { ...t, is_active: updatedStatus } : t))
      );
    } catch (err: any) {
      const msg = err?.response?.data?.detail || "Failed to update alert type status";
      toast.error(typeof msg === "string" ? msg : "Status update failed");
    }
  };

  const handleSaveType = async (formData: {
    module_id: string;
    name: string;
    code: string;
    description: string;
    severity_id: string;
    is_active: boolean;
  }) => {
    try {
      setIsSubmitting(true);
      if (editingType) {
        const payload: UpdateAlertTypeRequest = {
          module_id: formData.module_id,
          name: formData.name,
          code: formData.code,
          description: formData.description || null,
          severity_id: formData.severity_id,
          is_active: formData.is_active,
        };
        const res = await updateAdminAlertType(editingType.id, payload);
        toast.success(`Alert type "${formData.name}" updated successfully`);
        setAlertTypes((prev) =>
          prev.map((t) => (t.id === editingType.id ? res.data : t))
        );
      } else {
        const payload: CreateAlertTypeRequest = {
          module_id: formData.module_id,
          name: formData.name,
          code: formData.code,
          description: formData.description || null,
          severity_id: formData.severity_id,
          is_active: formData.is_active,
        };
        const res = await createAdminAlertType(payload);
        toast.success(`Alert type "${formData.name}" created successfully`);
        setAlertTypes((prev) => [res.data, ...prev]);
      }
      setIsTypeModalOpen(false);
      setEditingType(null);
      getAdminModules().then((r) => setModules(r.data));
    } catch (err: any) {
      const msg = err?.response?.data?.detail || "Failed to save alert type";
      toast.error(typeof msg === "string" ? msg : "Failed to save alert type");
    } finally {
      setIsSubmitting(false);
    }
  };

  // ── Handlers: Severity Operations ──────────────────────────────────────────

  const handleToggleSeverityStatus = async (item: AlertSeverity) => {
    try {
      const updatedStatus = !item.is_active;
      await updateAdminSeverity(item.id, { is_active: updatedStatus });
      toast.success(`Severity "${item.name}" ${updatedStatus ? "enabled" : "disabled"}`);
      setSeverities((prev) =>
        prev.map((s) => (s.id === item.id ? { ...s, is_active: updatedStatus } : s))
      );
    } catch (err: any) {
      const msg = err?.response?.data?.detail || "Failed to update severity status";
      toast.error(typeof msg === "string" ? msg : "Status update failed");
    }
  };

  const handleSaveSeverity = async (formData: {
    name: string;
    code: string;
    priority: number;
    color: string;
    description: string;
    is_active: boolean;
  }) => {
    try {
      setIsSubmitting(true);
      if (editingSeverity) {
        const payload: UpdateSeverityRequest = {
          name: formData.name,
          code: formData.code,
          priority: formData.priority,
          color: formData.color,
          description: formData.description || null,
          is_active: formData.is_active,
        };
        const res = await updateAdminSeverity(editingSeverity.id, payload);
        toast.success(`Severity "${formData.name}" updated successfully`);
        setSeverities((prev) =>
          prev
            .map((s) => (s.id === editingSeverity.id ? res.data : s))
            .sort((a, b) => a.priority - b.priority)
        );
      } else {
        const payload: CreateSeverityRequest = {
          name: formData.name,
          code: formData.code,
          priority: formData.priority,
          color: formData.color,
          description: formData.description || null,
          is_active: formData.is_active,
        };
        const res = await createAdminSeverity(payload);
        toast.success(`Severity "${formData.name}" created successfully`);
        setSeverities((prev) =>
          [...prev, res.data].sort((a, b) => a.priority - b.priority)
        );
      }
      setIsSeverityModalOpen(false);
      setEditingSeverity(null);
    } catch (err: any) {
      const msg = err?.response?.data?.detail || "Failed to save severity";
      toast.error(typeof msg === "string" ? msg : "Failed to save severity");
    } finally {
      setIsSubmitting(false);
    }
  };

  // ── Handlers: Safe Deletion ────────────────────────────────────────────────

  const executeDelete = async (forceDeactivate = false) => {
    if (!deleteConfirmTarget) return;
    try {
      setIsSubmitting(true);
      setConflictError(null);

      if (deleteConfirmTarget.kind === "type") {
        const res = await deleteAdminAlertType(deleteConfirmTarget.id, forceDeactivate);
        if (res.data.status === "deactivated") {
          toast.success(res.data.message || `Alert type deactivated`);
          setAlertTypes((prev) =>
            prev.map((t) =>
              t.id === deleteConfirmTarget.id ? { ...t, is_active: false } : t
            )
          );
        } else {
          toast.success(`Alert type "${deleteConfirmTarget.name}" deleted`);
          setAlertTypes((prev) => prev.filter((t) => t.id !== deleteConfirmTarget.id));
        }
      } else {
        const res = await deleteAdminSeverity(deleteConfirmTarget.id, forceDeactivate);
        if (res.data.status === "deactivated") {
          toast.success(res.data.message || `Severity deactivated`);
          setSeverities((prev) =>
            prev.map((s) =>
              s.id === deleteConfirmTarget.id ? { ...s, is_active: false } : s
            )
          );
        } else {
          toast.success(`Severity "${deleteConfirmTarget.name}" deleted`);
          setSeverities((prev) => prev.filter((s) => s.id !== deleteConfirmTarget.id));
        }
      }

      setDeleteConfirmTarget(null);
      getAdminModules().then((r) => setModules(r.data));
    } catch (err: any) {
      if (err?.response?.status === 409) {
        const detail =
          err?.response?.data?.detail ||
          "This configuration is currently in use and cannot be deleted. Disable it instead.";
        setConflictError(detail);
      } else {
        const msg = err?.response?.data?.detail || "Deletion failed";
        toast.error(typeof msg === "string" ? msg : "Deletion failed");
        setDeleteConfirmTarget(null);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <AppLayout>
      <PageContainer title="Alert Management">
        <div
          style={{
            width: "95%",
            maxWidth: 1600,
            margin: "0 auto",
            display: "flex",
            flexDirection: "column",
            gap: 20,
            paddingBottom: 40,
          }}
        >
          {/* Header Section */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              flexWrap: "wrap",
              gap: 16,
              borderBottom: `1px solid ${theme.colors.border}`,
              paddingBottom: 16,
            }}
          >
            <div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  fontSize: 24,
                  fontWeight: 700,
                  color: theme.colors.textPrimary,
                  letterSpacing: "0.5px",
                }}
              >
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    background: "rgba(17,193,202,0.12)",
                    border: `1px solid rgba(17,193,202,0.35)`,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: ACCENT,
                  }}
                >
                  <Bell size={20} />
                </div>
                Alert Management
              </div>
              <p
                style={{
                  margin: "6px 0 0",
                  fontSize: 13,
                  color: theme.colors.textSecondary,
                }}
              >
                Configure module alert types, severity levels and alert behavior.
              </p>
            </div>

            {/* Actions & Refresh */}
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <button
                type="button"
                onClick={() => loadAllData(true)}
                disabled={isRefreshing}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "8px 14px",
                  borderRadius: 8,
                  border: `1px solid ${theme.colors.border}`,
                  background: isDark ? "rgba(255,255,255,0.03)" : "#f8fafc",
                  color: theme.colors.textPrimary,
                  fontSize: 13,
                  cursor: "pointer",
                  transition: "all 0.2s",
                }}
              >
                <RefreshCw
                  size={14}
                  style={{
                    animation: isRefreshing ? "spin 1s linear infinite" : "none",
                  }}
                />
                Refresh
              </button>

              {activeTab === "types" ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditingType(null);
                    setIsTypeModalOpen(true);
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "9px 18px",
                    borderRadius: 8,
                    background: ACCENT,
                    color: "#03171e",
                    border: "none",
                    fontWeight: 600,
                    fontSize: 13,
                    cursor: "pointer",
                    boxShadow: "0 0 14px rgba(17,193,202,0.35)",
                    transition: "all 0.2s",
                  }}
                >
                  <Plus size={16} />
                  Create Alert Type
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setEditingSeverity(null);
                    setIsSeverityModalOpen(true);
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "9px 18px",
                    borderRadius: 8,
                    background: ACCENT,
                    color: "#03171e",
                    border: "none",
                    fontWeight: 600,
                    fontSize: 13,
                    cursor: "pointer",
                    boxShadow: "0 0 14px rgba(17,193,202,0.35)",
                    transition: "all 0.2s",
                  }}
                >
                  <Plus size={16} />
                  Add Severity
                </button>
              )}
            </div>
          </div>

          {/* Navigation Tabs */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              background: isDark ? "rgba(10,20,32,0.6)" : "rgba(0,0,0,0.03)",
              padding: 6,
              borderRadius: 12,
              border: `1px solid ${theme.colors.border}`,
              width: "fit-content",
            }}
          >
            <button
              type="button"
              onClick={() => setActiveTab("types")}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "8px 20px",
                borderRadius: 8,
                border: "none",
                cursor: "pointer",
                fontSize: 13,
                fontWeight: 600,
                transition: "all 0.2s",
                background:
                  activeTab === "types"
                    ? "rgba(17,193,202,0.15)"
                    : "transparent",
                color: activeTab === "types" ? ACCENT : theme.colors.textSecondary,
                boxShadow:
                  activeTab === "types"
                    ? "0 0 12px rgba(17,193,202,0.25)"
                    : "none",
              }}
            >
              <Layers size={15} />
              Alert Configuration
              <span
                style={{
                  fontSize: 11,
                  padding: "2px 7px",
                  borderRadius: 10,
                  background:
                    activeTab === "types"
                      ? "rgba(17,193,202,0.25)"
                      : "rgba(255,255,255,0.06)",
                  color: activeTab === "types" ? "#ffffff" : theme.colors.textSecondary,
                }}
              >
                {alertTypes.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("severities")}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "8px 20px",
                borderRadius: 8,
                border: "none",
                cursor: "pointer",
                fontSize: 13,
                fontWeight: 600,
                transition: "all 0.2s",
                background:
                  activeTab === "severities"
                    ? "rgba(17,193,202,0.15)"
                    : "transparent",
                color:
                  activeTab === "severities" ? ACCENT : theme.colors.textSecondary,
                boxShadow:
                  activeTab === "severities"
                    ? "0 0 12px rgba(17,193,202,0.25)"
                    : "none",
              }}
            >
              <Shield size={15} />
              Severity Management
              <span
                style={{
                  fontSize: 11,
                  padding: "2px 7px",
                  borderRadius: 10,
                  background:
                    activeTab === "severities"
                      ? "rgba(17,193,202,0.25)"
                      : "rgba(255,255,255,0.06)",
                  color:
                    activeTab === "severities" ? "#ffffff" : theme.colors.textSecondary,
                }}
              >
                {severities.length}
              </span>
            </button>
          </div>

          {/* ═══════════════════════════════════════════════════════════════════════ */}
          {/* TAB 1: ALERT CONFIGURATION                                              */}
          {/* ═══════════════════════════════════════════════════════════════════════ */}
          {activeTab === "types" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {/* Filter Controls Bar */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 12,
                  padding: 14,
                  borderRadius: 12,
                  background: isDark
                    ? "linear-gradient(180deg, #091524 0%, #060e18 100%)"
                    : theme.colors.surface,
                  border: `1px solid ${theme.colors.border}`,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    flexWrap: "wrap",
                    flex: 1,
                  }}
                >
                  {/* Module Filter Dropdown */}
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 600,
                        color: theme.colors.textSecondary,
                        textTransform: "uppercase",
                        letterSpacing: "0.5px",
                      }}
                    >
                      Module:
                    </span>
                    <select
                      value={selectedModule}
                      onChange={(e) => setSelectedModule(e.target.value)}
                      style={{
                        padding: "8px 12px",
                        borderRadius: 8,
                        background: isDark ? "#081320" : "#ffffff",
                        border: `1px solid ${theme.colors.border}`,
                        color: theme.colors.textPrimary,
                        fontSize: 13,
                        fontWeight: 500,
                        outline: "none",
                        cursor: "pointer",
                      }}
                    >
                      <option value="ALL">All Modules ({alertTypes.length})</option>
                      {modules.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.total_alert_types_count})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Severity Filter Dropdown */}
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 600,
                        color: theme.colors.textSecondary,
                        textTransform: "uppercase",
                        letterSpacing: "0.5px",
                      }}
                    >
                      Severity:
                    </span>
                    <select
                      value={selectedSeverityFilter}
                      onChange={(e) => setSelectedSeverityFilter(e.target.value)}
                      style={{
                        padding: "8px 12px",
                        borderRadius: 8,
                        background: isDark ? "#081320" : "#ffffff",
                        border: `1px solid ${theme.colors.border}`,
                        color: theme.colors.textPrimary,
                        fontSize: 13,
                        fontWeight: 500,
                        outline: "none",
                        cursor: "pointer",
                      }}
                    >
                      <option value="ALL">All Severities</option>
                      {severities.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} (Priority {s.priority})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Status Filter */}
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 600,
                        color: theme.colors.textSecondary,
                        textTransform: "uppercase",
                        letterSpacing: "0.5px",
                      }}
                    >
                      Status:
                    </span>
                    <select
                      value={selectedStatusFilter}
                      onChange={(e) => setSelectedStatusFilter(e.target.value)}
                      style={{
                        padding: "8px 12px",
                        borderRadius: 8,
                        background: isDark ? "#081320" : "#ffffff",
                        border: `1px solid ${theme.colors.border}`,
                        color: theme.colors.textPrimary,
                        fontSize: 13,
                        fontWeight: 500,
                        outline: "none",
                        cursor: "pointer",
                      }}
                    >
                      <option value="ALL">All Status</option>
                      <option value="ACTIVE">Enabled Only</option>
                      <option value="INACTIVE">Disabled Only</option>
                    </select>
                  </div>
                </div>

                {/* Search Box */}
                <div
                  style={{
                    position: "relative",
                    minWidth: 260,
                  }}
                >
                  <Search
                    size={15}
                    style={{
                      position: "absolute",
                      left: 12,
                      top: "50%",
                      transform: "translateY(-50%)",
                      color: theme.colors.textSecondary,
                    }}
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search alert type or code..."
                    style={{
                      width: "100%",
                      boxSizing: "border-box",
                      padding: "8px 12px 8px 34px",
                      borderRadius: 8,
                      background: isDark ? "#081320" : "#ffffff",
                      border: `1px solid ${theme.colors.border}`,
                      color: theme.colors.textPrimary,
                      fontSize: 13,
                      outline: "none",
                    }}
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      style={{
                        position: "absolute",
                        right: 8,
                        top: "50%",
                        transform: "translateY(-50%)",
                        background: "none",
                        border: "none",
                        color: theme.colors.textSecondary,
                        cursor: "pointer",
                      }}
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
              </div>

              {/* Alert Types Table */}
              <div
                style={{
                  borderRadius: 12,
                  background: isDark
                    ? "linear-gradient(180deg, #091524 0%, #060e18 100%)"
                    : theme.colors.surface,
                  border: `1px solid ${theme.colors.border}`,
                  overflow: "hidden",
                }}
              >
                <div style={{ overflowX: "auto" }}>
                  <table
                    style={{
                      width: "100%",
                      borderCollapse: "collapse",
                      textAlign: "left",
                      fontSize: 13,
                    }}
                  >
                    <thead>
                      <tr
                        style={{
                          borderBottom: `1px solid ${theme.colors.border}`,
                          background: isDark ? "rgba(0,0,0,0.25)" : "#f1f5f9",
                          color: theme.colors.textSecondary,
                          fontSize: 11,
                          fontWeight: 700,
                          letterSpacing: "0.8px",
                          textTransform: "uppercase",
                        }}
                      >
                        <th style={{ padding: "14px 18px" }}>Alert Type</th>
                        <th style={{ padding: "14px 18px" }}>Module</th>
                        <th style={{ padding: "14px 18px" }}>Severity Mapping</th>
                        <th style={{ padding: "14px 18px" }}>Status</th>
                        <th style={{ padding: "14px 18px", textAlign: "right" }}>
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {loading ? (
                        <tr>
                          <td
                            colSpan={5}
                            style={{
                              padding: "48px 18px",
                              textAlign: "center",
                              color: theme.colors.textSecondary,
                            }}
                          >
                            <RefreshCw
                              size={22}
                              style={{
                                animation: "spin 1s linear infinite",
                                marginBottom: 8,
                              }}
                            />
                            <div>Loading alert configuration...</div>
                          </td>
                        </tr>
                      ) : filteredAlertTypes.length === 0 ? (
                        <tr>
                          <td
                            colSpan={5}
                            style={{
                              padding: "48px 18px",
                              textAlign: "center",
                              color: theme.colors.textSecondary,
                            }}
                          >
                            <Info size={28} style={{ marginBottom: 8, opacity: 0.6 }} />
                            <div style={{ fontWeight: 600, fontSize: 14 }}>
                              No alert types found
                            </div>
                            <div style={{ fontSize: 12, marginTop: 4 }}>
                              {selectedModule !== "ALL"
                                ? `No alert types configured for module "${selectedModule}".`
                                : "Create a new alert type to get started."}
                            </div>
                          </td>
                        </tr>
                      ) : (
                        filteredAlertTypes.map((item) => {
                          const sev = item.severity;
                          const sevColor = sev?.color || "#64748B";

                          return (
                            <tr
                              key={item.id}
                              style={{
                                borderBottom: `1px solid ${theme.colors.border}`,
                                transition: "background 0.15s ease",
                                opacity: item.is_active ? 1 : 0.65,
                              }}
                              onMouseEnter={(e) => {
                                e.currentTarget.style.background = isDark
                                  ? "rgba(17,193,202,0.03)"
                                  : "#f8fafc";
                              }}
                              onMouseLeave={(e) => {
                                e.currentTarget.style.background = "transparent";
                              }}
                            >
                              {/* Alert Type & Code */}
                              <td style={{ padding: "14px 18px" }}>
                                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                  <div
                                    style={{
                                      fontWeight: 600,
                                      color: theme.colors.textPrimary,
                                      fontSize: 14,
                                    }}
                                  >
                                    {item.name}
                                  </div>
                                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                    <code
                                      style={{
                                        fontSize: 11,
                                        fontFamily: "'JetBrains Mono', monospace",
                                        background: isDark
                                          ? "rgba(255,255,255,0.06)"
                                          : "#e2e8f0",
                                        padding: "2px 6px",
                                        borderRadius: 4,
                                        color: ACCENT,
                                      }}
                                    >
                                      {item.code}
                                    </code>
                                    {item.description && (
                                      <span
                                        style={{
                                          fontSize: 12,
                                          color: theme.colors.textSecondary,
                                        }}
                                      >
                                        — {item.description}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </td>

                              {/* Module */}
                              <td style={{ padding: "14px 18px" }}>
                                <span
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 6,
                                    padding: "4px 10px",
                                    borderRadius: 6,
                                    background: isDark
                                      ? "rgba(255,255,255,0.04)"
                                      : "#f1f5f9",
                                    border: `1px solid ${theme.colors.border}`,
                                    color: theme.colors.textPrimary,
                                    fontWeight: 500,
                                    fontSize: 12,
                                  }}
                                >
                                  {item.module_name || item.module_id}
                                </span>
                              </td>

                              {/* Severity Badge */}
                              <td style={{ padding: "14px 18px" }}>
                                {sev ? (
                                  <span
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: 6,
                                      padding: "4px 10px",
                                      borderRadius: 20,
                                      background: `${sevColor}1A`,
                                      border: `1px solid ${sevColor}4D`,
                                      color: sevColor,
                                      fontWeight: 600,
                                      fontSize: 12,
                                    }}
                                  >
                                    <span
                                      style={{
                                        width: 7,
                                        height: 7,
                                        borderRadius: "50%",
                                        background: sevColor,
                                        boxShadow: `0 0 6px ${sevColor}`,
                                      }}
                                    />
                                    {sev.name}
                                    <span style={{ opacity: 0.7, fontSize: 11 }}>
                                      (P{sev.priority})
                                    </span>
                                  </span>
                                ) : (
                                  <span style={{ color: theme.colors.textSecondary }}>
                                    Unassigned
                                  </span>
                                )}
                              </td>

                              {/* Status */}
                              <td style={{ padding: "14px 18px" }}>
                                <button
                                  type="button"
                                  onClick={() => handleToggleTypeStatus(item)}
                                  title={item.is_active ? "Click to Disable" : "Click to Enable"}
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 6,
                                    padding: "4px 10px",
                                    borderRadius: 6,
                                    background: item.is_active
                                      ? "rgba(16,185,129,0.12)"
                                      : "rgba(148,163,184,0.12)",
                                    border: `1px solid ${
                                      item.is_active
                                        ? "rgba(16,185,129,0.3)"
                                        : "rgba(148,163,184,0.3)"
                                    }`,
                                    color: item.is_active ? "#10B981" : "#94A3B8",
                                    fontSize: 12,
                                    fontWeight: 600,
                                    cursor: "pointer",
                                    transition: "all 0.2s",
                                  }}
                                >
                                  {item.is_active ? (
                                    <>
                                      <CheckCircle2 size={13} />
                                      Enabled
                                    </>
                                  ) : (
                                    <>
                                      <XCircle size={13} />
                                      Disabled
                                    </>
                                  )}
                                </button>
                              </td>

                              {/* Actions */}
                              <td style={{ padding: "14px 18px", textAlign: "right" }}>
                                <div
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 6,
                                  }}
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingType(item);
                                      setIsTypeModalOpen(true);
                                    }}
                                    title="Edit Alert Type"
                                    style={{
                                      padding: "6px 10px",
                                      borderRadius: 6,
                                      border: `1px solid ${theme.colors.border}`,
                                      background: "transparent",
                                      color: theme.colors.textPrimary,
                                      cursor: "pointer",
                                      display: "flex",
                                      alignItems: "center",
                                      gap: 4,
                                      fontSize: 12,
                                    }}
                                  >
                                    <Edit2 size={13} />
                                    Edit
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setConflictError(null);
                                      setDeleteConfirmTarget({
                                        kind: "type",
                                        id: item.id,
                                        name: item.name,
                                      });
                                    }}
                                    title="Delete Alert Type"
                                    style={{
                                      padding: "6px 8px",
                                      borderRadius: 6,
                                      border: `1px solid rgba(239,68,68,0.3)`,
                                      background: "rgba(239,68,68,0.06)",
                                      color: "#ef4444",
                                      cursor: "pointer",
                                      display: "flex",
                                      alignItems: "center",
                                    }}
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════════════ */}
          {/* TAB 2: SEVERITY MANAGEMENT                                              */}
          {/* ═══════════════════════════════════════════════════════════════════════ */}
          {activeTab === "severities" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {/* Severity Info Card */}
              <div
                style={{
                  padding: "16px 20px",
                  borderRadius: 12,
                  background: isDark
                    ? "linear-gradient(180deg, #091524 0%, #060e18 100%)"
                    : theme.colors.surface,
                  border: `1px solid ${theme.colors.border}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 12,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 10,
                      background: "rgba(17,193,202,0.12)",
                      border: `1px solid rgba(17,193,202,0.35)`,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: ACCENT,
                    }}
                  >
                    <Shield size={20} />
                  </div>
                  <div>
                    <div
                      style={{
                        fontWeight: 600,
                        fontSize: 15,
                        color: theme.colors.textPrimary,
                      }}
                    >
                      Severity Hierarchy & Priority Definitions
                    </div>
                    <div style={{ fontSize: 12, color: theme.colors.textSecondary }}>
                      Priority 1 represents the highest urgency. Configured severities apply
                      across all platform modules.
                    </div>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span
                    style={{
                      fontSize: 12,
                      padding: "4px 10px",
                      borderRadius: 6,
                      background: "rgba(17,193,202,0.1)",
                      color: ACCENT,
                      fontWeight: 600,
                    }}
                  >
                    {severities.length} Configured Levels
                  </span>
                </div>
              </div>

              {/* Severities Table */}
              <div
                style={{
                  borderRadius: 12,
                  background: isDark
                    ? "linear-gradient(180deg, #091524 0%, #060e18 100%)"
                    : theme.colors.surface,
                  border: `1px solid ${theme.colors.border}`,
                  overflow: "hidden",
                }}
              >
                <div style={{ overflowX: "auto" }}>
                  <table
                    style={{
                      width: "100%",
                      borderCollapse: "collapse",
                      textAlign: "left",
                      fontSize: 13,
                    }}
                  >
                    <thead>
                      <tr
                        style={{
                          borderBottom: `1px solid ${theme.colors.border}`,
                          background: isDark ? "rgba(0,0,0,0.25)" : "#f1f5f9",
                          color: theme.colors.textSecondary,
                          fontSize: 11,
                          fontWeight: 700,
                          letterSpacing: "0.8px",
                          textTransform: "uppercase",
                        }}
                      >
                        <th style={{ padding: "14px 18px" }}>Severity Name</th>
                        <th style={{ padding: "14px 18px" }}>Code</th>
                        <th style={{ padding: "14px 18px" }}>Priority</th>
                        <th style={{ padding: "14px 18px" }}>Color Swatch</th>
                        <th style={{ padding: "14px 18px" }}>Linked Types</th>
                        <th style={{ padding: "14px 18px" }}>Status</th>
                        <th style={{ padding: "14px 18px", textAlign: "right" }}>
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {severities.map((sev) => {
                        const sevColor = sev.color || "#64748B";

                        return (
                          <tr
                            key={sev.id}
                            style={{
                              borderBottom: `1px solid ${theme.colors.border}`,
                              opacity: sev.is_active ? 1 : 0.65,
                              transition: "background 0.15s ease",
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.background = isDark
                                ? "rgba(17,193,202,0.03)"
                                : "#f8fafc";
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.background = "transparent";
                            }}
                          >
                            {/* Severity Name */}
                            <td style={{ padding: "14px 18px" }}>
                              <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                                <div
                                  style={{
                                    fontWeight: 600,
                                    fontSize: 14,
                                    color: theme.colors.textPrimary,
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 8,
                                  }}
                                >
                                  <span
                                    style={{
                                      width: 10,
                                      height: 10,
                                      borderRadius: "50%",
                                      background: sevColor,
                                      boxShadow: `0 0 8px ${sevColor}`,
                                    }}
                                  />
                                  {sev.name}
                                </div>
                                {sev.description && (
                                  <div
                                    style={{
                                      fontSize: 12,
                                      color: theme.colors.textSecondary,
                                    }}
                                  >
                                    {sev.description}
                                  </div>
                                )}
                              </div>
                            </td>

                            {/* Code */}
                            <td style={{ padding: "14px 18px" }}>
                              <code
                                style={{
                                  fontSize: 11,
                                  fontFamily: "'JetBrains Mono', monospace",
                                  background: isDark
                                    ? "rgba(255,255,255,0.06)"
                                    : "#e2e8f0",
                                  padding: "2px 6px",
                                  borderRadius: 4,
                                  color: ACCENT,
                                }}
                              >
                                {sev.code}
                              </code>
                            </td>

                            {/* Priority */}
                            <td style={{ padding: "14px 18px" }}>
                              <span
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  width: 26,
                                  height: 26,
                                  borderRadius: "50%",
                                  background: isDark
                                    ? "rgba(255,255,255,0.08)"
                                    : "#e2e8f0",
                                  fontWeight: 700,
                                  fontSize: 12,
                                  color: theme.colors.textPrimary,
                                }}
                              >
                                {sev.priority}
                              </span>
                            </td>

                            {/* Color Swatch */}
                            <td style={{ padding: "14px 18px" }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                <div
                                  style={{
                                    width: 20,
                                    height: 20,
                                    borderRadius: 4,
                                    background: sevColor,
                                    border: "1px solid rgba(255,255,255,0.2)",
                                  }}
                                />
                                <span
                                  style={{
                                    fontFamily: "'JetBrains Mono', monospace",
                                    fontSize: 12,
                                    color: theme.colors.textSecondary,
                                  }}
                                >
                                  {sevColor}
                                </span>
                              </div>
                            </td>

                            {/* Linked Alert Types */}
                            <td style={{ padding: "14px 18px" }}>
                              <span
                                style={{
                                  fontSize: 12,
                                  fontWeight: 600,
                                  color: theme.colors.textPrimary,
                                }}
                              >
                                {sev.alert_types_count ?? 0} types
                              </span>
                            </td>

                            {/* Status */}
                            <td style={{ padding: "14px 18px" }}>
                              <button
                                type="button"
                                onClick={() => handleToggleSeverityStatus(sev)}
                                title={sev.is_active ? "Click to Disable" : "Click to Enable"}
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 6,
                                  padding: "4px 10px",
                                  borderRadius: 6,
                                  background: sev.is_active
                                    ? "rgba(16,185,129,0.12)"
                                    : "rgba(148,163,184,0.12)",
                                  border: `1px solid ${
                                    sev.is_active
                                      ? "rgba(16,185,129,0.3)"
                                      : "rgba(148,163,184,0.3)"
                                  }`,
                                  color: sev.is_active ? "#10B981" : "#94A3B8",
                                  fontSize: 12,
                                  fontWeight: 600,
                                  cursor: "pointer",
                                  transition: "all 0.2s",
                                }}
                              >
                                {sev.is_active ? (
                                  <>
                                    <CheckCircle2 size={13} />
                                    Enabled
                                  </>
                                ) : (
                                  <>
                                    <XCircle size={13} />
                                    Disabled
                                  </>
                                )}
                              </button>
                            </td>

                            {/* Actions */}
                            <td style={{ padding: "14px 18px", textAlign: "right" }}>
                              <div
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 6,
                                }}
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingSeverity(sev);
                                    setIsSeverityModalOpen(true);
                                  }}
                                  title="Edit Severity"
                                  style={{
                                    padding: "6px 10px",
                                    borderRadius: 6,
                                    border: `1px solid ${theme.colors.border}`,
                                    background: "transparent",
                                    color: theme.colors.textPrimary,
                                    cursor: "pointer",
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 4,
                                    fontSize: 12,
                                  }}
                                >
                                  <Edit2 size={13} />
                                  Edit
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setConflictError(null);
                                    setDeleteConfirmTarget({
                                      kind: "severity",
                                      id: sev.id,
                                      name: sev.name,
                                    });
                                  }}
                                  title="Delete Severity"
                                  style={{
                                    padding: "6px 8px",
                                    borderRadius: 6,
                                    border: `1px solid rgba(239,68,68,0.3)`,
                                    background: "rgba(239,68,68,0.06)",
                                    color: "#ef4444",
                                    cursor: "pointer",
                                    display: "flex",
                                    alignItems: "center",
                                  }}
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ═══════════════════════════════════════════════════════════════════════ */}
        {/* MODAL 1: CREATE / EDIT ALERT TYPE                                       */}
        {/* ═══════════════════════════════════════════════════════════════════════ */}
        {isTypeModalOpen && (
          <AlertTypeModal
            isOpen={isTypeModalOpen}
            onClose={() => {
              setIsTypeModalOpen(false);
              setEditingType(null);
            }}
            onSave={handleSaveType}
            initialData={editingType}
            initialModuleId={selectedModule !== "ALL" ? selectedModule : undefined}
            modules={modules}
            severities={severities}
            isSubmitting={isSubmitting}
            theme={theme}
            isDark={isDark}
          />
        )}

        {/* ═══════════════════════════════════════════════════════════════════════ */}
        {/* MODAL 2: CREATE / EDIT SEVERITY                                         */}
        {/* ═══════════════════════════════════════════════════════════════════════ */}
        {isSeverityModalOpen && (
          <SeverityModal
            isOpen={isSeverityModalOpen}
            onClose={() => {
              setIsSeverityModalOpen(false);
              setEditingSeverity(null);
            }}
            onSave={handleSaveSeverity}
            initialData={editingSeverity}
            isSubmitting={isSubmitting}
            theme={theme}
            isDark={isDark}
          />
        )}

        {/* ═══════════════════════════════════════════════════════════════════════ */}
        {/* MODAL 3: DELETE / DEACTIVATE CONFIRMATION                               */}
        {/* ═══════════════════════════════════════════════════════════════════════ */}
        {deleteConfirmTarget && (
          <div
            style={{
              position: "fixed",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              background: "rgba(0,0,0,0.75)",
              backdropFilter: "blur(4px)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 9999,
              padding: 20,
            }}
            onClick={() => {
              if (!isSubmitting) setDeleteConfirmTarget(null);
            }}
          >
            <div
              style={{
                width: "100%",
                maxWidth: 480,
                background: isDark ? "#0d1a29" : "#ffffff",
                borderRadius: 14,
                border: `1px solid ${
                  conflictError ? "rgba(239,68,68,0.5)" : theme.colors.border
                }`,
                padding: 24,
                boxShadow: "0 20px 40px rgba(0,0,0,0.6)",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 10,
                    background: "rgba(239,68,68,0.12)",
                    border: "1px solid rgba(239,68,68,0.35)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#ef4444",
                    flexShrink: 0,
                  }}
                >
                  <AlertTriangle size={20} />
                </div>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: theme.colors.textPrimary }}>
                    {conflictError
                      ? "Configuration In Use"
                      : `Delete ${
                          deleteConfirmTarget.kind === "type" ? "Alert Type" : "Severity"
                        }`}
                  </div>
                  <div style={{ fontSize: 13, color: theme.colors.textSecondary }}>
                    {deleteConfirmTarget.name}
                  </div>
                </div>
              </div>

              {conflictError ? (
                <div
                  style={{
                    padding: "12px 14px",
                    borderRadius: 8,
                    background: "rgba(239,68,68,0.08)",
                    border: "1px solid rgba(239,68,68,0.3)",
                    color: "#ef4444",
                    fontSize: 13,
                    lineHeight: "1.5",
                    marginBottom: 20,
                  }}
                >
                  {conflictError}
                  <div style={{ marginTop: 8, fontSize: 12, color: theme.colors.textSecondary }}>
                    Would you like to safely <strong>disable</strong> this configuration
                    instead of deleting it?
                  </div>
                </div>
              ) : (
                <div
                  style={{
                    fontSize: 13,
                    color: theme.colors.textSecondary,
                    lineHeight: "1.5",
                    marginBottom: 20,
                  }}
                >
                  Are you sure you want to delete{" "}
                  <strong style={{ color: theme.colors.textPrimary }}>
                    "{deleteConfirmTarget.name}"
                  </strong>
                  ? This will permanently remove the configuration if it is not referenced
                  by existing historical records.
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                <button
                  type="button"
                  onClick={() => setDeleteConfirmTarget(null)}
                  disabled={isSubmitting}
                  style={{
                    padding: "8px 16px",
                    borderRadius: 8,
                    background: "transparent",
                    border: `1px solid ${theme.colors.border}`,
                    color: theme.colors.textSecondary,
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>

                {conflictError ? (
                  <button
                    type="button"
                    onClick={() => executeDelete(true)}
                    disabled={isSubmitting}
                    style={{
                      padding: "8px 18px",
                      borderRadius: 8,
                      background: ACCENT,
                      border: "none",
                      color: "#03171e",
                      fontSize: 13,
                      fontWeight: 700,
                      cursor: "pointer",
                      boxShadow: "0 0 12px rgba(17,193,202,0.35)",
                    }}
                  >
                    {isSubmitting ? "Disabling..." : "Disable Instead"}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => executeDelete(false)}
                    disabled={isSubmitting}
                    style={{
                      padding: "8px 18px",
                      borderRadius: 8,
                      background: "#ef4444",
                      border: "none",
                      color: "#ffffff",
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    {isSubmitting ? "Deleting..." : "Delete Permanently"}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </PageContainer>
    </AppLayout>
  );
}

// ─── Subcomponent: Alert Type Modal ──────────────────────────────────────────

function AlertTypeModal({
  isOpen,
  onClose,
  onSave,
  initialData,
  initialModuleId,
  modules,
  severities,
  isSubmitting,
  theme,
  isDark,
}: {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: any) => void;
  initialData: AlertType | null;
  initialModuleId?: string;
  modules: ModuleMetadata[];
  severities: AlertSeverity[];
  isSubmitting: boolean;
  theme: any;
  isDark: boolean;
}) {
  const [moduleId, setModuleId] = useState(
    initialData?.module_id || initialModuleId || modules[0]?.id || "VMS"
  );
  const [name, setName] = useState(initialData?.name || "");
  const [code, setCode] = useState(initialData?.code || "");
  const [description, setDescription] = useState(initialData?.description || "");
  const [severityId, setSeverityId] = useState(
    initialData?.severity_id || severities[0]?.id || ""
  );
  const [isActive, setIsActive] = useState(initialData?.is_active ?? true);
  const [autoGenCode, setAutoGenCode] = useState(!initialData);

  const handleNameChange = (val: string) => {
    setName(val);
    if (autoGenCode && !initialData) {
      const generated = `${moduleId}_${val
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")}`;
      setCode(generated);
    }
  };

  const handleModuleChange = (newMod: string) => {
    setModuleId(newMod);
    if (autoGenCode && !initialData && name) {
      const generated = `${newMod}_${name
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")}`;
      setCode(generated);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Alert type name is required");
      return;
    }
    if (!code.trim()) {
      toast.error("Alert code is required");
      return;
    }
    if (!severityId) {
      toast.error("Please select a severity level");
      return;
    }
    onSave({
      module_id: moduleId,
      name: name.trim(),
      code: code.trim().toUpperCase(),
      description: description.trim(),
      severity_id: severityId,
      is_active: isActive,
    });
  };

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: "rgba(0,0,0,0.75)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 9999,
        padding: 20,
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 540,
          background: isDark ? "#0d1a29" : "#ffffff",
          borderRadius: 14,
          border: `1px solid ${theme.colors.border}`,
          padding: 24,
          boxShadow: "0 25px 50px rgba(0,0,0,0.7)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 20,
            borderBottom: `1px solid ${theme.colors.border}`,
            paddingBottom: 12,
          }}
        >
          <div style={{ fontSize: 17, fontWeight: 700, color: theme.colors.textPrimary }}>
            {initialData ? "Edit Alert Type" : "Create New Alert Type"}
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: "none",
              border: "none",
              color: theme.colors.textSecondary,
              cursor: "pointer",
            }}
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {/* Module Selector */}
          <div>
            <label
              style={{
                display: "block",
                fontSize: 12,
                fontWeight: 600,
                color: theme.colors.textSecondary,
                marginBottom: 6,
                textTransform: "uppercase",
              }}
            >
              Module <span style={{ color: "#ef4444" }}>*</span>
            </label>
            <select
              value={moduleId}
              onChange={(e) => handleModuleChange(e.target.value)}
              style={{
                width: "100%",
                padding: "9px 12px",
                borderRadius: 8,
                background: isDark ? "#081320" : "#ffffff",
                border: `1px solid ${theme.colors.border}`,
                color: theme.colors.textPrimary,
                fontSize: 13,
                outline: "none",
              }}
            >
              {modules.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.category})
                </option>
              ))}
            </select>
          </div>

          {/* Alert Name */}
          <div>
            <label
              style={{
                display: "block",
                fontSize: 12,
                fontWeight: 600,
                color: theme.colors.textSecondary,
                marginBottom: 6,
                textTransform: "uppercase",
              }}
            >
              Alert Type Name <span style={{ color: "#ef4444" }}>*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => handleNameChange(e.target.value)}
              placeholder="e.g. Virtual Tripwire Breach"
              style={{
                width: "100%",
                boxSizing: "border-box",
                padding: "9px 12px",
                borderRadius: 8,
                background: isDark ? "#081320" : "#ffffff",
                border: `1px solid ${theme.colors.border}`,
                color: theme.colors.textPrimary,
                fontSize: 13,
                outline: "none",
              }}
            />
          </div>

          {/* Alert Code */}
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <label
                style={{
                  display: "block",
                  fontSize: 12,
                  fontWeight: 600,
                  color: theme.colors.textSecondary,
                  marginBottom: 6,
                  textTransform: "uppercase",
                }}
              >
                Alert Code <span style={{ color: "#ef4444" }}>*</span>
              </label>
              {!initialData && (
                <button
                  type="button"
                  onClick={() => setAutoGenCode(!autoGenCode)}
                  style={{
                    background: "none",
                    border: "none",
                    fontSize: 11,
                    color: autoGenCode ? ACCENT : theme.colors.textSecondary,
                    cursor: "pointer",
                  }}
                >
                  {autoGenCode ? "Auto-generating" : "Custom code"}
                </button>
              )}
            </div>
            <input
              type="text"
              value={code}
              onChange={(e) => {
                setAutoGenCode(false);
                setCode(e.target.value);
              }}
              placeholder="e.g. VMS_TRIPWIRE_BREACH"
              style={{
                width: "100%",
                boxSizing: "border-box",
                padding: "9px 12px",
                borderRadius: 8,
                background: isDark ? "#081320" : "#ffffff",
                border: `1px solid ${theme.colors.border}`,
                color: ACCENT,
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: 13,
                outline: "none",
              }}
            />
          </div>

          {/* Severity Dropdown */}
          <div>
            <label
              style={{
                display: "block",
                fontSize: 12,
                fontWeight: 600,
                color: theme.colors.textSecondary,
                marginBottom: 6,
                textTransform: "uppercase",
              }}
            >
              Default Severity <span style={{ color: "#ef4444" }}>*</span>
            </label>
            <select
              value={severityId}
              onChange={(e) => setSeverityId(e.target.value)}
              style={{
                width: "100%",
                padding: "9px 12px",
                borderRadius: 8,
                background: isDark ? "#081320" : "#ffffff",
                border: `1px solid ${theme.colors.border}`,
                color: theme.colors.textPrimary,
                fontSize: 13,
                outline: "none",
              }}
            >
              {severities.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} (Priority {s.priority})
                </option>
              ))}
            </select>
          </div>

          {/* Description */}
          <div>
            <label
              style={{
                display: "block",
                fontSize: 12,
                fontWeight: 600,
                color: theme.colors.textSecondary,
                marginBottom: 6,
                textTransform: "uppercase",
              }}
            >
              Description
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional operational notes or explanation of alert condition..."
              style={{
                width: "100%",
                boxSizing: "border-box",
                padding: "9px 12px",
                borderRadius: 8,
                background: isDark ? "#081320" : "#ffffff",
                border: `1px solid ${theme.colors.border}`,
                color: theme.colors.textPrimary,
                fontSize: 13,
                outline: "none",
                resize: "vertical",
              }}
            />
          </div>

          {/* Active Status Checkbox */}
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <input
              type="checkbox"
              id="type_is_active"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              style={{
                width: 16,
                height: 16,
                accentColor: ACCENT,
                cursor: "pointer",
              }}
            />
            <label
              htmlFor="type_is_active"
              style={{
                fontSize: 13,
                fontWeight: 500,
                color: theme.colors.textPrimary,
                cursor: "pointer",
              }}
            >
              Enable this alert type immediately
            </label>
          </div>

          {/* Buttons */}
          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              gap: 10,
              marginTop: 10,
              borderTop: `1px solid ${theme.colors.border}`,
              paddingTop: 16,
            }}
          >
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              style={{
                padding: "9px 16px",
                borderRadius: 8,
                background: "transparent",
                border: `1px solid ${theme.colors.border}`,
                color: theme.colors.textSecondary,
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              style={{
                padding: "9px 20px",
                borderRadius: 8,
                background: ACCENT,
                border: "none",
                color: "#03171e",
                fontSize: 13,
                fontWeight: 700,
                cursor: "pointer",
                boxShadow: "0 0 12px rgba(17,193,202,0.35)",
              }}
            >
              {isSubmitting
                ? "Saving..."
                : initialData
                ? "Update Alert Type"
                : "Create Alert Type"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Subcomponent: Severity Modal ────────────────────────────────────────────

function SeverityModal({
  isOpen,
  onClose,
  onSave,
  initialData,
  isSubmitting,
  theme,
  isDark,
}: {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: any) => void;
  initialData: AlertSeverity | null;
  isSubmitting: boolean;
  theme: any;
  isDark: boolean;
}) {
  const [name, setName] = useState(initialData?.name || "");
  const [code, setCode] = useState(initialData?.code || "");
  const [priority, setPriority] = useState<number>(initialData?.priority || 5);
  const [color, setColor] = useState(initialData?.color || "#EF4444");
  const [description, setDescription] = useState(initialData?.description || "");
  const [isActive, setIsActive] = useState(initialData?.is_active ?? true);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Severity name is required");
      return;
    }
    if (!code.trim()) {
      toast.error("Severity code is required");
      return;
    }
    if (!priority || priority < 1) {
      toast.error("Priority must be 1 or higher");
      return;
    }
    onSave({
      name: name.trim(),
      code: code.trim().toUpperCase(),
      priority: Number(priority),
      color: color.trim() || "#64748B",
      description: description.trim(),
      is_active: isActive,
    });
  };

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: "rgba(0,0,0,0.75)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 9999,
        padding: 20,
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 500,
          background: isDark ? "#0d1a29" : "#ffffff",
          borderRadius: 14,
          border: `1px solid ${theme.colors.border}`,
          padding: 24,
          boxShadow: "0 25px 50px rgba(0,0,0,0.7)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 20,
            borderBottom: `1px solid ${theme.colors.border}`,
            paddingBottom: 12,
          }}
        >
          <div style={{ fontSize: 17, fontWeight: 700, color: theme.colors.textPrimary }}>
            {initialData ? "Edit Severity Level" : "Add Severity Level"}
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: "none",
              border: "none",
              color: theme.colors.textSecondary,
              cursor: "pointer",
            }}
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {/* Severity Name */}
          <div>
            <label
              style={{
                display: "block",
                fontSize: 12,
                fontWeight: 600,
                color: theme.colors.textSecondary,
                marginBottom: 6,
                textTransform: "uppercase",
              }}
            >
              Severity Name <span style={{ color: "#ef4444" }}>*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (!initialData) {
                  setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]+/g, "_"));
                }
              }}
              placeholder="e.g. Critical, High, Notice"
              style={{
                width: "100%",
                boxSizing: "border-box",
                padding: "9px 12px",
                borderRadius: 8,
                background: isDark ? "#081320" : "#ffffff",
                border: `1px solid ${theme.colors.border}`,
                color: theme.colors.textPrimary,
                fontSize: 13,
                outline: "none",
              }}
            />
          </div>

          {/* Severity Code & Priority in 2 columns */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: 12,
                  fontWeight: 600,
                  color: theme.colors.textSecondary,
                  marginBottom: 6,
                  textTransform: "uppercase",
                }}
              >
                Code <span style={{ color: "#ef4444" }}>*</span>
              </label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="CRITICAL"
                style={{
                  width: "100%",
                  boxSizing: "border-box",
                  padding: "9px 12px",
                  borderRadius: 8,
                  background: isDark ? "#081320" : "#ffffff",
                  border: `1px solid ${theme.colors.border}`,
                  color: ACCENT,
                  fontFamily: "'JetBrains Mono', monospace",
                  fontSize: 13,
                  outline: "none",
                }}
              />
            </div>

            <div>
              <label
                style={{
                  display: "block",
                  fontSize: 12,
                  fontWeight: 600,
                  color: theme.colors.textSecondary,
                  marginBottom: 6,
                  textTransform: "uppercase",
                }}
              >
                Priority Rank <span style={{ color: "#ef4444" }}>*</span>
              </label>
              <input
                type="number"
                min={1}
                max={99}
                value={priority}
                onChange={(e) => setPriority(parseInt(e.target.value, 10) || 1)}
                placeholder="1"
                style={{
                  width: "100%",
                  boxSizing: "border-box",
                  padding: "9px 12px",
                  borderRadius: 8,
                  background: isDark ? "#081320" : "#ffffff",
                  border: `1px solid ${theme.colors.border}`,
                  color: theme.colors.textPrimary,
                  fontSize: 13,
                  outline: "none",
                }}
              />
            </div>
          </div>

          {/* Color Picker & Preset Swatches */}
          <div>
            <label
              style={{
                display: "block",
                fontSize: 12,
                fontWeight: 600,
                color: theme.colors.textSecondary,
                marginBottom: 6,
                textTransform: "uppercase",
              }}
            >
              Badge Color
            </label>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
              <input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 8,
                  border: "none",
                  cursor: "pointer",
                  background: "transparent",
                }}
              />
              <input
                type="text"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                style={{
                  flex: 1,
                  padding: "8px 12px",
                  borderRadius: 8,
                  background: isDark ? "#081320" : "#ffffff",
                  border: `1px solid ${theme.colors.border}`,
                  color: theme.colors.textPrimary,
                  fontFamily: "'JetBrains Mono', monospace",
                  fontSize: 13,
                  outline: "none",
                }}
              />
            </div>
            {/* Swatches */}
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              {PRESET_COLORS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setColor(preset)}
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: "50%",
                    background: preset,
                    border:
                      color.toUpperCase() === preset.toUpperCase()
                        ? "2px solid #ffffff"
                        : "1px solid transparent",
                    boxShadow:
                      color.toUpperCase() === preset.toUpperCase()
                        ? `0 0 8px ${preset}`
                        : "none",
                    cursor: "pointer",
                  }}
                />
              ))}
            </div>
          </div>

          {/* Description */}
          <div>
            <label
              style={{
                display: "block",
                fontSize: 12,
                fontWeight: 600,
                color: theme.colors.textSecondary,
                marginBottom: 6,
                textTransform: "uppercase",
              }}
            >
              Description
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Operational description for this severity level..."
              style={{
                width: "100%",
                boxSizing: "border-box",
                padding: "9px 12px",
                borderRadius: 8,
                background: isDark ? "#081320" : "#ffffff",
                border: `1px solid ${theme.colors.border}`,
                color: theme.colors.textPrimary,
                fontSize: 13,
                outline: "none",
                resize: "vertical",
              }}
            />
          </div>

          {/* Active Status */}
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <input
              type="checkbox"
              id="sev_is_active"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              style={{
                width: 16,
                height: 16,
                accentColor: ACCENT,
                cursor: "pointer",
              }}
            />
            <label
              htmlFor="sev_is_active"
              style={{
                fontSize: 13,
                fontWeight: 500,
                color: theme.colors.textPrimary,
                cursor: "pointer",
              }}
            >
              Severity is active and available for mapping
            </label>
          </div>

          {/* Buttons */}
          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              gap: 10,
              marginTop: 10,
              borderTop: `1px solid ${theme.colors.border}`,
              paddingTop: 16,
            }}
          >
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              style={{
                padding: "9px 16px",
                borderRadius: 8,
                background: "transparent",
                border: `1px solid ${theme.colors.border}`,
                color: theme.colors.textSecondary,
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              style={{
                padding: "9px 20px",
                borderRadius: 8,
                background: ACCENT,
                border: "none",
                color: "#03171e",
                fontSize: 13,
                fontWeight: 700,
                cursor: "pointer",
                boxShadow: "0 0 12px rgba(17,193,202,0.35)",
              }}
            >
              {isSubmitting
                ? "Saving..."
                : initialData
                ? "Update Severity"
                : "Add Severity"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
