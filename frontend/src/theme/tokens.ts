// export const spacing = {
//   xs: "4px",
//   sm: "8px",
//   md: "16px",
//   lg: "24px",
//   xl: "32px",
//   xxl: "48px",
// };

// export const radius = {
//   sm: "6px",
//   md: "10px",
//   lg: "14px",
//   xl: "20px",
// };

// export const shadows = {
//   sm: "0 1px 3px rgba(0,0,0,0.08)",
//   md: "0 4px 16px rgba(0,0,0,0.12)",
//   lg: "0 10px 32px rgba(0,0,0,0.18)",
// };

// export const typography = {
//   fontFamily: `"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`,
//   h1: { fontSize: "32px", fontWeight: 700 },
//   h2: { fontSize: "24px", fontWeight: 600 },
//   h3: { fontSize: "18px", fontWeight: 600 },
//   body: { fontSize: "14px", fontWeight: 400 },
// };

export const spacing = {
  xs: "4px",
  sm: "8px",
  md: "14px",   // slightly tighter than 16
  lg: "20px",
  xl: "28px",
  xxl: "40px",
  formFieldGap: "var(--form-field-gap, 8px)",
};

/*  Sharper = more tactical */
export const radius = {
  sm: "4px",
  md: "6px",
  lg: "10px",
  xl: "14px",
};

/*  Multi-layer shadows (THIS creates that UI depth) */
export const shadows = {
  sm: "0 2px 6px rgba(0,0,0,0.5)",

  md: `
    0 6px 18px rgba(0,0,0,0.65),
    inset 0 0 0 1px rgba(255,255,255,0.02)
  `,

  lg: `
    0 12px 32px rgba(0,0,0,0.85),
    inset 0 0 0 1px rgba(255,255,255,0.03)
  `,

  /* KEY FOR YOUR DESIGN */
  cyanGlow: `
    0 0 8px rgba(0,229,255,0.35),
    0 0 18px rgba(0,229,255,0.25)
  `,

  redGlow: `
    0 0 8px rgba(255,77,79,0.45),
    0 0 18px rgba(255,77,79,0.25)
  `,
};

/*  Tactical typography */
export const typography = {
  fontFamily: `"Orbitron", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`,

  h1: {
    fontSize: "28px",
    fontWeight: 700,
    letterSpacing: "1.2px",
    textTransform: "uppercase" as const,
  },

  h2: {
    fontSize: "20px",
    fontWeight: 600,
    letterSpacing: "1px",
    textTransform: "uppercase" as const,
  },

  h3: {
    fontSize: "15px",
    fontWeight: 600,
    letterSpacing: "0.8px",
  },

  body: {
    fontSize: "13px",
    fontWeight: 400,
    letterSpacing: "0.3px",
  },

  caption: {
    fontSize: "11px",
    fontWeight: 400,
    letterSpacing: "0.4px",
    color: "#7fb3d5",
  },
};