// interface Props {
//   yearData: {
//     month: string;
//     count: number;
//   }[];
// }

// const MONTHS = [
//   "January",
//   "February",
//   "March",
//   "April",
//   "May",
//   "June",
//   "July",
//   "August",
//   "September",
//   "October",
//   "November",
//   "December",
// ];

// const getColor = (count: number) => {
//   if (count === 0) return "#1f2937";

//   if (count <= 10)
//     return "rgba(34,197,94,.75)";

//   if (count <= 25)
//     return "rgba(234,179,8,.85)";

//   if (count <= 50)
//     return "rgba(249,115,22,.85)";

//   return "rgba(239,68,68,.9)";
// };

// export default function YearView({
//   yearData,
// }: Props) {
//   const currentYear =
//     new Date().getFullYear();

//   return (
//     <div
//       style={{
//         width: "100%",
//         display: "flex",
//         flexDirection: "column",
//         gap: 20,
//       }}
//     >
//       {/* All Months */}
//       <div
//         style={{
//           display: "grid",
//           gridTemplateColumns:
//             "repeat(auto-fit,minmax(280px,1fr))",
//           gap: 16,
//         }}
//       >
//         {MONTHS.map(
//           (monthName, monthIndex) => {
//             const daysInMonth =
//               new Date(
//                 currentYear,
//                 monthIndex + 1,
//                 0
//               ).getDate();

//             const firstDay =
//               new Date(
//                 currentYear,
//                 monthIndex,
//                 1
//               ).getDay();

//             const monthCount =
//               yearData.find(
//                 (m) =>
//                   m.month
//                     .toLowerCase()
//                     .includes(
//                       monthName
//                         .toLowerCase()
//                         .substring(
//                           0,
//                           3
//                         )
//                     )
//               )?.count || 0;

//             return (
//               <div
//                 key={monthName}
//                 style={{
//                   border:
//                     "1px solid var(--border)",
//                   borderRadius: 12,
//                   padding: 12,
//                   background:
//                     "var(--surface)",
//                 }}
//               >
//                 <div
//                   style={{
//                     textAlign:
//                       "center",
//                     fontWeight: 700,
//                     marginBottom: 10,
//                     color:
//                       "var(--text-primary)",
//                   }}
//                 >
//                   {monthName}
//                 </div>

//                 {/* Week Labels */}
//                 <div
//                   style={{
//                     display: "grid",
//                     gridTemplateColumns:
//                       "repeat(7,1fr)",
//                     gap: 2,
//                     marginBottom: 4,
//                   }}
//                 >
//                   {[
//                     "S",
//                     "M",
//                     "T",
//                     "W",
//                     "T",
//                     "F",
//                     "S",
//                   ].map((d) => (
//                     <div
//                       key={d}
//                       style={{
//                         textAlign:
//                           "center",
//                         fontSize: 10,
//                         color:
//                           "var(--text-secondary)",
//                       }}
//                     >
//                       {d}
//                     </div>
//                   ))}
//                 </div>

//                 {/* Calendar Grid */}
//                 <div
//                   style={{
//                     display: "grid",
//                     gridTemplateColumns:
//                       "repeat(7,1fr)",
//                     gap: 2,
//                   }}
//                 >
//                   {Array.from({
//                     length: firstDay,
//                   }).map(
//                     (_, index) => (
//                       <div
//                         key={index}
//                       />
//                     )
//                   )}

//                   {Array.from({
//                     length:
//                       daysInMonth,
//                   }).map(
//                     (_, index) => (
//                       <div
//                         key={index}
//                         style={{
//                           aspectRatio:
//                             "1",
//                           background:
//                             getColor(
//                               monthCount
//                             ),
//                           borderRadius: 4,
//                           display:
//                             "flex",
//                           alignItems:
//                             "center",
//                           justifyContent:
//                             "center",
//                           fontSize: 10,
//                           fontWeight: 600,
//                           color:
//                             "#fff",
//                         }}
//                       >
//                         {index + 1}
//                       </div>
//                     )
//                   )}
//                 </div>

