import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { ClosedReport, ReportPeriodType } from '../models/report.model';
import { API_BASE_URL } from './api-config';

@Injectable({ providedIn: 'root' })
export class ReportService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${API_BASE_URL}/api/reports`;

  getClosedReports(periodType?: ReportPeriodType): Observable<ClosedReport[]> {
    const query = periodType ? `?periodType=${periodType}` : '';
    return this.http.get<ClosedReport[]>(`${this.apiUrl}${query}`);
  }

  closeReport(
    periodType: ReportPeriodType,
    periodKey: string,
    note?: string,
  ): Observable<ClosedReport> {
    return this.http.post<ClosedReport>(`${this.apiUrl}/close`, {
      periodType,
      periodKey,
      note,
    });
  }

  reopenReport(reportId: string): Observable<{ message: string; id: string }> {
    return this.http.delete<{ message: string; id: string }>(`${this.apiUrl}/${reportId}`);
  }
}
