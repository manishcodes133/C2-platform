// export const lightTheme = {
//   mode: "light",

//   colors: {
//     background: "#F0F4FA",
//     surface: "#FFFFFF",
//     surfaceAlt: "#EBF0F8",

//     border: "#D1DCF0",

//     textPrimary: "#0A1628",
//     textSecondary: "#3D5470",
//     textMuted: "#8BA3C0",

//     primary: "#0070F3",
//     primaryHover: "#005CC5",

//     success: "#16A34A",
//     warning: "#D97706",
//     danger: "#DC2626",
//     info: "#0284C7",
//   },
// };



export const lightTheme = {
  mode: "light",

  colors: {
    /*  Softer tactical background (NOT pure white) */
    background: "#EAF3FA",

    /* Panels (slightly bluish glass feel) */
    surface: "#F4F9FF",
    surfaceAlt: "#E6F0FA",

    /* Borders = subtle blue-gray */
    border: "#C9D8E8",

    /* Text (high contrast but not harsh black) */
    textPrimary: "#0B1A2B",
    textSecondary: "#3A556F",
    textMuted: "#7A94AD",

    /*  Tactical cyan (instead of normal blue) */
    primary: "#009FE3",
    primaryHover: "#0077B6",
    primaryGlow: "rgba(0,159,227,0.35)",

    /* Status colors (slightly toned for light bg) */
    success: "#16A34A",
    warning: "#D97706",
    danger: "#DC2626",
    dangerGlow: "rgba(220,38,38,0.35)",

    info: "#0284C7",
  },
} as const;