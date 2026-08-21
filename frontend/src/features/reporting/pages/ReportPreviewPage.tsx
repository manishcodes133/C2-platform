// import { useLocation, useNavigate } from "react-router-dom";
// import { generateReport } from "../services/reportingApi";
// import type { CreateReportPayload } from "../types/reporting.types";
// import { useState } from "react";

// export default function ReportPreviewPage() {
//   const navigate = useNavigate();
//   const location = useLocation();

//   const payload = location.state?.payload as CreateReportPayload | undefined;
//   const previewData = location.state?.previewData;

//   const [loading, setLoading] = useState(false);
// const [result, setResult] = useState<any>(null);
//   if (!payload) {
//     return (
//       <div style={{ padding: 40, background: "#151618", minHeight: "100vh", color: "#fff" }}>
//         No preview data found.
//       </div>
//     );
//   }

//   const handleGenerate = async () => {
//     try {
//       setLoading(true);
//       const result = await generateReport(payload);

//       navigate("/operator/reporting/success", {
//         state: {
//           payload,
//           result,
//         },
//       });
//     } catch (error) {
//       console.error(error);
//       alert("Failed to generate report");
//     } finally {
//       setLoading(false);
//     }
//   };

//   const rowStyle: React.CSSProperties = {
//     display: "grid",
//     gridTemplateColumns: "120px 1fr",
//     gap: 12,
//     padding: "10px 0",
//     borderBottom: "1px solid rgba(255,255,255,0.08)",
//     fontSize: 13,
//   };

//   return (
//     <div
//       style={{
//         minHeight: "100vh",
//         background:
//           "radial-gradient(circle at top right, rgba(17,193,202,0.12), transparent 30%), #06101E",
//         color: "#EAF7FF",
//         padding: 28,
//       }}
//     >
//       <h1 style={{ margin: 0, fontSize: 24 }}>Preview Report</h1>
//       <p style={{ color: "#8FA8B8", fontSize: 13 }}>
//         Reporting &gt; Create New Report &gt; Preview
//       </p>

//       <div
//         style={{
//           display: "grid",
//           gridTemplateColumns: "280px 1fr",
//           gap: 22,
//           marginTop: 24,
//         }}
//       >
//         <aside
//           style={{
//             background: "rgba(13,27,48,0.95)",
//             border: "1px solid rgba(45,212,255,0.14)",
//             borderRadius: 16,
//             padding: 20,
//           }}
//         >
//           <h3 style={{ marginTop: 0 }}>Report Summary</h3>

//           {[
//             ["Report Name", payload.name],
//             ["Report Type", payload.type],
//             ["Module", payload.module],
//             ["Severity", payload.severity],
//             ["Status", payload.status],
//             ["Sector", payload.sector],
//             ["Time Range", `${payload.fromDate} - ${payload.toDate}`],
//             ["Format", payload.format],
//           ].map(([label, value]) => (
//             <div key={label} style={rowStyle}>
//               <span style={{ color: "#8FA8B8" }}>{label}</span>
//               <strong>{value}</strong>
//             </div>
//           ))}
//         </aside>

//         <main
//           style={{
//             background: "#00122e",
//             color: "#49ecf2",
//             borderRadius: 12,
//             padding: 34,
//             minHeight: 520,
//             boxShadow: "0 20px 60px rgba(0,0,0,0.35)",
//           }}
//         >
//           <h2 style={{ textAlign: "center", marginBottom: 4 }}>{payload.name}</h2>
//           <p style={{ textAlign: "center", color: "#6B7280", marginTop: 0 }}>
//             {payload.fromDate} - {payload.toDate}
//           </p>

