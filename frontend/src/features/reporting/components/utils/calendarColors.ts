
export const getAlertColor = (
  value: number
): string => {
  if (value === 0)
    return "rgba(148,163,184,0.12)";

  if (value <= 10)
    return "rgba(34,197,94,0.25)";

  if (value <= 25)
    return "rgba(234,179,8,0.25)";

  if (value <= 50)
    return "rgba(249,115,22,0.25)";

  return "rgba(239,68,68,0.25)";
};

export const getAlertTextColor = (
  value: number
): string => {
  if (value === 0)
    return "var(--text-secondary)";

  if (value <= 10)
    return "#22c55e";

  if (value <= 25)
    return "#eab308";

  if (value <= 50)
    return "#f97316";

  return "#ef4444";
};