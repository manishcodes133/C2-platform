export type ViewMode =
  | "week"
  | "month"
  | "year";

export interface YearData {
  month: string;
  count: number;
}

export interface AlertDetails {
  total: number;
  critical: number;
  warning: number;
  info: number;
  timestamps: string[];
}