//           <div
//             style={{
//               display: "grid",
//               gridTemplateColumns: "repeat(4, 1fr)",
//               gap: 14,
//               marginTop: 32,
//             }}
//           >
//             {[
//               ["Total Alerts", previewData?.totalRecords ?? 23],
//               ["Critical Alerts", 18],
//               ["Resolved Alerts", 16],
//               ["Active Alerts", 2],
//             ].map(([label, value]) => (
//               <div
//                 key={label}
//                 style={{
//                   border: "1px solid #E5E7EB",
//                   borderRadius: 10,
//                   padding: 14,
//                   background: "#F9FAFB",
//                 }}
//               >
//                 <div style={{ fontSize: 12, color: "#6B7280" }}>{label}</div>
//                 <div style={{ fontSize: 22, fontWeight: 900 }}>{value}</div>
//               </div>
//             ))}
//           </div>

//           <h3 style={{ marginTop: 34 }}>Top Alerts</h3>

//           <table
//             style={{
//               width: "100%",
//               borderCollapse: "collapse",
//               fontSize: 13,
//             }}
//           >
//             <thead>
//               <tr style={{ background: "#F3F4F6" }}>
//                 <th style={th}>Time</th>
//                 <th style={th}>Alert</th>
//                 <th style={th}>Severity</th>
//                 <th style={th}>Status</th>
//                 <th style={th}>Source</th>
//                 <th style={th}>Sector</th>
//               </tr>
//             </thead>
//         <tbody>
//   {(previewData?.previewRows ?? []).map((row: any, index: number) => (
//     <tr key={index}>
//       <td style={td}>{new Date(row.date_time).toLocaleTimeString()}</td>
//       <td style={td}>{row.alert}</td>
//       <td style={{ ...td, color: getSeverityColor(row.severity), fontWeight: 800 }}>
//         {row.severity}
//       </td>
//       <td style={{ ...td, color: getStatusColor(row.status), fontWeight: 700 }}>
//         {row.status}
//       </td>
//       <td style={td}>{row.source}</td>
//       <td style={td}>{payload.sector}</td>
//     </tr>
//   ))}
// </tbody>
//           </table>
//         </main>
//       </div>

//       <div style={{ display: "flex", justifyContent: "space-between", marginTop: 24 }}>
//         <button
//           onClick={() => navigate("/operator/reporting/create", { state: { payload } })}
//           style={secondaryBtn}
//         >
//           ← Back
//         </button>

//         <div style={{ display: "flex", gap: 12 }}>
//           {/* <button style={secondaryBtn}>Download Preview</button> */}
//           <button onClick={handleGenerate} disabled={loading} style={primaryBtn}>
//             {loading ? "Generating..." : "Generate Report"}
//           </button>
//         </div>
//       </div>
//     </div>
//   );
// }

// const th: React.CSSProperties = {
//   textAlign: "left",
//   padding: 12,
//   borderBottom: "1px solid #E5E7EB",
// };

// const secondaryBtn: React.CSSProperties = {
//   height: 42,
//   padding: "0 20px",
//   borderRadius: 10,
//   border: "1px solid rgba(45,212,255,0.35)",
//   background: "rgba(255,255,255,0.06)",
//   color: "#EAF7FF",
//   cursor: "pointer",
//   fontWeight: 800,
// };

// const primaryBtn: React.CSSProperties = {
//   height: 42,
//   padding: "0 22px",
//   borderRadius: 10,
//   border: "none",
//   background: "linear-gradient(135deg,#11C1CA,#4F7CFF)",
//   color: "#fff",
//   cursor: "pointer",
//   fontWeight: 900,
// };
// const td: React.CSSProperties = {
//   padding: 12,
//   borderBottom: "1px solid rgba(255,255,255,0.08)",
//   color: "#FFFFFF",
//   fontWeight: 500,
// };

// const getSeverityColor = (severity?: string) => {
//   switch (severity?.toLowerCase()) {
//     case "critical":
//       return "#DC2626";
//     case "high":
//       return "#EA580C";
//     case "medium":
//       return "#CA8A04";
//     case "low":
//       return "#16A34A";
//     default:
//       return "#FFFFFF";
//   }
// };

