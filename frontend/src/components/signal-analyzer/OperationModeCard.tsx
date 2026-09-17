// import Card from "../ui/Card";
// import AdaptiveInput from "../ui/AdaptiveInput";
// import FormLabel from "../ui/FormLabel";
// import { useTheme } from "../../context/ThemeContext";

// export default function OperationModeCard() {
//   const { theme } = useTheme();

//   return (
//     <Card>
//       <div style={{ display: "grid", gap: theme.spacing.md }}>
//         <div style={{ fontWeight: 800, color: theme.colors.primary }}>Operation Mode</div>
//         <div style={{ display: "grid", gap: theme.spacing.sm, justifyItems: "start" }}>
//           <label style={{ display: "flex", alignItems: "center", gap: theme.spacing.sm, cursor: "pointer" }}>
//             <input type="radio" name="operationMode" checked readOnly />
//             <FormLabel color={theme.colors.textPrimary}>Local mode</FormLabel>
//           </label>
//           <label style={{ display: "flex", alignItems: "center", gap: theme.spacing.sm, cursor: "pointer" }}>
//             <input type="radio" name="operationMode" readOnly />
//             <FormLabel color={theme.colors.textPrimary}>Server mode</FormLabel>
//           </label>
//           <label style={{ display: "flex", alignItems: "center", gap: theme.spacing.sm, cursor: "pointer" }}>
//             <input type="radio" name="operationMode" readOnly />
//             <FormLabel color={theme.colors.textPrimary}>Remote mode</FormLabel>
//           </label>
//           <div style={{ display: "flex", alignItems: "center", marginLeft: theme.spacing.xl }}>
//             <FormLabel color={theme.colors.textPrimary} fontWeight="700">
//               Port:
//             </FormLabel>
//             <AdaptiveInput defaultValue="12345" minLength={5} maxLength={6} width="80px" textAlign="center" />
//           </div>
//         </div>
//       </div>
//     </Card>
//   );
// }