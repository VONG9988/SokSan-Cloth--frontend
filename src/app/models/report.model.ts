export type ReportPeriodType = 'day' | 'month' | 'year';

export interface ClosedReportCategorySale {
  category: string;
  revenue: number;
  units: number;
}

export interface ClosedReport {
  _id: string;
  periodType: ReportPeriodType;
  periodKey: string;
  totalRevenue: number;
  totalOrders: number;
  averageOrderValue: number;
  codCount: number;
  codRevenue: number;
  qrCount: number;
  qrRevenue: number;
  statusBreakdown: {
    pending: number;
    shipped: number;
    delivered: number;
  };
  categorySales: ClosedReportCategorySale[];
  closedBy: string;
  note?: string;
  createdAt: string;
}