// const getStatusColor = (status?: string) => {
//   return status?.toLowerCase() === "resolved" ? "#16A34A" : "#2563EB";
// };


import { useLocation, useNavigate } from "react-router-dom";
import { generateReport } from "../services/reportingApi";
import type { CreateReportPayload } from "../types/reporting.types";
import { useState } from "react";

export default function ReportPreviewPage() {
  const navigate = useNavigate();
  const location = useLocation();

  const payload = location.state?.payload as CreateReportPayload | undefined;
  const previewData = location.state?.previewData;

  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any>(null);
  if (!payload) {
    return (
      <div style={{ padding: 40, background: "#151618", minHeight: "100vh", color: "#fff" }}>
        No preview data found.
      </div>
    );
  }

  //   const handleGenerate = async () => {
  //     try {
  //       setLoading(true);
  // const blob = await generateReport(payload);

  // const url = window.URL.createObjectURL(blob);

  // window.open(url, "_blank");
  //       navigate("/operator/reporting/success", {
  //         state: {
  //           payload,
  //           result,
  //         },
  //       });
  //     } catch (error) {
  //       console.error(error);
  //       alert("Failed to generate report");
  //     } finally {
  //       setLoading(false);
  //     }
  //   };

  const handleGenerate = async () => {
    try {
      setLoading(true);

      const blob = await generateReport(payload);

      const fileUrl = window.URL.createObjectURL(blob);

      const fileName = `${payload.name || "report"}.${payload.format?.toLowerCase() === "excel"
          ? "xlsx"
          : payload.format?.toLowerCase() || "pdf"
        }`;

      navigate("/operator/reporting/success", {
        state: {
          payload,
          result: {
            message: "Report generated successfully",
            fileUrl,
            fileName,
            generatedAt: new Date().toLocaleString(),
            format: payload.format,
            name: payload.name,
          },
        },
      });
    } catch (error) {
      console.error(error);
      alert("Failed to generate report");
    } finally {
      setLoading(false);
    }
  };

  const rowStyle: React.CSSProperties = {
    display: "grid",
    gridTemplateColumns: "120px 1fr",
    gap: 12,
    padding: "10px 0",
    borderBottom: "1px solid rgba(255,255,255,0.08)",
    fontSize: 13,
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        background:
          "radial-gradient(circle at top right, rgba(17,193,202,0.12), transparent 30%), #06101E",
        color: "#EAF7FF",
        padding: 28,
      }}
    >
      <h1 style={{ margin: 0, fontSize: 24 }}>Preview Report</h1>
      <p style={{ color: "#8FA8B8", fontSize: 13 }}>
        Reporting &gt; Create New Report &gt; Preview
      </p>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "280px 1fr",
          gap: 22,
          marginTop: 24,
        }}
      >
        <aside
          style={{
            background: "rgba(13,27,48,0.95)",
            border: "1px solid rgba(45,212,255,0.14)",
            borderRadius: 16,
            padding: 20,
          }}
        >
          <h3 style={{ marginTop: 0 }}>Report Summary</h3>

          {[
            ["Report Name", payload.name],
            ["Report Type", payload.type],
            ["Module", payload.module],
            ["Severity", payload.severity],
            ["Status", payload.status],
            ["Sector", payload.sector],
            ["Time Range", `${payload.fromDate} - ${payload.toDate}`],
            ["Format", payload.format],
          ].map(([label, value]) => (
            <div key={label} style={rowStyle}>
              <span style={{ color: "#8FA8B8" }}>{label}</span>
              <strong>{value}</strong>
            </div>
          ))}
        </aside>

        <main
          style={{
            background: "#00122e",
            color: "#49ecf2",
            borderRadius: 12,
            padding: 34,
            minHeight: 520,
            boxShadow: "0 20px 60px rgba(0,0,0,0.35)",
          }}
        >
          <h2 style={{ textAlign: "center", marginBottom: 4 }}>{payload.name}</h2>
          <p style={{ textAlign: "center", color: "#6B7280", marginTop: 0 }}>
            {payload.fromDate} - {payload.toDate}
          </p>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(4, 1fr)",
              gap: 14,
              marginTop: 32,
            }}
          >
            {[
              ["Total Alerts", previewData?.totalRecords ?? 23],
              ["Critical Alerts", 18],
              ["Resolved Alerts", 16],
              ["Active Alerts", 2],
            ].map(([label, value]) => (
              <div
                key={label}
                style={{
                  border: "1px solid #E5E7EB",
                  borderRadius: 10,
                  padding: 14,
                  background: "#F9FAFB",
                }}
              >
                <div style={{ fontSize: 12, color: "#6B7280" }}>{label}</div>
                <div style={{ fontSize: 22, fontWeight: 900 }}>{value}</div>
              </div>
            ))}
          </div>

          <h3 style={{ marginTop: 34 }}>Top Alerts</h3>

          <table
            style={{
              width: "100%",
              borderCollapse: "collapse",
              fontSize: 13,
            }}
          >
            <thead>
              <tr style={{ background: "#F3F4F6" }}>
                <th style={th}>Time</th>
                <th style={th}>Alert</th>
                <th style={th}>Severity</th>
                <th style={th}>Status</th>
                <th style={th}>Source</th>
                <th style={th}>Sector</th>
              </tr>
            </thead>
            <tbody>
              {(previewData?.previewRows ?? []).map((row: any, index: number) => (
                <tr key={index}>
                  <td style={td}>{new Date(row.date_time).toLocaleTimeString()}</td>
                  <td style={td}>{row.alert}</td>
                  <td style={{ ...td, color: getSeverityColor(row.severity), fontWeight: 800 }}>
                    {row.severity}
                  </td>
                  <td style={{ ...td, color: getStatusColor(row.status), fontWeight: 700 }}>
                    {row.status}
                  </td>
                  <td style={td}>{row.source}</td>
                  <td style={td}>{payload.sector}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </main>
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 24 }}>
        <button
          onClick={() => navigate("/operator/reporting/create", { state: { payload } })}
          style={secondaryBtn}
        >
          ← Back
        </button>

        <div style={{ display: "flex", gap: 12 }}>
          {/* <button style={secondaryBtn}>Download Preview</button> */}
          <button onClick={handleGenerate} disabled={loading} style={primaryBtn}>
            {loading ? "Generating..." : "Generate Report"}
          </button>
        </div>
      </div>
    </div>
  );
}

