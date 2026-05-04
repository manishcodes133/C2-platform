// export const darkTheme = {
//   mode: "dark",

//   colors: {
//     // Deep command-center background
//     background: "#060C18",
//     surface: "#0A1628",
//     surfaceAlt: "#0F1E35",

//     border: "#1A2E4A",

//     textPrimary: "#EEF4FF",
//     textSecondary: "#8BA3C0",
//     textMuted: "#3D5470",

//     primary: "#00E5FF",
//     primaryHover: "#33ECFF",

//     success: "#22C55E",
//     warning: "#FBBF24",
//     danger: "#FF4D4F",
//     info: "#38BDF8",
//   },
// };


export const darkTheme = {
  mode: "dark",

  colors: {
    /*  Deep command-center background */
    background: "#050B17",        // darker than before
    surface: "#081426",           // main cards
    surfaceAlt: "#0B1E33",        // elevated panels / sections

    /* subtle blue borders like reference UI */
    border: "#16324F",

    /* text hierarchy */
    textPrimary: "#E6F1FF",
    textSecondary: "#7FB3D5",
    textMuted: "#4F6B85",

    /* 🔷 CYAN = primary system color */
    primary: "#00E5FF",
    primaryHover: "#2CF0FF",
    primaryGlow: "rgba(0,229,255,0.55)",

    /* status colors */
    success: "#00FF9C",
    warning: "#FFB020",
    danger: "#FF3B3B",
    dangerGlow: "rgba(255,59,59,0.5)",

    info: "#38BDF8",

    /*  NEW (for better UI matching) */
    accentSoft: "rgba(0,229,255,0.08)",   // subtle backgrounds
    accentBorder: "rgba(0,229,255,0.25)", // glowing borders
  },
} as const;