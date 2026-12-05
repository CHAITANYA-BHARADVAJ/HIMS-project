import { ApiErrorDetail, ApiResponse } from '@/types/hims';
import { getApiBaseUrl } from './env';

const AUTH_TOKEN_KEY = 'hims_auth_token';

export function getAuthToken(): string | null {
  try {
    return window.localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null) {
  try {
    if (token) {
      window.localStorage.setItem(AUTH_TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(AUTH_TOKEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export class ApiError extends Error {
  status: number;
  code?: string;
  details: ApiErrorDetail[];
  fieldErrors: Record<string, string>;

  constructor(params: {
    message: string;
    status: number;
    code?: string;
    details?: ApiErrorDetail[] | string;
  }) {
    super(params.message);
    this.name = 'ApiError';
    this.status = params.status;
    this.code = params.code;

    if (Array.isArray(params.details)) {
      this.details = params.details;
    } else if (typeof params.details === 'string' && params.details) {
      this.details = [{ field: 'general', message: params.details }];
    } else {
      this.details = [];
    }

    this.fieldErrors = {};
    for (const d of this.details) {
      if (d.field && !this.fieldErrors[d.field]) {
        this.fieldErrors[d.field] = d.message;
      }
    }
  }
}

function buildEndpointUrl(path: string): string {
  const base = getApiBaseUrl();
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  // Guard against base already ending in /api when path starts with /api
  if (base.endsWith('/api') && normalizedPath.startsWith('/api/')) {
    return `${base}${normalizedPath.slice(4)}`;
  }
  return `${base}${normalizedPath}`;
}

export async function requestJson<T>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const url = buildEndpointUrl(path);
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const token = getAuthToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(url, { ...init, headers });
  } catch (err) {
    throw new ApiError({
      message:
        err instanceof Error
          ? `Network connection error (${err.message}). Please check your connection and try again.`
          : 'Network request failed',
      status: 0,
    });
  }

  let payload: unknown = null;
  const text = await response.text();
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { error: text };
    }
  }

  if (!response.ok) {
    const errObj = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
    const rawMsg =
      (typeof errObj.error === 'string' && errObj.error) ||
      (typeof errObj.message === 'string' && errObj.message) ||
      `Request failed with status ${response.status}`;

    if (response.status === 401 && !path.startsWith('/api/auth/')) {
      setAuthToken(null);
      window.dispatchEvent(new CustomEvent('hims:unauthorized'));
    }

    throw new ApiError({
      message: rawMsg,
      status: response.status,
      code: typeof errObj.code === 'string' ? errObj.code : undefined,
      details:
        Array.isArray(errObj.details) || typeof errObj.details === 'string'
          ? (errObj.details as ApiErrorDetail[] | string)
          : undefined,
    });
  }

  return payload as T;
}

export async function apiGet<T>(path: string): Promise<ApiResponse<T>> {
  return requestJson<ApiResponse<T>>(path, { method: 'GET' });
}

export async function apiPost<T>(path: string, body: unknown): Promise<ApiResponse<T>> {
  return requestJson<ApiResponse<T>>(path, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export async function apiPatch<T>(path: string, body?: unknown): Promise<ApiResponse<T>> {
  return requestJson<ApiResponse<T>>(path, {
    method: 'PATCH',
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

export async function apiDelete<T>(path: string): Promise<ApiResponse<T>> {
  return requestJson<ApiResponse<T>>(path, { method: 'DELETE' });
}

export function buildQuery(params: Record<string, string | number | boolean | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [key, val] of Object.entries(params)) {
    if (val !== undefined && val !== null && val !== '') {
      sp.set(key, String(val));
    }
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}
