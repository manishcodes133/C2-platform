import type { ThemeType } from "../../../../theme";
import type { TestHighlight } from "../graphConvert";

/** Shared border/shadow/opacity logic for the three node views — validation
 * errors take priority over the test-run overlay, which takes priority
 * over plain selection. */
export function nodeVisualState(
  theme: ThemeType,
  hasError: boolean,
  selected: boolean | undefined,
  testHighlight: TestHighlight | undefined
) {
  const dimmed = testHighlight === "dimmed";
  const visited = testHighlight === "visited";

  const borderColor = hasError
    ? theme.colors.danger
    : visited
      ? theme.colors.success
      : selected
        ? theme.colors.primary
        : theme.colors.border;

  const boxShadow = hasError
    ? theme.shadows.redGlow
    : visited
      ? "0 0 10px rgba(0,255,156,0.45)"
      : selected
        ? theme.shadows.cyanGlow
        : theme.shadows.sm;

  return {
    border: `2px solid ${borderColor}`,
    boxShadow,
    opacity: dimmed ? 0.35 : 1,
  };
}
