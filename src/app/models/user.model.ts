export type UserRole = 'admin' | 'customer';
export type OAuthProvider = 'google' | 'apple';
export type AuthProvider = 'local' | OAuthProvider;

export interface User {
  id: string;
  username: string;
  email?: string;
  displayName?: string;
  authProvider?: AuthProvider;
  role: UserRole;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface LoginPayload {
  username: string;
  password: string;
}

export interface RegisterPayload {
  username: string;
  password: string;
}

export interface OAuthPayload {
  provider: OAuthProvider;
  idToken?: string;
  email?: string;
  name?: string;
}

export interface OAuthConfig {
  googleClientId: string | null;
  appleClientId: string | null;
}

export interface KnownIp {
  ip: string;
  userAgent?: string;
  lastSeenAt?: string;
  count?: number;
}

export interface AdminUserRecord {
  _id: string;
  username: string;
  email?: string;
  displayName?: string;
  authProvider?: AuthProvider;
  role: UserRole;
  isBlocked: boolean;
  lastIp?: string;
  lastLoginAt?: string;
  lastActiveAt?: string;
  loginCount?: number;
  knownIps?: KnownIp[];
  createdAt?: string;
}

export interface ActivityLogEntry {
  _id: string;
  userId?: string;
  username?: string;
  email?: string;
  role?: string;
  action:
    | 'register'
    | 'login'
    | 'oauth_login'
    | 'failed_login'
    | 'blocked_attempt'
    | 'account_blocked'
    | 'account_unblocked';
  ip: string;
  userAgent: string;
  status: 'success' | 'warning' | 'blocked';
  details?: string;
  createdAt: string;
}
