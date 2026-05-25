export type Severity =
  | "critical"
  | "high"
  | "medium"
  | "low";

export type AlertStatus =
  | "NEW"
  | "ACKNOWLEDGED"
  | "IN_PROGRESS"
  | "RESOLVED"
  | "CLOSED";

export type ReportStatus =
  | "Completed"
  | "Running"
  | "Failed"
  | "Generated";

export type SummaryCardItem = {
  id: string;
  title: string;
  value: string;
  change: string;
  color: string;
};

export type ModuleAlertItem = {
  module: string;
  count: number;
  color: string;
};

export type SeverityItem = {
  severity: Severity;
  label: string;
  count: number;
  percentage: string;
  color: string;
};

export type TrendPoint = {
  time: string;
  total: number;
  critical: number;
};

export type AlertFeedItem = {
  id: string;
  time: string;
  module: string;
  severity: Severity;
  alert: string;
  source: string;
  sector: string;
  status: AlertStatus;
};

export type ReportItem = {
  id: string;
  name: string;
  type: string;
  generated: string;
  status: ReportStatus;
};

export type MissionItem = {
  id: string;
  name: string;
  sector: string;
  startTime: string;
  status: string;
  progress: number;
};

/* =========================================================
   FILTER TYPES
========================================================= */

export type DashboardFilters = {
  module?: string;
  severity?: Severity | "";
  status?: AlertStatus | "";
  fromDate?: string;
  toDate?: string;
};

/* =========================================================
   API META
========================================================= */

export type ReportingMeta = {
  source: string;
};

/* =========================================================
   MAIN DASHBOARD RESPONSE
========================================================= */

export type ReportingDashboardResponse = {
  summaryCards: SummaryCardItem[];
  moduleAlerts: ModuleAlertItem[];
  severityData: SeverityItem[];
  trendData: TrendPoint[];
  alertFeed: AlertFeedItem[];
  reports: ReportItem[];
  missions: MissionItem[];
  meta?: ReportingMeta;
};