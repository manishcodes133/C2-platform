/* =========================================================
   SEVERITY
========================================================= */

export type Severity =
  | "critical"
  | "high"
  | "medium"
  | "low";

/* =========================================================
   ALERT STATUS
========================================================= */

export type AlertStatus =
  | "NEW"
  | "ACKNOWLEDGED"
  | "IN_PROGRESS"
  | "RESOLVED"
  | "CLOSED";

/* =========================================================
   REPORT STATUS
========================================================= */

export type ReportStatus =
  | "PENDING"
  | "RUNNING"
  | "GENERATED"
  | "FAILED"
  | "COMPLETED";

/* =========================================================
   REPORT FORMAT
========================================================= */

export type ReportFormat =
  | "PDF"
  | "EXCEL"
  | "CSV";

/* =========================================================
   SUMMARY CARDS
========================================================= */

export type SummaryCardItem = {
  id: string;
  title: string;
  value: string;
  change: string;
  color: string;
};

/* =========================================================
   MODULE ALERTS
========================================================= */

export type ModuleAlertItem = {
  module: string;
  count: number;
  color: string;
};

/* =========================================================
   SEVERITY CHART
========================================================= */

export type SeverityItem = {
  severity: Severity;
  label: string;
  count: number;
  percentage: string;
  color: string;
};

/* =========================================================
   TREND DATA
========================================================= */

export type TrendPoint = {
  time: string;
  total: number;
  critical: number;
};

/* =========================================================
   ALERT FEED
========================================================= */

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

/* =========================================================
   REPORT LIST ITEM
========================================================= */

export type ReportItem = {
  id: string;
  name: string;
  type: string;
  generated: string;
  status: ReportStatus;
  format?: ReportFormat;
  createdBy?: string;
  downloadUrl?: string;
};

/* =========================================================
   MISSION OVERVIEW
========================================================= */

export type MissionItem = {
  id: string;
  name: string;
  sector: string;
  startTime: string;
  status: string;
  progress: number;
};

/* =========================================================
   DASHBOARD FILTERS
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
  generatedAt?: string;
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

  totalAlerts?: number;
  criticalAlerts?: number;
  activeIncidents?: number;

  alertsByModule?: any[];
  alertsBySeverity?: any[];

  meta?: ReportingMeta;

};

/* =========================================================
   CREATE REPORT PAYLOAD
========================================================= */

export type CreateReportPayload = {
  name: string;
  type: string;

  description?: string;

  module: string;

  severity: string;

  status: string;

  sector: string;

  fromDate: string;

  toDate: string;

  format: ReportFormat;

  schedule: {
    enabled: boolean;
    frequency: string | null;
    time: string | null;
  };
};

/* =========================================================
   GENERATED REPORT RESPONSE
========================================================= */

export type GeneratedReportResponse = {
  reportId?: string;
  name?: string;
  type?: string;
  status?: ReportStatus;
  format?: ReportFormat;
  generatedAt?: string;
  createdBy?: string;
  downloadUrl?: string;
  fileUrl?: string;
  fileName?: string;
  message?: string;
};
 

/* =========================================================
   REPORT PREVIEW RESPONSE
========================================================= */

export type ReportPreviewResponse = {
  totalRecords: number;

  previewRows: Record<string, any>[];

  columns: string[];

  generatedAt: string;
};

