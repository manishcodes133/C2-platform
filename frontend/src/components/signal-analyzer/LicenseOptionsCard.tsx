// import Card from "../ui/Card";
// import AdaptiveInput from "../ui/AdaptiveInput";
// import FormLabel from "../ui/FormLabel";
// import { useTheme } from "../../context/ThemeContext";

// export default function LicenseOptionsCard() {
//   const { theme } = useTheme();

//   return (
//     <Card>
//       <div style={{ display: "grid", gap: theme.spacing.md }}>
//         <div style={{ fontWeight: 800, color: theme.colors.primary }}>License options</div>
//         <div style={{ display: "grid", gap: theme.spacing.sm }}>
//           <label style={{ display: "flex", alignItems: "center", gap: theme.spacing.sm, cursor: "pointer" }}>
//             <input type="radio" name="licenseOptions" checked readOnly />
//             <FormLabel color={theme.colors.textPrimary}>Local</FormLabel>
//           </label>
//           <label style={{ display: "flex", alignItems: "center", gap: theme.spacing.sm, cursor: "pointer" }}>
//             <input type="radio" name="licenseOptions" readOnly />
//             <FormLabel color={theme.colors.textPrimary}>LAN</FormLabel>
//           </label>
//           <div style={{ display: "flex", alignItems: "center", marginLeft: theme.spacing.xl }}>
//             <FormLabel color={theme.colors.textPrimary} fontWeight="700">
//               Server :
//             </FormLabel>
//             <AdaptiveInput defaultValue="localhost" width="120px" />
//           </div>
//           <div style={{ display: "flex", alignItems: "center", marginLeft: theme.spacing.xl }}>
//             <FormLabel color={theme.colors.textPrimary} fontWeight="700">
//               Dongle :
//             </FormLabel>
//             <AdaptiveInput defaultValue="123#abc" minLength={1} maxLength={12} width="120px" textAlign="center" />
//           </div>
//         </div>
//       </div>
//     </Card>
//   );
// }