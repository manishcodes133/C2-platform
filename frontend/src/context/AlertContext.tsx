// import {
//   createContext,
//   useContext,
//   useEffect,
//   useState,
// } from "react";

// // import { fetchAlerts } from "../api/alerts";

// export type Alert = {
//   id: string;
//   title?: string;
//   severity?: string;
//   status?: string;
// };

// type AlertsContextType = {
//   alerts: Alert[];
//   loading: boolean;
// };

// const AlertsContext =
//   createContext<AlertsContextType>({
//     alerts: [],
//     loading: true,
//   });

// export function AlertsProvider({
//   children,
// }: {
//   children: React.ReactNode;
// }) {

//   const [alerts, setAlerts] = useState<Alert[]>([]);
//   const [loading, setLoading] = useState(true);

//   useEffect(() => {

//     let mounted = true;

//     const loadAlerts = async () => {

//       try {

//         const data = await fetchAlerts();

//         if (mounted) {
//           setAlerts(data);
//           setLoading(false);
//         }

//       } catch (err) {

//         console.error(
//           "Alerts polling failed",
//           err,
//         );
//       }
//     };

//     // Initial fetch
//     loadAlerts();

//     // Poll every second
//     const interval = setInterval(() => {
//       loadAlerts();
//     }, 50);

//     return () => {
//       mounted = false;
//       clearInterval(interval);
//     };

//   }, []);

//   return (
//     <AlertsContext.Provider
//       value={{
//         alerts,
//         loading,
//       }}
//     >
//       {children}
//     </AlertsContext.Provider>
//   );
// }

// export function useAlerts() {
//   return useContext(AlertsContext);
// }