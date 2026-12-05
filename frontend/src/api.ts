const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1';
const ACCESS_KEY = 'careeros.accessToken';
const REFRESH_KEY = 'careeros.refreshToken';
let activeRefresh: Promise<boolean> | null = null;

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
    this.name = 'ApiError';
  }
}

export function saveSession(accessToken: string, refreshToken: string): void {
  sessionStorage.setItem(ACCESS_KEY, accessToken);
  sessionStorage.setItem(REFRESH_KEY, refreshToken);
}

export function clearSession(): void {
  sessionStorage.removeItem(ACCESS_KEY);
  sessionStorage.removeItem(REFRESH_KEY);
}

export function hasSession(): boolean {
  return Boolean(sessionStorage.getItem(ACCESS_KEY));
}

function refreshSession(): Promise<boolean> {
  if (activeRefresh) return activeRefresh;
  activeRefresh = performRefresh();
  return activeRefresh.finally(() => { activeRefresh = null; });
}

async function performRefresh(): Promise<boolean> {
  const refreshToken = sessionStorage.getItem(REFRESH_KEY);
  if (!refreshToken) return false;
  try {
    const response = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (!response.ok) return false;
    const result = await response.json();
    saveSession(result.data.accessToken, result.data.refreshToken);
    return true;
  } catch {
    return false;
  }
}

async function request<T>(path: string, init: RequestInit = {}, canRefresh = true): Promise<T> {
  const accessToken = sessionStorage.getItem(ACCESS_KEY);
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, { ...init, headers });
  } catch {
    throw new ApiError('Could not connect to the API. Check that the backend is running.', 0);
  }

  if (response.status === 401 && canRefresh && !path.startsWith('/auth/')) {
    if (await refreshSession()) return request<T>(path, init, false);
    clearSession();
    window.dispatchEvent(new Event('careeros:session-expired'));
  }

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(payload?.error?.message || 'The request could not be completed.', response.status);
  }
  return payload as T;
}

export const api = {
  get: <T,>(path: string) => request<T>(path),
  post: <T,>(path: string, body: unknown) => request<T>(path, { method: 'POST', body: JSON.stringify(body) }),
  put: <T,>(path: string, body: unknown) => request<T>(path, { method: 'PUT', body: JSON.stringify(body) }),
  patch: <T,>(path: string, body: unknown) => request<T>(path, { method: 'PATCH', body: JSON.stringify(body) }),
};
