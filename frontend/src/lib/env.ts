const API_OVERRIDE_KEY = 'hims_api_base_url';

export function getDefaultApiUrl(): string {
  const configured = (import.meta.env.VITE_API_URL || '').trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  return 'http://localhost:3000';
}

export function getApiBaseUrl(): string {
  try {
    const override = window.localStorage.getItem(API_OVERRIDE_KEY)?.trim();
    if (override) {
      return override.replace(/\/+$/, '');
    }
  } catch {
    // Ignore storage read failure in restricted environments
  }
  return getDefaultApiUrl();
}

export function setApiBaseUrlOverride(url: string | null): void {
  try {
    if (!url || !url.trim()) {
      window.localStorage.removeItem(API_OVERRIDE_KEY);
    } else {
      window.localStorage.setItem(API_OVERRIDE_KEY, url.trim().replace(/\/+$/, ''));
    }
  } catch {
    // Ignore storage write failure
  }
}

export function hasApiBaseUrlOverride(): boolean {
  try {
    return Boolean(window.localStorage.getItem(API_OVERRIDE_KEY)?.trim());
  } catch {
    return false;
  }
}

export const supabaseConfig = {
  url: (import.meta.env.VITE_SUPABASE_URL || '').trim(),
  anonKey: (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim(),
};

export const isSupabaseStorageConfigured = Boolean(supabaseConfig.url && supabaseConfig.anonKey);
