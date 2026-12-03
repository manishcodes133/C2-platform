import type { CSSProperties } from "react";

/**
 * Detected Signals reserves room for ten table rows. The row, header, scrollbar and card-chrome sizes are
 * declared once here: the table cells pin their height to these variables and the panel body derives its
 * height from the same variables, so the two cannot drift apart.
 */
export const DETECTED_SIGNALS_ROWS = 10;
export const DETECTED_SIGNALS_VARS = {
  "--ds-row-h": "36px",
  "--ds-head-h": "36px",
  "--ds-sb": "6px",
  // Card padding (16px x 2) plus border (1px x 2), with 1px of slack for the collapsed header border.
  "--ds-chrome": "35px",
  "--ds-body-h": `calc(var(--ds-chrome) + var(--ds-head-h) + ${DETECTED_SIGNALS_ROWS} * var(--ds-row-h) + var(--ds-sb))`,
} as CSSProperties;
