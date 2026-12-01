import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { ActivityLogEntry, AdminUserRecord } from '../models/user.model';
import { API_BASE_URL } from './api-config';

@Injectable({ providedIn: 'root' })
export class UserSecurityService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${API_BASE_URL}/api/users`;

  getUsers(): Observable<AdminUserRecord[]> {
    return this.http.get<AdminUserRecord[]>(this.apiUrl);
  }

  getSecurityLogs(limit = 100): Observable<ActivityLogEntry[]> {
    return this.http.get<ActivityLogEntry[]>(`${this.apiUrl}/logs?limit=${limit}`);
  }

  toggleBlockUser(userId: string, isBlocked: boolean): Observable<AdminUserRecord> {
    return this.http.patch<AdminUserRecord>(`${this.apiUrl}/${userId}/block`, { isBlocked });
  }
}
