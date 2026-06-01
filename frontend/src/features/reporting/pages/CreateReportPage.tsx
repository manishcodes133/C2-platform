import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { previewReport, generateReport } from "../services/reportingApi";
import type { CreateReportPayload, ReportFormat } from "../types/reporting.types";

export default function CreateReportPage() {
  const navigate = useNavigate();

  const [format, setFormat] = useState<ReportFormat>("PDF");
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [loading, setLoading] = useState(false);

  const [form, setForm] = useState({
    name: "",
    type: "Alert Analysis Report",
    description: "",
    module: "ALL MODULES",
    severity: "ALL SEVERITY",
    status: "ALL STATUS",
    sector: "ALL SECTORS",
    fromDate: "",
    toDate: "",
    frequency: "Daily",
    time: "12:00",
  });

  const updateForm = (key: string, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const buildPayload = (): CreateReportPayload => ({
    name: form.name,
    type: form.type,
    description: form.description,
    module: form.module,
    severity: form.severity,
    status: form.status,
    sector: form.sector,
    fromDate: form.fromDate,
    toDate: form.toDate,
    format,
    schedule: {
      enabled: scheduleEnabled,
      frequency: scheduleEnabled ? form.frequency : null,
      time: scheduleEnabled ? form.time : null,
    },
  });

  const handlePreview = async () => {
    try {
      setLoading(true);
      const payload = buildPayload();
      const previewData = await previewReport(payload);

      navigate("/operator/reporting/preview", {
        state: {
          payload,
          previewData,
        },
      });
    } catch (error) {
      console.error("Preview report failed:", error);
      alert("Failed to preview report");
    } finally {
      setLoading(false);
    }
  };

  const handleGenerate = async () => {
    try {
      setLoading(true);
      const payload = buildPayload();
const result = await generateReport(payload);

      navigate("/operator/reporting/success", {
        state: {
          payload,
          result,
        },
      });
    } catch (error) {
      console.error("Generate report failed:", error);
      alert("Failed to generate report");
    } finally {
      setLoading(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    width: "100%",
    height: 42,
    background: "rgba(8,18,34,0.9)",
    border: "1px solid rgba(45,212,255,0.18)",
    borderRadius: 10,
    color: "#EAF7FF",
    padding: "0 14px",
    outline: "none",
    fontSize: 13,
  };

  const labelStyle: React.CSSProperties = {
    fontSize: 12,
    color: "#9DB7C8",
    marginBottom: 8,
    fontWeight: 600,
  };

  const cardStyle: React.CSSProperties = {
    background:
      "linear-gradient(180deg, rgba(13,27,48,0.95), rgba(7,16,31,0.95))",
    border: "1px solid rgba(45,212,255,0.14)",
    borderRadius: 16,
    padding: 22,
    boxShadow: "0 14px 35px rgba(0,0,0,0.35)",
  };

  const SectionTitle = ({ number, title }: { number: number; title: string }) => (
    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 18 }}>
      <div
        style={{
          width: 22,
          height: 22,
          borderRadius: "50%",
          background: "linear-gradient(135deg,#11C1CA,#38E8FF)",
          color: "#03121F",
          fontSize: 12,
          fontWeight: 900,
          display: "grid",
          placeItems: "center",
        }}
      >
        {number}
      </div>
      <h3 style={{ margin: 0, color: "#EAF7FF", fontSize: 15 }}>{title}</h3>
    </div>
  );

  return (
    <div
      style={{
        minHeight: "100vh",
        background:
          "radial-gradient(circle at top right, rgba(17,193,202,0.14), transparent 28%), #06101E",
        color: "#EAF7FF",
        padding: 28,
      }}
    >
      <div style={{ maxWidth: 1200, margin: "0 auto" }}>
        <button
          onClick={() => navigate("/operator/reporting")}
          style={{
            background: "rgba(255,255,255,0.04)",
            border: "1px solid rgba(255,255,255,0.12)",
            color: "#9DB7C8",
            borderRadius: 10,
            padding: "10px 14px",
            cursor: "pointer",
            marginBottom: 20,
          }}
        >
          ← Back to Reporting
        </button>

        <h1 style={{ margin: 0, fontSize: 26 }}>Create New Report</h1>
        <p style={{ marginTop: 8, color: "#8FA8B8", fontSize: 13 }}>
          Generate reports from backend operational data.
        </p>

        <div style={{ display: "grid", gap: 18, marginTop: 24 }}>
          <section style={cardStyle}>
            <SectionTitle number={1} title="Basic Details" />

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 18 }}>
              <div>
                <div style={labelStyle}>Report Name *</div>
                <input
                  style={inputStyle}
                  placeholder="e.g. Critical Radar Alert Report"
                  value={form.name}
                  onChange={(e) => updateForm("name", e.target.value)}
                />
              </div>

              <div>
                <div style={labelStyle}>Report Type *</div>
                <select
                  style={inputStyle}
                  value={form.type}
                  onChange={(e) => updateForm("type", e.target.value)}
                >
                  <option>Alert Analysis Report</option>
                  <option>Operational Summary Report</option>
                  <option>Mission Activity Report</option>
                  <option>Device Health Report</option>
                  <option>Incident Response Report</option>
                  <option>Geospatial Activity Report</option>
                  <option>Audit Log Report</option>
                </select>
              </div>
            </div>

            <div style={{ marginTop: 18 }}>
              <div style={labelStyle}>Description</div>
              <textarea
                style={{
                  ...inputStyle,
                  height: 82,
                  paddingTop: 12,
                  fontFamily: "inherit",
                }}
                placeholder="Enter report description"
                value={form.description}
                onChange={(e) => updateForm("description", e.target.value)}
              />
            </div>
          </section>

          <section style={cardStyle}>
            <SectionTitle number={2} title="Data Scope" />

            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 18 }}>
              <div>
                <div style={labelStyle}>Module</div>
                <select
                  style={inputStyle}
                  value={form.module}
                  onChange={(e) => updateForm("module", e.target.value)}
                >
                  <option>ALL MODULES</option>
                  <option>RADAR</option>
                  <option>DIRECTION_FINDER</option>
                  <option>JAMMER</option>
                  <option>TEMPERATURE</option>
                </select>
              </div>

              <div>
                <div style={labelStyle}>Severity</div>
                <select
                  style={inputStyle}
                  value={form.severity}
                  onChange={(e) => updateForm("severity", e.target.value)}
                >
                  <option>ALL SEVERITY</option>
                  <option>CRITICAL</option>
                  <option>HIGH</option>
                  <option>MEDIUM</option>
                  <option>LOW</option>
                </select>
              </div>

              <div>
                <div style={labelStyle}>Status</div>
                <select
                  style={inputStyle}
                  value={form.status}
                  onChange={(e) => updateForm("status", e.target.value)}
                >
                  <option>ALL STATUS</option>
                  <option>NEW</option>
                  <option>ACKNOWLEDGED</option>
                  <option>IN_PROGRESS</option>
                  <option>RESOLVED</option>
                  <option>CLOSED</option>
                </select>
              </div>

              <div>
                <div style={labelStyle}>Sector</div>
                <select
                  style={inputStyle}
                  value={form.sector}
                  onChange={(e) => updateForm("sector", e.target.value)}
                >
                  <option>ALL SECTORS</option>
                  <option>SECTOR_ALPHA</option>
                  <option>SECTOR_BRAVO</option>
                  <option>SECTOR_CHARLIE</option>
                </select>
              </div>
            </div>
          </section>

      <section style={cardStyle}>
  <SectionTitle number={3} title=" Date & Time Range" />

  <div
    style={{
      display: "grid",
      gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))",
      gap: 20,
      marginTop: 18,
    }}
  >
    {/* FROM DATE */}
    <div>
      <div
        style={{
          ...labelStyle,
          marginBottom: 8,
          color: "#CFE8F3",
          fontWeight: 600,
          fontSize: 13,
        }}
      >
        From Date & Time
      </div>

      <input
        type="datetime-local"
        value={form.fromDate}
        onChange={(e) => updateForm("fromDate", e.target.value)}
        style={{
          ...inputStyle,
          width: "100%",
          background: "rgba(255,255,255,0.05)",
          border: "1px solid rgba(17,193,202,0.35)",
          color: "#FFFFFF",
          height: 52,
          borderRadius: 12,
          padding: "0 14px",
          fontSize: 14,
          fontWeight: 500,
          outline: "none",
          boxSizing: "border-box",
          backdropFilter: "blur(10px)",
          WebkitBackdropFilter: "blur(10px)",
          boxShadow: "0 0 12px rgba(17,193,202,0.08)",
          transition: "all 0.25s ease",
          cursor: "pointer",
          colorScheme: "dark",
          appearance: "none",
          WebkitAppearance: "none",
        }}
      />
    </div>

    {/* TO DATE */}
    <div>
      <div
        style={{
          ...labelStyle,
          marginBottom: 8,
          color: "#CFE8F3",
          fontWeight: 600,
          fontSize: 13,
        }}
      >
        To Date & Time
      </div>

      <input
        type="datetime-local"
        value={form.toDate}
        onChange={(e) => updateForm("toDate", e.target.value)}
        style={{
          ...inputStyle,
          width: "100%",
          background: "rgba(255,255,255,0.05)",
          border: "1px solid rgba(17,193,202,0.35)",
          color: "#FFFFFF",
          height: 52,
          borderRadius: 12,
          padding: "0 14px",
          fontSize: 14,
          fontWeight: 500,
          outline: "none",
          boxSizing: "border-box",
          backdropFilter: "blur(10px)",
          WebkitBackdropFilter: "blur(10px)",
          boxShadow: "0 0 12px rgba(17,193,202,0.08)",
          transition: "all 0.25s ease",
          cursor: "pointer",
          colorScheme: "dark",
          appearance: "none",
          WebkitAppearance: "none",
        }}
      />
    </div>
  </div>

  {/* QUICK FILTERS */}
  <div
    style={{
      display: "flex",
      gap: 12,
      marginTop: 22,
      flexWrap: "wrap",
    }}
  >
    {[
      { label: "Last 1 Hour", hours: 1 },
      { label: "Last 6 Hours", hours: 6 },
      { label: "Last 24 Hours", hours: 24 },
      { label: "Last 7 Days", hours: 168 },
    ].map((item) => (
      <button
        key={item.label}
        type="button"
        onClick={() => {
          const now = new Date();

          const past = new Date(
            now.getTime() - item.hours * 60 * 60 * 1000
          );

          updateForm(
            "fromDate",
            past.toISOString().slice(0, 16)
          );

          updateForm(
            "toDate",
            now.toISOString().slice(0, 16)
          );
        }}
        style={{
          padding: "10px 16px",
          borderRadius: 10,
          border: "1px solid rgba(17,193,202,0.25)",
          background: "rgba(17,193,202,0.08)",
          color: "#11C1CA",
          cursor: "pointer",
          fontWeight: 700,
          fontSize: 12,
          transition: "all 0.25s ease",
          boxShadow: "0 0 10px rgba(17,193,202,0.08)",
        }}
      >
        {item.label}
      </button>
    ))}
  </div>
