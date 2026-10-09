import { getApiBaseUrl } from "../../../api/endpoints";
// import { useLocation, useNavigate } from "react-router-dom";
// import type {
//   CreateReportPayload,
//   GeneratedReportResponse,
// } from "../types/reporting.types";

// export default function ReportSuccessPage() {
//   const navigate = useNavigate();
//   const location = useLocation();

//   const payload = location.state?.payload as CreateReportPayload | undefined;
//   const result = location.state?.result as GeneratedReportResponse | undefined;

//   if (!payload) {
//     return (
//       <div style={{ padding: 40, background: "#06101E", minHeight: "100vh", color: "#fff" }}>
//         No report data found.
//       </div>
//     );
//   }


// //   const handleDownload = async () => {
// //   try {
// //     if (!result?.reportId) {
// //       alert("Report ID not found");
// //       return;
// //     }

// //     const response = await fetch(
// //       `http://127.0.0.1:8000/reports/download/${result.reportId}`,
// //       {
// //         method: "GET",
// //         credentials: "include",
// //       }
// //     );

// //     if (!response.ok) {
// //       throw new Error("Failed to download report");
// //     }

// //     const blob = await response.blob();

// //     const fileExtension =
// //       payload.format?.toLowerCase() === "excel"
// //         ? "xlsx"
// //         : payload.format?.toLowerCase();

// //     const fileName = `${payload.name || "report"}_${Date.now()}.${fileExtension}`;

// //     const url = window.URL.createObjectURL(blob);

// //     const link = document.createElement("a");
// //     link.href = url;
// //     link.download = fileName;

// //     document.body.appendChild(link);
// //     link.click();

// //     link.remove();

// //     window.URL.revokeObjectURL(url);
// //   } catch (error) {
// //     console.error(error);
// //     alert("Failed to download report");
// //   }
// // };
// const handleDownload = () => {
//   try {
//     if (!result?.fileUrl) {
//       alert("File URL not found");
//       return;
//     }

//     const fileName =
//       result.fileName ||
//       `${payload.name}_${Date.now()}.pdf`;

//     const link = document.createElement("a");
//     link.href = result.fileUrl;
//     link.download = fileName;

//     document.body.appendChild(link);
//     link.click();
//     link.remove();
//   } catch (error) {
//     console.error(error);
//     alert("Failed to download report");
//   }
// };


//   return (
//     <div
//       style={{
//         minHeight: "100vh",
//         background:
//           "radial-gradient(circle at top right, rgba(17,193,202,0.12), transparent 30%), #06101E",
//         color: "#EAF7FF",
//         padding: 32,
//       }}
//     >
//       <h1 style={{ margin: 0, fontSize: 24 }}>Report Generated Successfully</h1>
//       <p style={{ color: "#8FA8B8", fontSize: 13 }}>
//         Reporting &gt; Create New Report &gt; Success
//       </p>

//       <div
//         style={{
//           display: "grid",
//           gridTemplateColumns: "1.4fr 0.8fr",
//           gap: 22,
//           marginTop: 28,
//         }}
//       >
//         <section
//           style={{
//             minHeight: 300,
//             borderRadius: 18,
//             border: "1px solid rgba(45,212,255,0.16)",
//             background:
//               "linear-gradient(180deg, rgba(13,27,48,0.95), rgba(7,16,31,0.95))",
//             display: "grid",
//             placeItems: "center",
//             textAlign: "center",
//             padding: 32,
//           }}
//         >
//           <div>
//             <div
//               style={{
//                 width: 78,
//                 height: 78,
//                 borderRadius: "50%",
//                 border: "1px solid rgba(34,197,94,0.75)",
//                 background: "rgba(34,197,94,0.12)",
//                 color: "#22C55E",
//                 display: "grid",
//                 placeItems: "center",
//                 fontSize: 42,
//                 margin: "0 auto 22px",
//                 boxShadow: "0 0 32px rgba(34,197,94,0.35)",
//               }}
//             >
//               ✓
//             </div>

//             <p style={{ color: "#CFEFFF", fontWeight: 700 }}>
//               Your report has been generated successfully!
//             </p>

//             <h2 style={{ marginBottom: 8 }}>{payload.name}</h2>

//             <p style={{ color: "#8FA8B8" }}>
//               {payload.format} • {result?.generatedAt || new Date().toLocaleString()} • 2.4 MB
//             </p>

//             <div style={{ display: "flex", gap: 12, justifyContent: "center", marginTop: 24 }}>
// <button
//   onClick={handleDownload}
//   style={primaryBtn}
// >
//   Download Report
// </button>            
//   {/* <button style={secondaryBtn}>View Report</button>
//    <button style={secondaryBtn}>Share Report</button> */}
//             </div>
//           </div>
//         </section>

