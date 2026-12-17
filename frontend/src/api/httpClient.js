import axios from 'axios';
import {
  clearAuthSession,
  getAuthToken,
  notifyAuthError,
  shouldTriggerAuthRedirect,
} from '../utils/authSession.js';

export function getRuntimeEnv(envOverride) {
  if (envOverride) return envOverride;
  if (typeof import.meta !== 'undefined' && import.meta.env) {
    return import.meta.env;
  }
  return {};
}

export const runtimeEnv = getRuntimeEnv();

// In Vite dev mode, routing through Vite's local proxy avoids browser CORS issues.
const RAW_VITE_URL = String(runtimeEnv.VITE_API_URL || '').replace(/\/+$/, '');
const NORMALIZED_API_ORIGIN = RAW_VITE_URL.endsWith('/api')
  ? RAW_VITE_URL.slice(0, -4)
  : RAW_VITE_URL;

export const API_BASE = runtimeEnv.DEV ? '' : NORMALIZED_API_ORIGIN;

export function attachInterceptors(client) {
  client.interceptors.request.use((config) => {
    const hasPortalTokenHeader = Object.keys(config.headers || {}).some(
      (k) => k.toLowerCase() === 'x-portal-token' && Boolean(config.headers[k])
    );
    if (hasPortalTokenHeader) {
      return config;
    }
    const token = getAuthToken();
    if (token && !config.headers?.Authorization) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  });

  client.interceptors.response.use(
    (response) => response,
    (error) => {
      const status = error?.response?.status;
      const reqConfig = error?.config || {};
      if (
        shouldTriggerAuthRedirect({
          status,
          requestUrl: reqConfig.url || '',
          baseURL: reqConfig.baseURL || '',
          headers: reqConfig.headers || {},
        })
      ) {
        clearAuthSession();
        notifyAuthError({ status, error });
      }
      return Promise.reject(error);
    }
  );

  return client;
}

function createModuleClient(prefix) {
  return attachInterceptors(
    axios.create({
      baseURL: `${API_BASE}${prefix}`,
      headers: { 'Content-Type': 'application/json' },
    })
  );
}

export const authApi = createModuleClient('/api/auth');
export const adminApi = createModuleClient('/api/admin');
export const patientApi = createModuleClient('/api/patients');
export const opdApi = createModuleClient('/api/opd');
export const clinicalApi = createModuleClient('/api/clinical');
export const limsApi = createModuleClient('/api/lims');
export const pharmacyApi = createModuleClient('/api/pharmacy');
export const financeApi = createModuleClient('/api/finance');

// Universal Error Extractor matching HIMS Backend Guide Section 2.2
export const getErrorMessage = (error) => {
  const errData = error?.response?.data;
  if (errData?.error || errData?.message) {
    const errText = errData.error || errData.message;
    const details = errData.details;
    if (Array.isArray(details) && details.length > 0) {
      const detailMsgs = details
        .map((d) => (typeof d === 'string' ? d : d?.message || d?.field))
        .filter(Boolean)
        .join(', ');
      return detailMsgs ? `${errText} (${detailMsgs})` : errText;
    }
    if (typeof details === 'string' && details.trim()) {
      return `${errText} (${details.trim()})`;
    }
    return errText;
  }
  return error?.message || 'An unexpected error occurred.';
};