const th: React.CSSProperties = {
  textAlign: "left",
  padding: 12,
  borderBottom: "1px solid #E5E7EB",
};

const secondaryBtn: React.CSSProperties = {
  height: 42,
  padding: "0 20px",
  borderRadius: 10,
  border: "1px solid rgba(45,212,255,0.35)",
  background: "rgba(255,255,255,0.06)",
  color: "#EAF7FF",
  cursor: "pointer",
  fontWeight: 800,
};

const primaryBtn: React.CSSProperties = {
  height: 42,
  padding: "0 22px",
  borderRadius: 10,
  border: "none",
  background: "linear-gradient(135deg,#11C1CA,#4F7CFF)",
  color: "#fff",
  cursor: "pointer",
  fontWeight: 900,
};
const td: React.CSSProperties = {
  padding: 12,
  borderBottom: "1px solid rgba(255,255,255,0.08)",
  color: "#FFFFFF",
  fontWeight: 500,
};

const getSeverityColor = (severity?: string) => {
  switch (severity?.toLowerCase()) {
    case "critical":
      return "#DC2626";
    case "high":
      return "#EA580C";
    case "medium":
      return "#CA8A04";
    case "low":
      return "#16A34A";
    default:
      return "#FFFFFF";
  }
};

const getStatusColor = (status?: string) => {
  return status?.toLowerCase() === "resolved" ? "#16A34A" : "#2563EB";
};