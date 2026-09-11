// import { ReactNode } from "react";
// import Sidebar from "../layout/Sidebar";
// import Topbar from "../layout/Topbar";

// interface CommonLayoutProps {
//   children: ReactNode;
// }

// export default function CommonLayout({ children }: CommonLayoutProps) {
//   return (
//     <div className="flex h-screen overflow-hidden bg-gray-100">
//       <Sidebar />

//       <div className="flex flex-1 flex-col overflow-hidden">
//         {/* <Topbar
//           isSidebarVisible={true}
//           onToggleSidebar={() => {}} */}
//         />

//         <main className="flex-1 overflow-auto p-4">
//           {children}
//         </main>
//     </div>
//   );
// }




import { ReactNode } from "react";
import Sidebar from "../layout/Sidebar";

interface CommonLayoutProps {
  children: ReactNode;
}

export default function CommonLayout({ children }: CommonLayoutProps) {
  return (
    <div className="flex h-screen overflow-hidden bg-gray-100">
      <Sidebar />

      <div className="flex flex-1 flex-col overflow-hidden">
        <main className="flex-1 overflow-auto p-4">
          {children}
        </main>
      </div>
    </div>
  );
}




