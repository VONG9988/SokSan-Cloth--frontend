import { Injectable, OnDestroy, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, Subscription, interval, of, throwError } from 'rxjs';
import { catchError, switchMap, tap } from 'rxjs/operators';
import { API_BASE_URL } from './api-config';

export interface SystemStatus {
  maintenanceMode: boolean;
  announcement: string;
  updatedAt?: string | null;
}

@Injectable({ providedIn: 'root' })
export class SystemService implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${API_BASE_URL}/api/system`;

  private readonly maintenanceModeSignal = signal<boolean>(false);
  private readonly announcementSignal = signal<string>('');
  private readonly updatedAtSignal = signal<string | null>(null);

  readonly maintenanceMode = this.maintenanceModeSignal.asReadonly();
  readonly announcement = this.announcementSignal.asReadonly();
  readonly updatedAt = this.updatedAtSignal.asReadonly();

  private pollSub: Subscription | null = null;

  constructor() {
    this.fetchStatus().subscribe();
    this.startPolling();
  }

  ngOnDestroy(): void {
    this.stopPolling();
  }

  fetchStatus(): Observable<SystemStatus | null> {
    return this.http.get<SystemStatus>(`${this.apiUrl}/status`).pipe(
      tap((res) => this.applyStatus(res)),
      catchError((err: HttpErrorResponse) => {
        if (err.status === 404) {
          this.stopPolling();
        }
        return of(null);
      })
    );
  }

  updateMaintenance(maintenanceMode: boolean, announcement: string): Observable<SystemStatus> {
    return this.http
      .put<SystemStatus>(`${this.apiUrl}/maintenance`, { maintenanceMode, announcement })
      .pipe(
        tap((res) => this.applyStatus(res)),
        catchError((err: HttpErrorResponse) => {
          if (err.status === 404) {
            return throwError(() => ({
              error: {
                message:
                  'Backend endpoint /api/system/maintenance returned 404. Please deploy the updated backend/ to Render (or point API URLs to your local backend).',
              },
            }));
          }
          return throwError(() => err);
        })
      );
  }

  private applyStatus(status: SystemStatus | null): void {
    if (!status) return;
    this.maintenanceModeSignal.set(Boolean(status.maintenanceMode));
    this.announcementSignal.set(status.announcement || '');
    this.updatedAtSignal.set(status.updatedAt ?? null);
  }

  private startPolling(): void {
    this.stopPolling();
    this.pollSub = interval(5000)
      .pipe(switchMap(() => this.fetchStatus()))
      .subscribe();
  }

  private stopPolling(): void {
    if (this.pollSub) {
      this.pollSub.unsubscribe();
      this.pollSub = null;
    }
  }
}