//                 <div
//                   style={{
//                     marginTop: 10,
//                     textAlign:
//                       "center",
//                     fontWeight: 700,
//                     color:
//                       "var(--text-primary)",
//                   }}
//                 >
//                   {monthCount} Alerts
//                 </div>
//               </div>
//             );
//           }
//         )}
//       </div>

//       {/* Legend */}
//       <div
//         style={{
//           display: "flex",
//           justifyContent: "center",
//           gap: 14,
//           flexWrap: "wrap",
//           paddingTop: 10,
//           borderTop:
//             "1px solid var(--border)",
//         }}
//       >
//         <Legend
//           color="#1f2937"
//           label="0"
//         />

//         <Legend
//           color="rgba(34,197,94,.75)"
//           label="1-10"
//         />

//         <Legend
//           color="rgba(234,179,8,.85)"
//           label="11-25"
//         />

//         <Legend
//           color="rgba(249,115,22,.85)"
//           label="26-50"
//         />

//         <Legend
//           color="rgba(239,68,68,.9)"
//           label="50+"
//         />
//       </div>
//     </div>
//   );
// }

// function Legend({
//   color,
//   label,
// }: {
//   color: string;
//   label: string;
// }) {
//   return (
//     <div
//       style={{
//         display: "flex",
//         alignItems: "center",
//         gap: 6,
//       }}
//     >
//       <div
//         style={{
//           width: 14,
//           height: 14,
//           borderRadius: 4,
//           background: color,
//         }}
//       />

//       <span
//         style={{
//           color:
//             "var(--text-secondary)",
//           fontSize: 12,
//         }}
//       >
//         {label}
//       </span>
//     </div>
//   );
// }

import {
  getAlertColor,
  getAlertTextColor,
} from "../utils/calendarColors";

interface Props {
  yearData: {
    month: string;
    monthNo: number;
    count: number;
  }[];
}

export default function YearView({
  yearData,
}: Props) {
  const months = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];

 const allMonths = months.map(
  (month, index) =>
    yearData.find(
      (m) =>
        m.monthNo === index + 1
    ) || {
      month,
      count: 0,
    }
);

  return (
    <div
      style={{
        width: "100%",
        display: "flex",
        flexDirection: "column",
        gap: 20,
      }}
    >
      {/* Month Cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns:
            "repeat(auto-fit,minmax(180px,1fr))",
          gap: 16,
        }}
      >
        {allMonths.map((item) => (
          <div
            key={item.month}
            style={{
              background:
                getAlertColor(
                  item.count
                ),
              color:
                getAlertTextColor(
                  item.count
                ),
              borderRadius: 14,
              padding: 16,
              minHeight: 110,
              display: "flex",
              flexDirection: "column",
              justifyContent:
                "space-between",
              border:
                "1px solid rgba(255,255,255,.08)",
              boxShadow:
                "0 2px 8px rgba(0,0,0,.15)",
            }}
          >
            <div
              style={{
                fontSize: 14,
                fontWeight: 600,
              }}
            >
              {item.month}
            </div>

            <div
              style={{
                fontSize: 34,
                fontWeight: 700,
                textAlign: "center",
              }}
            >
              {item.count}
            </div>

            <div
              style={{
                fontSize: 12,
                textAlign: "center",
                opacity: 0.85,
              }}
            >
              Alerts
            </div>
          </div>
        ))}
      </div>

      {/* Legend */}
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          gap: 16,
          flexWrap: "wrap",
          paddingTop: 8,
          borderTop:
            "1px solid var(--border)",
        }}
      >
        <Legend
          color="#1f2937"
          label="0"
        />

        <Legend
          color="rgba(34,197,94,.75)"
          label="1-10"
        />

        <Legend
          color="rgba(234,179,8,.85)"
          label="11-25"
        />

        <Legend
          color="rgba(249,115,22,.85)"
          label="26-50"
        />

        <Legend
          color="rgba(239,68,68,.90)"
          label="50+"
        />
      </div>
    </div>
  );
}

function Legend({
  color,
  label,
}: {
  color: string;
  label: string;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 6,
      }}
    >
      <div
        style={{
          width: 14,
          height: 14,
          borderRadius: 4,
          background: color,
        }}
      />

      <span
        style={{
          fontSize: 12,
          color:
            "var(--text-secondary)",
        }}
      >
        {label}
      </span>
    </div>
  );
}