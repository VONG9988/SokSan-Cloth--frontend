const PRODUCTION_API_BASE_URL = 'https://soksan-cloth-backend.onrender.com';
const LOCAL_API_BASE_URL = 'http://localhost:5000';

export function resolveApiBaseUrl(): string {
  if (typeof window === 'undefined') {
    return PRODUCTION_API_BASE_URL;
  }

  const hostname = window.location.hostname;
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    return LOCAL_API_BASE_URL;
  }

  return PRODUCTION_API_BASE_URL;
}

export const API_BASE_URL = resolveApiBaseUrl();
