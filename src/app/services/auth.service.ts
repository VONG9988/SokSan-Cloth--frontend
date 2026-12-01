import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';
import {
  AuthResponse,
  ClientDashboardData,
  ClientTheme,
  LoginPayload,
  OAuthConfig,
  OAuthPayload,
  RegisterPayload,
  UpdateProfilePayload,
  User,
} from '../models/user.model';
import { API_BASE_URL } from './api-config';

const TOKEN_KEY = 'soksan_token';
const USER_KEY = 'soksan_user';
const THEME_KEY = 'soksan_theme';
const GUEST_KEY = 'soksan_guest_browsing';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly apiUrl = `${API_BASE_URL}/api/auth`;

  private readonly tokenSignal = signal<string | null>(this.readSessionStorage(TOKEN_KEY));
  private readonly userSignal = signal<User | null>(this.readUserStorage());
  private readonly themeSignal = signal<ClientTheme>(this.readInitialTheme());
  private readonly guestBrowsingSignal = signal<boolean>(this.readGuestStorage());

  readonly user = this.userSignal.asReadonly();
  readonly theme = this.themeSignal.asReadonly();
  readonly isGuestBrowsing = this.guestBrowsingSignal.asReadonly();
  readonly isLoggedIn = computed(() => !!this.tokenSignal() && !!this.userSignal());
  readonly isAdmin = computed(() => this.isLoggedIn() && this.userSignal()?.role === 'admin');

  constructor() {
    this.clearLegacyLocalAuth();
    this.applyTheme(this.themeSignal());
  }

  private readInitialTheme(): ClientTheme {
    const userTheme = this.readUserStorage()?.theme;
    if (userTheme === 'sand' || userTheme === 'light' || userTheme === 'dark') {
      return userTheme;
    }
    const stored = this.readLocalStorage(THEME_KEY);
    if (stored === 'sand' || stored === 'light' || stored === 'dark') {
      return stored;
    }
    return 'sand';
  }

  applyTheme(theme: ClientTheme): void {
    this.themeSignal.set(theme);
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Ignore storage errors
    }
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', theme);
    }
  }

  private readLocalStorage(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  private readSessionStorage(key: string): string | null {
    try {
      return sessionStorage.getItem(key);
    } catch {
      return null;
    }
  }

  private readUserStorage(): User | null {
    try {
      const raw = sessionStorage.getItem(USER_KEY);
      return raw ? (JSON.parse(raw) as User) : null;
    } catch {
      return null;
    }
  }

  private clearLegacyLocalAuth(): void {
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    } catch {
      // Ignore storage errors
    }
  }

  private readGuestStorage(): boolean {
    try {
      return sessionStorage.getItem(GUEST_KEY) === 'true';
    } catch {
      return false;
    }
  }

  enterGuestMode(): void {
    try {
      sessionStorage.setItem(GUEST_KEY, 'true');
    } catch {
      // Ignore storage errors
    }
    this.guestBrowsingSignal.set(true);
  }

  clearGuestMode(): void {
    try {
      sessionStorage.removeItem(GUEST_KEY);
    } catch {
      // Ignore storage errors
    }
    this.guestBrowsingSignal.set(false);
  }

  private persistSession(res: AuthResponse): void {
    this.clearGuestMode();
    this.clearLegacyLocalAuth();
    try {
      sessionStorage.setItem(TOKEN_KEY, res.token);
      sessionStorage.setItem(USER_KEY, JSON.stringify(res.user));
    } catch {
      // Ignore storage errors
    }
    this.tokenSignal.set(res.token);
    this.userSignal.set(res.user);
    if (res.user.theme) {
      this.applyTheme(res.user.theme);
    }
  }

  private updateStoredUser(user: User): void {
    try {
      sessionStorage.setItem(USER_KEY, JSON.stringify(user));
    } catch {
      // Ignore storage errors
    }
    this.userSignal.set(user);
    if (user.theme) {
      this.applyTheme(user.theme);
    }
  }

  getToken(): string | null {
    return this.tokenSignal();
  }

  login(payload: LoginPayload): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.apiUrl}/login`, payload)
      .pipe(tap((res) => this.persistSession(res)));
  }

  register(payload: RegisterPayload): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.apiUrl}/register`, payload)
      .pipe(tap((res) => this.persistSession(res)));
  }

  getOAuthConfig(): Observable<OAuthConfig> {
    return this.http.get<OAuthConfig>(`${this.apiUrl}/oauth/config`);
  }

  loginWithOAuth(payload: OAuthPayload): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.apiUrl}/oauth`, payload)
      .pipe(tap((res) => this.persistSession(res)));
  }

  updateProfile(payload: UpdateProfilePayload): Observable<{ user: User }> {
    return this.http
      .patch<{ user: User }>(`${this.apiUrl}/profile`, payload)
      .pipe(tap((res) => this.updateStoredUser(res.user)));
  }

  getClientDashboard(): Observable<ClientDashboardData> {
    return this.http.get<ClientDashboardData>(`${this.apiUrl}/dashboard`);
  }

  logout(): void {
    this.clearGuestMode();
    this.clearLegacyLocalAuth();
    try {
      sessionStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(USER_KEY);
    } catch {
      // Ignore storage errors
    }
    this.tokenSignal.set(null);
    this.userSignal.set(null);
    this.router.navigate(['/login']);
  }
}
