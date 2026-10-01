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
    id?: string;
    module_id: string;
    name: string;
    code: string;
    description: string;
    severity_id: string;
    is_active: boolean;
  }) => {
    try {
      setIsSubmitting(true);
      const targetId = editingType?.id || formData.id;
      if (targetId) {
        const payload: UpdateAlertTypeRequest = {
          module_id: formData.module_id,
          name: formData.name,
          code: formData.code,
          description: formData.description || null,
          severity_id: formData.severity_id,
          is_active: formData.is_active,
        };
        const res = await updateAdminAlertType(targetId, payload);
        toast.success(`Alert type "${formData.name}" updated successfully`);
        setAlertTypes((prev) =>
          prev.map((t) => (t.id === targetId ? res.data : t))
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
            existingAlertTypes={alertTypes}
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

// ─── Constant: Universal Predefined Module Alert Types ────────────────────────

export interface PredefinedType {
  name: string;
  code: string;
  default_severity?: string;
  description?: string;
}

export const MODULE_ALERT_TYPES: Record<string, PredefinedType[]> = {
  RADAR: [
    { name: "New Track Detected", code: "NEW_TRACK", default_severity: "LOW", description: "First detection of a new radar target" },
    { name: "Track Position Update", code: "TRACK_UPDATE", default_severity: "LOW", description: "Radar target state and position updated" },
    { name: "Track Lost", code: "LOST_TRACK", default_severity: "MEDIUM", description: "Radar target track lost due to inactivity" },
    { name: "Track Anomaly", code: "ANOMALY", default_severity: "HIGH", description: "Sudden speed jump or heading anomaly detected" },
    { name: "Restricted Zone Target", code: "CRITICAL", default_severity: "CRITICAL", description: "Target penetrated restricted zone perimeter" },
    { name: "Threat Level Escalated", code: "THREAT_CHANGE", default_severity: "HIGH", description: "Target threat classification escalated" },
    { name: "Radar Target Alert", code: "RADAR", default_severity: "MEDIUM", description: "General radar detection and surveillance alert" },
    { name: "Radar Track Loss", code: "RADAR_TRACK_LOSS", default_severity: "HIGH", description: "Target track loss notification" },
  ],
  C2_NODE: [
    { name: "C2 Node Offline", code: "NODE_OFFLINE", default_severity: "HIGH", description: "Command and control node heartbeat missed or disconnected" },
    { name: "C2 Node Degraded", code: "NODE_DEGRADED", default_severity: "MEDIUM", description: "Command and control node degraded performance or partial link loss" },
    { name: "C2 Node Online", code: "NODE_ONLINE", default_severity: "LOW", description: "Command and control node restored and operational" },
    { name: "Node Communication Fault", code: "COMMUNICATION_FAULT", default_severity: "HIGH", description: "Subsystem data link communication failure" },
    { name: "System Health Warning", code: "SYSTEM_HEALTH_ALERT", default_severity: "MEDIUM", description: "Infrastructure hardware or resource threshold warning" },
  ],
  DIRECTION_FINDER: [
    { name: "DF Signal Detected", code: "DIRECTION_FINDER", default_severity: "HIGH", description: "Direction finding bearing line signal detected" },
    { name: "DF Line Intersection", code: "DF_INTERSECTION", default_severity: "CRITICAL", description: "Multi-bearing line intersection localized emitter target" },
    { name: "RF Emitter Triangulated", code: "RF_GEOLOCATION", default_severity: "HIGH", description: "Multi-station RF geolocation triangulation estimate" },
    { name: "RF Triangulation Alert", code: "RF_TRIANGULATION", default_severity: "HIGH", description: "RF sensor triangulation event" },
    { name: "DF Bearing Line", code: "DF_BEARING", default_severity: "MEDIUM", description: "Single-station direction finding angle-of-arrival bearing" },
    { name: "DF Track Established", code: "DF_TRACK", default_severity: "MEDIUM", description: "Direction finder continuous bearing track established" },
  ],
  JAMMER: [
    { name: "Jammer Activity Detected", code: "JAMMER", default_severity: "CRITICAL", description: "Electronic warfare RF jamming countermeasure activity" },
    { name: "Jammer Active Emission", code: "JAMMER_ACTIVE", default_severity: "HIGH", description: "Jammer transmitter actively radiating on programmed band" },
    { name: "Jammer System Fault", code: "JAMMER_FAULT", default_severity: "CRITICAL", description: "Jammer power amplifier or RF stage hardware fault" },
    { name: "Jammer Thermal Warning", code: "JAMMER_OVERHEAT", default_severity: "HIGH", description: "Jammer power stage temperature threshold exceeded" },
    { name: "Jammer Frequency Lock Fail", code: "JAMMER_FREQ_FAIL", default_severity: "HIGH", description: "Jammer synthesizer failed to lock on target frequency" },
  ],
  ELECTRIC_FENCE: [
    { name: "Electric Fence Intrusion", code: "ELECTRIC_FENCE", default_severity: "CRITICAL", description: "High voltage perimeter fence intrusion detected" },
    { name: "Fence Zone Intrusion", code: "EF_INTRUSION", default_severity: "CRITICAL", description: "Perimeter fence sensor zone intrusion trigger" },
    { name: "Fence Enclosure Tamper", code: "EF_TAMPER", default_severity: "HIGH", description: "Electric fence energizer lid or enclosure tamper switch opened" },
    { name: "Fence Low Voltage Warning", code: "EF_VOLTAGE_LOW", default_severity: "MEDIUM", description: "Fence return voltage dropped below security threshold" },
    { name: "Fence Mains Power Failure", code: "EF_MAINS_FAIL", default_severity: "HIGH", description: "AC mains supply lost; energizer operating on battery backup" },
    { name: "Fence Wire Cut", code: "EF_CUT", default_severity: "CRITICAL", description: "Fence circuit continuity severed or open circuit detected" },
  ],
  VEHICLE: [
    { name: "Vehicle Overspeed", code: "OVERSPEED", default_severity: "HIGH", description: "Vehicle speed exceeded defined maximum velocity threshold" },
    { name: "Vehicle SOS Panic Alert", code: "SOS", default_severity: "CRITICAL", description: "Vehicle operator panic / SOS emergency switch triggered" },
    { name: "Position Jump Anomaly", code: "POSITION_JUMP", default_severity: "HIGH", description: "Anomalous GPS position jump detected beyond physical limits" },
    { name: "Geofence Entry", code: "GEOFENCE_ENTRY", default_severity: "MEDIUM", description: "Vehicle entered designated boundary or operational zone" },
    { name: "Geofence Exit", code: "GEOFENCE_EXIT", default_severity: "MEDIUM", description: "Vehicle exited designated boundary or operational zone" },
    { name: "Restricted Geofence Breach", code: "GEOFENCE_BREACH", default_severity: "CRITICAL", description: "Unauthorized vehicle entry into restricted perimeter zone" },
    { name: "Geofence Alert Zone", code: "GEOFENCE_ALERT", default_severity: "MEDIUM", description: "Vehicle entry into monitored alert zone" },
  ],
  SIGNAL_ANALYZER: [
    { name: "SMS Threat Detected", code: "SMS_THREAT", default_severity: "HIGH", description: "Suspicious or threatening SMS intercepted by cellular monitoring" },
    { name: "Suspicious Intercept Signal", code: "SIGNAL_LOG", default_severity: "HIGH", description: "Suspicious IMSI/IMEI or rogue cellular broadcast intercepted" },
    { name: "Suspicious CDR Activity", code: "CDR_RECORD", default_severity: "MEDIUM", description: "Anomalous call detail record or spoofed mobile subscriber event" },
    { name: "High Power RF Signal", code: "RF_SIGNAL", default_severity: "HIGH", description: "High power RF transmission detected in protected frequency band" },
    { name: "CRFS RF Spectrum Event", code: "CRFS_EVENT", default_severity: "HIGH", description: "CRFS spectrum monitoring receiver anomaly or threshold event" },
    { name: "Spectrum Anomaly Detected", code: "SPECTRUM_ANOMALY", default_severity: "MEDIUM", description: "Decodio / RF spectrum energy anomaly detected" },
  ],
  VMS: [
    { name: "Video Stream Error", code: "VMS_STREAM_ERROR", default_severity: "HIGH", description: "Camera video stream RTSP / WebRTC ingestion error" },
    { name: "VMS Recording Failure", code: "VMS_RECORDING_FAIL", default_severity: "HIGH", description: "VMS edge / NVR recording pipeline write failure" },
    { name: "VMS Server Connection Lost", code: "VMS_CONNECTION_LOST", default_severity: "CRITICAL", description: "Connection to video management server lost" },
    { name: "VMS Analytics Event", code: "VMS_ANALYTICS_EVENT", default_severity: "MEDIUM", description: "General server-side video analytics event" },
    { name: "VMS Virtual Tripwire", code: "VMS_TRIPWIRE", default_severity: "HIGH", description: "Server-side video tripwire intrusion detection" },
  ],
  PIDS_NODE: [
    { name: "PIDS Perimeter Alarm", code: "PIDS", default_severity: "HIGH", description: "Perimeter Intrusion Detection System alarm condition" },
    { name: "PIDS Sensor Alarm", code: "SENSOR_ALARM", default_severity: "HIGH", description: "PIDS sensor cable disturbance or vibration intrusion" },
    { name: "PIDS Enclosure Tamper", code: "TAMPER_ALARM", default_severity: "HIGH", description: "PIDS processor enclosure or sensor enclosure tamper" },
    { name: "PIDS Diagnostic Fault", code: "DIAGNOSTIC_FAULT", default_severity: "MEDIUM", description: "PIDS hardware diagnostic error or voltage rail deviation" },
    { name: "PIDS Comm Failure", code: "COMMUNICATION_FAIL", default_severity: "CRITICAL", description: "PIDS loop or network manager communication failure" },
    { name: "PIDS Fiber Line Cut", code: "FIBER_CUT", default_severity: "CRITICAL", description: "Fiber-optic sensor cable cut or physical break detected" },
  ],
  CAMERA: [
    { name: "ANPR", code: "ANPR_DETECTED", default_severity: "HIGH", description: "Automatic number plate recognition detection" },
    { name: "Person Fallen", code: "PERSON_FALLEN", default_severity: "HIGH", description: "Person fallen or man-down detection" },
    { name: "Camera Intrusion", code: "INTRUSION_DETECTED", default_severity: "HIGH", description: "Perimeter or zone camera intrusion detection" },
    { name: "Line Crossing", code: "LINE_CROSSING", default_severity: "MEDIUM", description: "Virtual line crossing event" },
    { name: "Motion Detection", code: "MOTION_DETECTED", default_severity: "LOW", description: "Motion detected in camera field of view" },
    { name: "FIRE_DETECTED", code: "FIRE_DETECTED", default_severity: "CRITICAL", description: "Optical camera fire or smoke detection" },
    { name: "CROWD_DETECTED", code: "CROWD_DETECTED", default_severity: "MEDIUM", description: "Crowd gathering or density threshold exceeded" },
    { name: "Camera Offline", code: "CAMERA_OFFLINE", default_severity: "HIGH", description: "Optical camera connectivity lost or heartbeat timed out" },
    { name: "Camera Tampering", code: "CAMERA_TAMPERING", default_severity: "HIGH", description: "Camera lens occlusion, redirection or spray detected" },
  ],
  SAND_BOX: [
    { name: "Simulation Scenario Started", code: "SIMULATION_START", default_severity: "LOW", description: "Simulation scenario execution initiated in sandbox" },
    { name: "Simulation Scenario Stopped", code: "SIMULATION_STOP", default_severity: "LOW", description: "Simulation scenario execution terminated in sandbox" },
    { name: "Simulated High Threat Injected", code: "SIMULATED_THREAT", default_severity: "HIGH", description: "High threat tactical scenario event injected" },
    { name: "Replay Scenario Event", code: "REPLAY_EVENT", default_severity: "LOW", description: "Historical telemetry replay event active" },
  ],
  LIGHT: [
    { name: "Flood Light Fault", code: "LIGHT_FAULT", default_severity: "HIGH", description: "Smart perimeter flood light luminaire hardware fault" },
    { name: "Flood Light Motion Detected", code: "LIGHT_MOTION", default_severity: "LOW", description: "Motion detected by integrated flood light PIR sensor" },
    { name: "Lighting Gateway Offline", code: "GATEWAY_OFFLINE", default_severity: "HIGH", description: "Flood light IoT gateway controller disconnected" },
    { name: "Light Enclosure Tamper", code: "LIGHT_TAMPER", default_severity: "HIGH", description: "Flood light fixture or enclosure tamper switch triggered" },
    { name: "Fence Intrusion Light Activated", code: "FENCE_LIGHT_TRIGGER", default_severity: "MEDIUM", description: "Perimeter flood light triggered by fence zone intrusion" },
  ],
  ACCESS_CONTROL: [
    { name: "Access Granted", code: "GRANTED", default_severity: "LOW", description: "Biometric or credential authentication successful" },
    { name: "Access Denied", code: "DENIED", default_severity: "HIGH", description: "Unauthorized access attempt; credential rejected" },
    { name: "Door Forced Open", code: "FORCED_OPEN", default_severity: "CRITICAL", description: "Door forced open without authorized credential release" },
    { name: "Tailgating Detected", code: "TAILGATE", default_severity: "HIGH", description: "Tailgating or multiple persons entering on single credential" },
    { name: "Unregistered Face Detected", code: "UNREGISTERED_FACE", default_severity: "HIGH", description: "Unregistered face detected at biometric terminal" },
    { name: "Door Held Open Alarm", code: "DOOR_HELD_OPEN", default_severity: "MEDIUM", description: "Door sensor open longer than configured duration" },
    { name: "Access Control Event", code: "ACCESS_CONTROL", default_severity: "LOW", description: "General access control terminal notification" },
  ],
};

export type PredefinedCameraType = PredefinedType;
export const PREDEFINED_CAMERA_ALERT_TYPES: PredefinedType[] = MODULE_ALERT_TYPES.CAMERA;

// ─── Subcomponent: Alert Type Modal ──────────────────────────────────────────

function AlertTypeModal({
  isOpen,
  onClose,
  onSave,
  initialData,
  initialModuleId,
  modules,
  severities,
  existingAlertTypes = [],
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
  existingAlertTypes: AlertType[];
  isSubmitting: boolean;
  theme: any;
  isDark: boolean;
}) {
  const [moduleId, setModuleId] = useState(
    initialData?.module_id || initialModuleId || modules[0]?.id || "CAMERA"
  );

  // Predefined alert types for the current module
  const currentPredefined = useMemo(() => {
    return MODULE_ALERT_TYPES[moduleId] || [];
  }, [moduleId]);

  const currentPredefinedCodesSet = useMemo(() => {
    return new Set(currentPredefined.map((p) => p.code.toUpperCase()));
  }, [currentPredefined]);

  // Existing custom alert types in DB for the current module
  const currentCustomAlertTypes = useMemo(() => {
    return existingAlertTypes.filter(
      (t) => t.module_id === moduleId && !currentPredefinedCodesSet.has(t.code.toUpperCase())
    );
  }, [existingAlertTypes, moduleId, currentPredefinedCodesSet]);

  // Helper to resolve initial selection for current module
  const getInitialSelection = (): string => {
    if (initialData && initialData.module_id === moduleId) {
      return initialData.code;
    }
    if (currentPredefined.length > 0) {
      return currentPredefined[0].code;
    }
    return "__CUSTOM__";
  };

  const isInitialCustom =
    initialData &&
    initialData.module_id === moduleId &&
    !currentPredefinedCodesSet.has(initialData.code.toUpperCase());

  const [typeSelection, setTypeSelection] = useState<string>(getInitialSelection());
  const [customName, setCustomName] = useState(isInitialCustom ? initialData.name : "");
  const [customCode, setCustomCode] = useState(isInitialCustom ? initialData.code : "");

  // Common/Standard fields
  const [name, setName] = useState(
    initialData?.name || (currentPredefined.length > 0 ? currentPredefined[0].name : "")
  );
  const [code, setCode] = useState(
    initialData?.code || (currentPredefined.length > 0 ? currentPredefined[0].code : "")
  );
  const [description, setDescription] = useState(initialData?.description || "");
  const [severityId, setSeverityId] = useState(
    initialData?.severity_id || severities[0]?.id || ""
  );
  const [isActive, setIsActive] = useState(initialData?.is_active ?? true);
  const [autoGenCode, setAutoGenCode] = useState(!initialData);

  // Helper to resolve severity ID by code or fallback
  const getSeverityIdByCode = (sevCode?: string): string => {
    if (!sevCode) return severities[0]?.id || "";
    const match = severities.find((s) => s.code.toUpperCase() === sevCode.toUpperCase());
    return match ? match.id : severities[0]?.id || "";
  };

  // Initialize severity/description if first predefined type already exists in DB
  useEffect(() => {
    if (!initialData && typeSelection !== "__CUSTOM__") {
      const existing = existingAlertTypes.find(
        (t) => t.module_id === moduleId && t.code.toUpperCase() === typeSelection.toUpperCase()
      );
      if (existing) {
        setSeverityId(existing.severity_id);
        if (existing.description) setDescription(existing.description);
        setIsActive(existing.is_active);
      } else {
        const predefined = currentPredefined.find((p) => p.code === typeSelection);
        if (predefined) {
          setSeverityId(getSeverityIdByCode(predefined.default_severity));
          if (predefined.description) setDescription(predefined.description);
        }
      }
    }
  }, []);

  const handleTypeSelectionChange = (val: string) => {
    setTypeSelection(val);
    if (val === "__CUSTOM__") {
      setCustomName("");
      setCustomCode("");
      setAutoGenCode(true);
      setDescription("");
      setIsActive(true);
      setSeverityId(severities[0]?.id || "");
    } else {
      const predefined = currentPredefined.find((p) => p.code === val);
      if (predefined) {
        setName(predefined.name);
        setCode(predefined.code);
        const existing = existingAlertTypes.find(
          (t) => t.module_id === moduleId && t.code.toUpperCase() === predefined.code.toUpperCase()
        );
        if (existing) {
          setSeverityId(existing.severity_id);
          setDescription(existing.description || "");
          setIsActive(existing.is_active);
        } else {
          setSeverityId(getSeverityIdByCode(predefined.default_severity));
          setDescription(predefined.description || "");
          setIsActive(true);
        }
      } else {
        const customType = currentCustomAlertTypes.find((c) => c.code === val);
        if (customType) {
          setName(customType.name);
          setCode(customType.code);
          setCustomName(customType.name);
          setCustomCode(customType.code);
          setSeverityId(customType.severity_id);
          setDescription(customType.description || "");
          setIsActive(customType.is_active);
        }
      }
    }
  };

  const handleCustomNameChange = (val: string) => {
    setCustomName(val);
    if (autoGenCode) {
      const generated = `${moduleId}_${val
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")}`;
      setCustomCode(generated);
    }
  };

  const handleModuleChange = (newMod: string) => {
    setModuleId(newMod);
    const newPredefined = MODULE_ALERT_TYPES[newMod] || [];
    const newPredefinedCodes = new Set(newPredefined.map((p) => p.code.toUpperCase()));
    const newCustom = existingAlertTypes.filter(
      (t) => t.module_id === newMod && !newPredefinedCodes.has(t.code.toUpperCase())
    );

    if (newPredefined.length > 0) {
      const first = newPredefined[0];
      setTypeSelection(first.code);
      setName(first.name);
      setCode(first.code);
      const existing = existingAlertTypes.find(
        (t) => t.module_id === newMod && t.code.toUpperCase() === first.code.toUpperCase()
      );
      if (existing) {
        setSeverityId(existing.severity_id);
        setDescription(existing.description || "");
        setIsActive(existing.is_active);
      } else {
        setSeverityId(getSeverityIdByCode(first.default_severity));
        setDescription(first.description || "");
        setIsActive(true);
      }
    } else if (newCustom.length > 0) {
      const firstCustom = newCustom[0];
      setTypeSelection(firstCustom.code);
      setName(firstCustom.name);
      setCode(firstCustom.code);
      setCustomName(firstCustom.name);
      setCustomCode(firstCustom.code);
      setSeverityId(firstCustom.severity_id);
      setDescription(firstCustom.description || "");
      setIsActive(firstCustom.is_active);
    } else {
      setTypeSelection("__CUSTOM__");
      setCustomName("");
      setCustomCode("");
      setAutoGenCode(true);
      setDescription("");
      setIsActive(true);
      setSeverityId(severities[0]?.id || "");
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!severityId) {
      toast.error("Please select a severity level");
      return;
    }

    if (typeSelection === "__CUSTOM__") {
      const trimmedName = customName.trim();
      const trimmedCode = customCode.trim().toUpperCase().replace(/\s+/g, "_");

      if (!trimmedName) {
        toast.error("Custom alert type name is required");
        return;
      }
      if (!trimmedCode) {
        toast.error("Alert code is required");
        return;
      }

      // Duplicate code validation
      const codeConflict = existingAlertTypes.find(
        (t) => (!initialData || t.id !== initialData.id) && t.code.toUpperCase() === trimmedCode
      );
      if (codeConflict) {
        toast.error(`Alert type with code "${trimmedCode}" already exists`);
        return;
      }

      // Duplicate name within same module validation
      const nameConflict = existingAlertTypes.find(
        (t) =>
          (!initialData || t.id !== initialData.id) &&
          t.module_id === moduleId &&
          t.name.toLowerCase() === trimmedName.toLowerCase()
      );
      if (nameConflict) {
        toast.error(`Alert type with name "${trimmedName}" already exists for module ${moduleId}`);
        return;
      }

      onSave({
        id: initialData?.id,
        module_id: moduleId,
        name: trimmedName,
        code: trimmedCode,
        description: description.trim(),
        severity_id: severityId,
        is_active: isActive,
      });
    } else {
      // Predefined or existing custom
      const predefined = currentPredefined.find((p) => p.code === typeSelection);
      const selectedName = predefined ? predefined.name : name;
      const selectedCode = predefined ? predefined.code : code;

      // Check if there is an existing alert type with this code in DB
      const existing = existingAlertTypes.find(
        (t) => t.module_id === moduleId && t.code.toUpperCase() === selectedCode.toUpperCase()
      );

      onSave({
        id: initialData?.id || existing?.id,
        module_id: moduleId,
        name: selectedName,
        code: selectedCode,
        description: description.trim(),
        severity_id: severityId,
        is_active: isActive,
      });
    }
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
                cursor: "pointer",
              }}
            >
              {modules.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.category})
                </option>
              ))}
            </select>
          </div>

          {/* Module Alert Type Dropdown (Predefined + Custom items + Custom Creator) */}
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
              Alert Type <span style={{ color: "#ef4444" }}>*</span>
            </label>
            <select
              value={typeSelection}
              onChange={(e) => handleTypeSelectionChange(e.target.value)}
              style={{
                width: "100%",
                padding: "9px 12px",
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
              {currentPredefined.map((pt) => (
                <option key={pt.code} value={pt.code}>
                  {pt.name}
                </option>
              ))}
              {currentCustomAlertTypes.map((ct) => (
                <option key={ct.code} value={ct.code}>
                  {ct.name} (Custom)
                </option>
              ))}
              <option disabled value="__SEPARATOR__">
                ────────────────────
              </option>
              <option value="__CUSTOM__">Custom</option>
            </select>
          </div>

          {/* If "Custom" is selected, render Custom Alert Type Name and Alert Code */}
          {typeSelection === "__CUSTOM__" ? (
            <>
              {/* Custom Alert Type Name */}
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
                  Custom Alert Type Name <span style={{ color: "#ef4444" }}>*</span>
                </label>
                <input
                  type="text"
                  value={customName}
                  onChange={(e) => handleCustomNameChange(e.target.value)}
                  placeholder="Enter alert type name"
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

              {/* Custom Alert Code */}
              <div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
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
                    {autoGenCode ? "Auto-generating" : "Manual code"}
                  </button>
                </div>
                <input
                  type="text"
                  value={customCode}
                  onChange={(e) => {
                    setAutoGenCode(false);
                    setCustomCode(e.target.value.toUpperCase().replace(/\s+/g, "_"));
                  }}
                  placeholder="Enter unique alert code"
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
            </>
          ) : (
            /* Predefined / Existing Runtime Code Display */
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
                Runtime Alert Code
              </label>
              <div
                style={{
                  padding: "9px 12px",
                  borderRadius: 8,
                  background: isDark ? "rgba(17,193,202,0.06)" : "#f1f5f9",
                  border: `1px solid ${
                    isDark ? "rgba(17,193,202,0.25)" : theme.colors.border
                  }`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <code
                  style={{
                    fontSize: 12,
                    fontFamily: "'JetBrains Mono', monospace",
                    color: ACCENT,
                    fontWeight: 600,
                  }}
                >
                  {code}
                </code>
                <span
                  style={{
                    fontSize: 11,
                    color: theme.colors.textSecondary,
                    background: isDark ? "rgba(255,255,255,0.06)" : "#e2e8f0",
                    padding: "2px 6px",
                    borderRadius: 4,
                  }}
                >
                  Canonical Code
                </span>
              </div>
            </div>
          )}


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
                cursor: "pointer",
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