</section>

          <section style={cardStyle}>
            <SectionTitle number={4} title="Output Format" />

            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 18 }}>
              {(["PDF", "EXCEL", "CSV"] as ReportFormat[]).map((item) => (
                <button
                  key={item}
                  onClick={() => setFormat(item)}
                  style={{
                    padding: 18,
                    borderRadius: 14,
                    cursor: "pointer",
                    background:
                      format === item
                        ? "rgba(17,193,202,0.18)"
                        : "rgba(255,255,255,0.04)",
                    border:
                      format === item
                        ? "1px solid rgba(56,232,255,0.75)"
                        : "1px solid rgba(255,255,255,0.1)",
                    color: "#EAF7FF",
                    textAlign: "left",
                  }}
                >
                  <strong>{item}</strong>
                  <div style={{ color: "#8FA8B8", fontSize: 12, marginTop: 6 }}>
                    {item === "PDF"
                      ? "Portable Document Format"
                      : item === "EXCEL"
                      ? "Microsoft Excel File"
                      : "Comma Separated Values"}
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* <section style={cardStyle}>
            <SectionTitle number={5} title="Schedule Report" />

            <div style={{ display: "grid", gridTemplateColumns: "180px 1fr 1fr", gap: 18 }}>
              <div>
                <div style={labelStyle}>Enable Schedule</div>
                <input
                  type="checkbox"
                  checked={scheduleEnabled}
                  onChange={(e) => setScheduleEnabled(e.target.checked)}
                />
              </div>

              <div>
                <div style={labelStyle}>Frequency</div>
                <select
                  disabled={!scheduleEnabled}
                  style={inputStyle}
                  value={form.frequency}
                  onChange={(e) => updateForm("frequency", e.target.value)}
                >
                  <option>Daily</option>
                  <option>Weekly</option>
                  <option>Monthly</option>
                </select>
              </div>

              <div>
                <div style={labelStyle}>Time</div>
                <input
                  disabled={!scheduleEnabled}
                  type="time"
                  style={inputStyle}
                  value={form.time}
                  onChange={(e) => updateForm("time", e.target.value)}
                />
              </div>
            </div>
          </section> */}

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 14 }}>
            <button
              onClick={() => navigate("/operator/reporting")}
              style={{
                height: 44,
                padding: "0 24px",
                borderRadius: 10,
                border: "1px solid rgba(255,255,255,0.13)",
                background: "rgba(255,255,255,0.08)",
                color: "#EAF7FF",
                cursor: "pointer",
              }}
            >
              Cancel
            </button>

            <button
              onClick={handlePreview}
              disabled={loading}
              style={{
                height: 44,
                padding: "0 24px",
                borderRadius: 10,
                border: "1px solid rgba(17,193,202,0.65)",
                background: "rgba(17,193,202,0.08)",
                color: "#38E8FF",
                cursor: "pointer",
                fontWeight: 800,
              }}
            >
              {loading ? "Loading..." : "Preview Report"}
            </button>

            <button
              onClick={handleGenerate}
              disabled={loading || !form.name || !form.fromDate || !form.toDate}
              style={{
                height: 44,
                padding: "0 26px",
                borderRadius: 10,
                border: "none",
                background: "linear-gradient(135deg,#11C1CA,#4F7CFF)",
                color: "#FFFFFF",
                cursor: "pointer",
                fontWeight: 900,
              }}
            >
              {loading ? "Generating..." : "Generate Report"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}