//         <aside
//           style={{
//             borderRadius: 18,
//             border: "1px solid rgba(45,212,255,0.16)",
//             background:
//               "linear-gradient(180deg, rgba(13,27,48,0.95), rgba(7,16,31,0.95))",
//             padding: 24,
//           }}
//         >
//           <h3 style={{ marginTop: 0 }}>Report Details</h3>

//           {[
//             ["Report Type", payload.type],
//             ["Module", payload.module],
//             ["Severity", payload.severity],
//             ["Status", payload.status],
//             ["Sector", payload.sector],
//             ["Time Range", `${payload.fromDate} - ${payload.toDate}`],
//             ["Generated By", result?.createdBy || "John Operator"],
//             ["Report ID", result?.reportId || "N/A"],
//           ].map(([label, value]) => (
//             <div
//               key={label}
//               style={{
//                 display: "grid",
//                 gridTemplateColumns: "120px 1fr",
//                 gap: 12,
//                 padding: "12px 0",
//                 borderBottom: "1px solid rgba(255,255,255,0.08)",
//                 fontSize: 13,
//               }}
//             >
//               <span style={{ color: "#8FA8B8" }}>{label}</span>
//               <strong>{value}</strong>
//             </div>
//           ))}
//         </aside>
//       </div>

//       <section
//         style={{
//           marginTop: 22,
//           borderRadius: 18,
//           border: "1px solid rgba(45,212,255,0.16)",
//           background: "rgba(13,27,48,0.8)",
//           padding: 24,
//         }}
//       >
//         <h3 style={{ marginTop: 0 }}>What’s Next?</h3>

//         <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16 }}>
//           <ActionCard
//             icon="+"
//             title="Create Another Report"
//             desc="Generate a new report with different criteria"
//             onClick={() => navigate("/operator/reporting/create")}
//           />

//           <ActionCard
//             icon="▣"
//             title="Schedule This Report"
//             desc="Schedule this report to run automatically"
//             onClick={() => navigate("/operator/reporting/create")}
//           />

//           <ActionCard
//             icon="→"
//             title="View All Reports"
//             desc="Go to report dashboard and downloads"
//             onClick={() => navigate("/operator/reporting")}
//           />
//         </div>
//       </section>
//     </div>
//   );
// }

// function ActionCard({
//   icon,
//   title,
//   desc,
//   onClick,
// }: {
//   icon: string;
//   title: string;
//   desc: string;
//   onClick: () => void;
// }) {
//   return (
//     <button
//       onClick={onClick}
//       style={{
//         textAlign: "left",
//         borderRadius: 16,
//         border: "1px solid rgba(45,212,255,0.14)",
//         background: "rgba(255,255,255,0.04)",
//         color: "#EAF7FF",
//         padding: 20,
//         cursor: "pointer",
//       }}
//     >
//       <div style={{ fontSize: 28, color: "#11C1CA", marginBottom: 12 }}>{icon}</div>
//       <strong>{title}</strong>
//       <p style={{ color: "#8FA8B8", fontSize: 13 }}>{desc}</p>
//     </button>
//   );
// }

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


import { useLocation, useNavigate } from "react-router-dom";
import type {
  CreateReportPayload,
  GeneratedReportResponse,
} from "../types/reporting.types";

export default function ReportSuccessPage() {
  const navigate = useNavigate();
  const location = useLocation();

  const payload = location.state?.payload as CreateReportPayload | undefined;
  const result = location.state?.result as GeneratedReportResponse | undefined;

  if (!payload) {
    return (
      <div style={{ padding: 40, background: "#06101E", minHeight: "100vh", color: "#fff" }}>
        No report data found.
      </div>
    );
  }


  // const handleDownload = () => {
  //   try {
  //     if (!result?.fileUrl) {
  //       alert("File URL not found");
  //       return;
  //     }

  //     const fileName =
  //       result.fileName ||
  //       `${payload.name}_${Date.now()}.pdf`;

  //     const link = document.createElement("a");
  //     link.href = result.fileUrl;
  //     link.download = fileName;

  //     document.body.appendChild(link);
  //     link.click();
  //     link.remove();
  //   } catch (error) {
  //     console.error(error);
  //     alert("Failed to download report");
  //   }
  // };

  const handleDownload = async () => {
    try {
      const response = await fetch(`${getApiBaseUrl()}/reports/generate-download`, {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/pdf",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...payload,
          from_date: payload.fromDate,
          to_date: payload.toDate,
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error("Download failed:", errorText);
        throw new Error("Failed to download report");
      }

      const blob = await response.blob();

      const extension =
        payload.format?.toLowerCase() === "excel"
          ? "xlsx"
          : payload.format?.toLowerCase() || "pdf";

      const fileName = `${payload.name || "report"}_${Date.now()}.${extension}`;

      const url = window.URL.createObjectURL(blob);

      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;

      document.body.appendChild(link);
      link.click();
      link.remove();

      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error(error);
      alert("Failed to download report");
    }
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        background:
          "radial-gradient(circle at top right, rgba(17,193,202,0.12), transparent 30%), #06101E",
        color: "#EAF7FF",
        padding: 32,
      }}
    >
      <h1 style={{ margin: 0, fontSize: 24 }}>Report Generated Successfully</h1>
      <p style={{ color: "#8FA8B8", fontSize: 13 }}>
        Reporting &gt; Create New Report &gt; Success
      </p>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1.4fr 0.8fr",
          gap: 22,
          marginTop: 28,
        }}
      >
        <section
          style={{
            minHeight: 300,
            borderRadius: 18,
            border: "1px solid rgba(45,212,255,0.16)",
            background:
              "linear-gradient(180deg, rgba(13,27,48,0.95), rgba(7,16,31,0.95))",
            display: "grid",
            placeItems: "center",
            textAlign: "center",
            padding: 32,
          }}
        >
          <div>
            <div
              style={{
                width: 78,
                height: 78,
                borderRadius: "50%",
                border: "1px solid rgba(34,197,94,0.75)",
                background: "rgba(34,197,94,0.12)",
                color: "#22C55E",
                display: "grid",
                placeItems: "center",
                fontSize: 42,
                margin: "0 auto 22px",
                boxShadow: "0 0 32px rgba(34,197,94,0.35)",
              }}
            >
              ✓
            </div>

            <p style={{ color: "#CFEFFF", fontWeight: 700 }}>
              Your report has been generated successfully!
            </p>

            <h2 style={{ marginBottom: 8 }}>{payload.name}</h2>

            <p style={{ color: "#8FA8B8" }}>
              {payload.format} • {result?.generatedAt || new Date().toLocaleString()} • 2.4 MB
            </p>

            <div style={{ display: "flex", gap: 12, justifyContent: "center", marginTop: 24 }}>
              <button
                onClick={handleDownload}
                style={primaryBtn}
              >
                Download Report
              </button>
              {/* <button style={secondaryBtn}>View Report</button>
   <button style={secondaryBtn}>Share Report</button> */}
            </div>
          </div>
        </section>

        <aside
          style={{
            borderRadius: 18,
            border: "1px solid rgba(45,212,255,0.16)",
            background:
              "linear-gradient(180deg, rgba(13,27,48,0.95), rgba(7,16,31,0.95))",
            padding: 24,
          }}
        >
          <h3 style={{ marginTop: 0 }}>Report Details</h3>

          {[
            ["Report Type", payload.type],
            ["Module", payload.module],
            ["Severity", payload.severity],
            ["Status", payload.status],
            ["Sector", payload.sector],
            ["Time Range", `${payload.fromDate} - ${payload.toDate}`],
            ["Generated By", result?.createdBy || "John Operator"],
            ["Report ID", result?.reportId || "N/A"],
          ].map(([label, value]) => (
            <div
              key={label}
              style={{
                display: "grid",
                gridTemplateColumns: "120px 1fr",
                gap: 12,
                padding: "12px 0",
                borderBottom: "1px solid rgba(255,255,255,0.08)",
                fontSize: 13,
              }}
            >
              <span style={{ color: "#8FA8B8" }}>{label}</span>
              <strong>{value}</strong>
            </div>
          ))}
        </aside>
      </div>

      <section
        style={{
          marginTop: 22,
          borderRadius: 18,
          border: "1px solid rgba(45,212,255,0.16)",
          background: "rgba(13,27,48,0.8)",
          padding: 24,
        }}
      >
        <h3 style={{ marginTop: 0 }}>What’s Next?</h3>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16 }}>
          <ActionCard
            icon="+"
            title="Create Another Report"
            desc="Generate a new report with different criteria"
            onClick={() => navigate("/operator/reporting/create")}
          />

          <ActionCard
            icon="▣"
            title="Schedule This Report"
            desc="Schedule this report to run automatically"
            onClick={() => navigate("/operator/reporting/create")}
          />

          <ActionCard
            icon="→"
            title="View All Reports"
            desc="Go to report dashboard and downloads"
            onClick={() => navigate("/operator/reporting")}
          />
        </div>
      </section>
    </div>
  );
}

function ActionCard({
  icon,
  title,
  desc,
  onClick,
}: {
  icon: string;
  title: string;
  desc: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      style={{
        textAlign: "left",
        borderRadius: 16,
        border: "1px solid rgba(45,212,255,0.14)",
        background: "rgba(255,255,255,0.04)",
        color: "#EAF7FF",
        padding: 20,
        cursor: "pointer",
      }}
    >
      <div style={{ fontSize: 28, color: "#11C1CA", marginBottom: 12 }}>{icon}</div>
      <strong>{title}</strong>
      <p style={{ color: "#8FA8B8", fontSize: 13 }}>{desc}</p>
    </button>
  );
}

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