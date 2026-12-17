// Shared auth & patient-portal token bridge for HIMS Frontend (v1.2.2).
// Handles JWT session storage, role-based access helpers, 401 redirect checks,
// and patient portal token URL helpers.

let authTokenProvider = null;
let authErrorHandler = null;

const PRIMARY_TOKEN_KEY = 'hims_access_token';
const AUTH_USER_KEY = 'hims_auth_user';
const PCT_SESSION_KEY = 'pct_hims_jwt_session_v2';
const STORAGE_KEYS = [PRIMARY_TOKEN_KEY, 'sb-access-token', 'access_token', 'token', 'hims_token'];
const SSO_TOKEN_PARAMS = ['token', 'access_token', 'jwt', 'auth_token'];

export const STAFF_ROLES = [
  'admin',
  'doctor',
  'nurse',
  'receptionist',
  'lab_tech',
  'pharmacist',
  'billing',
];

export const BILLING_VIEW_ROLES = ['admin', 'billing', 'doctor', 'receptionist'];
export const BILLING_MUTATION_ROLES = ['admin', 'billing'];
export const CLINICAL_VIEW_ROLES = ['admin', 'doctor', 'nurse'];
export const CLINICAL_MUTATION_ROLES = ['admin', 'doctor'];

export function isStaffRole(role) {
  return STAFF_ROLES.includes(role);
}

export function canViewBilling(role) {
  return BILLING_VIEW_ROLES.includes(role);
}

export function canMutateBilling(role) {
  return BILLING_MUTATION_ROLES.includes(role);
}

export function getDefaultRouteForRole(role) {
  switch (role) {
    case 'admin':
      return '/admin';
    case 'doctor':
      return '/doctor';
    case 'receptionist':
      return '/receptionist';
    case 'billing':
      return '/billing';
    case 'patient':
      return '/patient';
    default:
      return '/';
  }
}

export function getRoleCapabilities(role) {
  const isAdmin = role === 'admin';
  const isDoctor = role === 'doctor';
  const isNurse = role === 'nurse';
  const isReceptionist = role === 'receptionist';
  const isLabTech = role === 'lab_tech';
  const isPharmacist = role === 'pharmacist';
  const isBilling = role === 'billing';
  const isPatient = role === 'patient';
  const staff = isStaffRole(role);

  return {
    isStaff: staff,
    isPatient,
    isAdmin,
    // Module 2: Admin Staff
    canManageAdminStaff: isAdmin,
    // Module 3: Patients
    canViewPatients: staff,
    canMutatePatients: isAdmin || isReceptionist,
    canDeletePatient: isAdmin,
    // Module 4: OPD, Doctors & Appointments
    canViewOpd: staff,
    canManageOpdSetup: isAdmin, // departments & doctors CRUD
    canCreateAppointment: isAdmin || isReceptionist || isNurse || isPatient,
    canModifyAppointment: isAdmin || isDoctor || isNurse || isReceptionist,
    canViewOpdQueue: staff,
    // Module 5: Clinical / EMR
    canViewClinical: CLINICAL_VIEW_ROLES.includes(role),
    canMutateClinical: CLINICAL_MUTATION_ROLES.includes(role),
    canTogglePrescriptionDispensed: isAdmin || isDoctor || isPharmacist,
    // Module 6: LIMS
    canViewLims: staff,
    canManageLabTests: isAdmin || isLabTech,
    canCreateLabOrder: isAdmin || isDoctor,
    canProcessLabOrders: isAdmin || isLabTech,
    canUploadLabReport: isAdmin || isLabTech || isDoctor,
    // Module 7: Pharmacy
    canViewPharmacy: staff,
    canManagePharmacy: isAdmin || isPharmacist,
    // Module 8: Finance
    canViewBilling: canViewBilling(role),
    canMutateBilling: canMutateBilling(role),
    canViewFinanceStats: canViewBilling(role),
    // Patient Portal
    canAccessPortal: isPatient,
  };
}

export function canAccessRoute(role, pathname = '') {
  if (!role) return false;
  const cleanPath = String(pathname || '').split('?')[0].replace(/\/+$/, '') || '/';
  const caps = getRoleCapabilities(role);

  if (cleanPath === '/' || cleanPath === '/home') {
    return true;
  }
  if (cleanPath === '/patient' || cleanPath.startsWith('/patient/')) {
    return caps.isPatient;
  }
  if (cleanPath === '/doctor' || cleanPath.startsWith('/doctor/')) {
    return role === 'doctor';
  }
  if (cleanPath === '/receptionist' || cleanPath.startsWith('/receptionist/')) {
    return role === 'receptionist';
  }
  if (cleanPath === '/admin' || cleanPath.startsWith('/admin/')) {
    return caps.isAdmin;
  }
  if (cleanPath === '/billing' || cleanPath === '/bills' || cleanPath === '/billing/bills') {
    return caps.canViewBilling;
  }
  if (cleanPath === '/bills/new' || cleanPath === '/billing/bills/new') {
    return caps.canMutateBilling;
  }
  if (cleanPath.startsWith('/bills/') || cleanPath.startsWith('/billing/bills/')) {
    return caps.canViewBilling || caps.isPatient;
  }
  return false;
}

function sanitizeExtractedToken(raw) {
  let clean = String(raw || '').trim();
  if ((clean.startsWith('"') && clean.endsWith('"')) || (clean.startsWith("'") && clean.endsWith("'"))) {
    clean = clean.slice(1, -1).trim();
  }
  clean = clean.replace(/^Bearer\s+/i, '').trim();
  if (!clean || clean === 'null' || clean === 'undefined' || /\s/.test(clean)) {
    return '';
  }
  return clean;
}

export function isPublicPortalRoute(pathname = '', search = '') {
  const cleanPath = String(pathname || '').split('?')[0];
  if (cleanPath.startsWith('/pay/') || cleanPath.startsWith('/portal/pay/')) {
    return true;
  }
  if (cleanPath.endsWith('/receipt') && Boolean(getPortalTokenFromSearch(search))) {
    return true;
  }
  return false;
}

function parseHashAsParams(hash = '') {
  const raw = String(hash || '').replace(/^#/, '');
  if (!raw || !raw.includes('=')) return { prefix: '', params: null };
  const qIndex = raw.indexOf('?');
  if (raw.startsWith('/') && qIndex >= 0) {
    return {
      prefix: raw.slice(0, qIndex + 1),
      params: new URLSearchParams(raw.slice(qIndex + 1)),
    };
  }
  return {
    prefix: '',
    params: new URLSearchParams(raw.startsWith('?') ? raw.slice(1) : raw),
  };
}

/**
 * Extracts a staff/central HIMS JWT forwarded by the central login screen
 * via URL fragment (#token=, #access_token=, #jwt=) or query string
 * (?token=, ?access_token=, ?jwt=, ?auth_token=).
 * Never hijacks scoped X-Portal-Token links (/pay/:id or /bills/:id/receipt?token=...).
 */
export function extractSsoTokenFromLocation(pathname = '', search = '', hash = '') {
  const cleanPath = String(pathname || '').split('?')[0];
  if (cleanPath.startsWith('/pay/') || cleanPath.startsWith('/portal/pay/')) {
    return '';
  }

  const { params: hashParams } = parseHashAsParams(hash);
  if (hashParams) {
    for (const key of SSO_TOKEN_PARAMS) {
      const candidate = sanitizeExtractedToken(hashParams.get(key));
      if (candidate) return candidate;
    }
  }

  if (isPublicPortalRoute(cleanPath, search)) {
    return '';
  }

  if (search) {
    try {
      const searchParams = new URLSearchParams(search);
      for (const key of SSO_TOKEN_PARAMS) {
        const candidate = sanitizeExtractedToken(searchParams.get(key));
        if (candidate) return candidate;
      }
    } catch {
      // Ignore malformed query string
    }
  }

  return '';
}

/**
 * Strips central SSO token params from search and hash so tokens never linger
 * in the address bar or browser history, while preserving params like ?patientId=...
 */
export function stripSsoTokenFromLocation(pathname = '/', search = '', hash = '') {
  const cleanPath = String(pathname || '/').split('?')[0] || '/';
  const portalRoute = isPublicPortalRoute(cleanPath, search);

  let nextSearchStr = '';
  if (search) {
    try {
      const params = new URLSearchParams(search);
      for (const key of SSO_TOKEN_PARAMS) {
        if (portalRoute && key === 'token') continue;
        params.delete(key);
      }
      nextSearchStr = params.toString();
    } catch {
      nextSearchStr = String(search).replace(/^\?/, '');
    }
  }

  let nextHashStr = '';
  if (hash) {
    const { prefix, params: hashParams } = parseHashAsParams(hash);
    if (hashParams) {
      for (const key of SSO_TOKEN_PARAMS) {
        hashParams.delete(key);
      }
      const remainingHash = hashParams.toString();
      if (prefix) {
        nextHashStr = remainingHash ? `${prefix}${remainingHash}` : prefix.replace(/\?$/, '');
      } else {
        nextHashStr = remainingHash;
      }
    } else {
      nextHashStr = String(hash).replace(/^#/, '');
    }
  }

  return `${cleanPath}${nextSearchStr ? `?${nextSearchStr}` : ''}${nextHashStr ? `#${nextHashStr}` : ''}`;
}

export function getCentralLoginUrl(envOverride = null) {
  const env =
    envOverride ||
    (typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {});
  const raw = String(env.VITE_CENTRAL_LOGIN_URL || '').trim();
  if (!raw) return '';
  if (raw.startsWith('/') && !raw.startsWith('//')) {
    return raw;
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    // Reject unsafe or malformed URLs
  }
  return '';
}

export function getStaffLoginPath(envOverride = null) {
  return getCentralLoginUrl(envOverride) || '/staff-login';
}

export function setAuthTokenProvider(providerFn) {
  authTokenProvider = typeof providerFn === 'function' ? providerFn : null;
}

function readPctSession() {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(PCT_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function writePctSession(token, user) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  if (!token) {
    window.localStorage.removeItem(PCT_SESSION_KEY);
    return;
  }
  const prev = readPctSession();
  window.localStorage.setItem(
    PCT_SESSION_KEY,
    JSON.stringify({
      token,
      user: user || prev?.user || null,
      loggedInAt: prev?.loggedInAt || new Date().toISOString(),
    })
  );
}

export function getAuthToken() {
  if (authTokenProvider) {
    try {
      const provided = sanitizeExtractedToken(authTokenProvider());
      if (provided) return provided;
    } catch {
      // Ignore provider errors and check storage fallbacks
    }
  }

  if (typeof window !== 'undefined' && window.localStorage) {
    for (const key of STORAGE_KEYS) {
      const val = sanitizeExtractedToken(window.localStorage.getItem(key));
      if (val) return val;
    }
    const pct = readPctSession();
    const pctToken = sanitizeExtractedToken(pct?.token);
    if (pctToken) return pctToken;
  }

  return '';
}

export function setAuthToken(token) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  const clean = String(token || '').trim();
  if (!clean) {
    clearAuthSession();
    return;
  }
  window.localStorage.setItem(PRIMARY_TOKEN_KEY, clean);
  const existingUser = getStoredAuthUser();
  if (existingUser) {
    writePctSession(clean, existingUser);
  }
}

export function getStoredAuthUser() {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(AUTH_USER_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {
    // Fallback to PCT session
  }
  const pct = readPctSession();
  return pct?.user && typeof pct.user === 'object' ? pct.user : null;
}

export function setStoredAuthUser(user) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  if (!user) {
    window.localStorage.removeItem(AUTH_USER_KEY);
    const pct = readPctSession();
    if (pct) {
      window.localStorage.removeItem(PCT_SESSION_KEY);
    }
    return;
  }
  window.localStorage.setItem(AUTH_USER_KEY, JSON.stringify(user));
  const activeToken = sanitizeExtractedToken(window.localStorage.getItem(PRIMARY_TOKEN_KEY)) || getAuthToken();
  if (activeToken) {
    writePctSession(activeToken, user);
  }
}

export function setAuthSession(token, user) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  const clean = sanitizeExtractedToken(token);
  if (!clean) {
    clearAuthSession();
    return;
  }
  window.localStorage.setItem(PRIMARY_TOKEN_KEY, clean);
  if (user) {
    window.localStorage.setItem(AUTH_USER_KEY, JSON.stringify(user));
  } else {
    window.localStorage.removeItem(AUTH_USER_KEY);
  }
  writePctSession(clean, user || null);
}

export function clearAuthSession() {
  if (typeof window === 'undefined' || !window.localStorage) return;
  for (const key of STORAGE_KEYS) {
    window.localStorage.removeItem(key);
  }
  window.localStorage.removeItem(AUTH_USER_KEY);
  window.localStorage.removeItem(PCT_SESSION_KEY);
}

export function onAuthError(handlerFn) {
  authErrorHandler = typeof handlerFn === 'function' ? handlerFn : null;
}

export function notifyAuthError(errorInfo) {
  if (authErrorHandler) {
    try {
      authErrorHandler(errorInfo);
    } catch {
      // Prevent handler errors from masking the API error
    }
  }
}

/**
 * HIMS Integration Guide Section 2.3 Rule 2:
 * On 401 for any path other than /api/auth/* and other than X-Portal-Token
 * public payment links (/pay/:id or tokenized receipt), clear local JWT state and redirect to /login.
 */
export function shouldTriggerAuthRedirect({
  status,
  requestUrl = '',
  baseURL = '',
  headers = {},
  pathname = '',
  search = '',
} = {}) {
  if (status !== 401) return false;

  const combinedUrl = `${String(baseURL || '')}${String(requestUrl || '')}`.toLowerCase();
  if (combinedUrl.includes('/api/auth/')) return false;

  const headerKeys = Object.keys(headers || {});
  const hasPortalHeader = headerKeys.some(
    (k) => k.toLowerCase() === 'x-portal-token' && Boolean(headers[k])
  );
  if (hasPortalHeader) return false;

  const currentPath =
    pathname || (typeof window !== 'undefined' ? window.location.pathname : '');
  const currentSearch =
    search || (typeof window !== 'undefined' ? window.location.search : '');

  if (currentPath.startsWith('/pay/') || currentPath.startsWith('/portal/pay/')) {
    return false;
  }
  if (currentPath === '/staff-login' || currentPath === '/login') {
    return false;
  }
  if (currentPath.endsWith('/receipt') && Boolean(getPortalTokenFromSearch(currentSearch))) {
    return false;
  }

  return true;
}

export function getPortalTokenFromSearch(search = '') {
  if (!search && typeof window !== 'undefined') {
    search = window.location.search;
  }
  if (!search) return '';
  try {
    const params = new URLSearchParams(search);
    return (params.get('token') || '').trim();
  } catch {
    return '';
  }
}

export function appendPortalToken(url, portalToken = '') {
  const token = String(portalToken || '').trim();
  if (!url || !token) return url;
  const separator = url.includes('?') ? '&' : '?';
  return `${url}${separator}token=${encodeURIComponent(token)}`;
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1', '[::1]']);

export function isLoopbackOrigin(origin = '') {
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    return LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::\d+)?$/i.test(origin.trim());
  }
}

/**
 * Returns true when an origin points to a private RFC-1918 LAN IPv4 address
 * or `.local` hostname (reachable only on the same Wi-Fi/LAN, not over cellular data).
 */
export function isPrivateNetworkOrigin(origin = '') {
  if (!origin) return false;
  try {
    const host = new URL(origin).hostname.toLowerCase();
    if (host.endsWith('.local')) return true;
    const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
    if (!match) return false;
    const a = Number(match[1]);
    const b = Number(match[2]);
    const c = Number(match[3]);
    const d = Number(match[4]);
    if ([a, b, c, d].some((oct) => oct > 255)) return false;
    if (a === 10) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 169 && b === 254) return true;
    return false;
  } catch {
    return false;
  }
}

/**
 * Resolves the patient-reachable base URL for QR codes, Copy Link, and WhatsApp dispatch:
 * 1) Explicit VITE_PUBLIC_APP_URL (e.g. Vercel deployment or tunnel URL)
 * 2) Current browser origin when it is already non-localhost (Vercel, custom domain, LAN IP)
 * 3) Auto-detected local Wi-Fi/LAN origin in Vite dev mode (__DEV_LAN_ORIGIN__)
 * 4) Browser origin fallback
 */
export function getPublicAppOrigin(envOverride = null, locationOverride = null, devLanOverride = null) {
  const env =
    envOverride ||
    (typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {});

  const configuredPublicUrl = String(env.VITE_PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
  if (configuredPublicUrl && /^https?:\/\//i.test(configuredPublicUrl)) {
    return configuredPublicUrl;
  }

  const loc =
    locationOverride ||
    (typeof window !== 'undefined' && window.location ? window.location : null);

  if (loc?.origin && !isLoopbackOrigin(loc.origin)) {
    return String(loc.origin).replace(/\/+$/, '');
  }

  const lanOrigin = String(
    typeof devLanOverride === 'string'
      ? devLanOverride
      : env.VITE_DEV_LAN_ORIGIN || ''
  )
    .trim()
    .replace(/\/+$/, '');
  if (lanOrigin && /^https?:\/\//i.test(lanOrigin)) {
    return lanOrigin;
  }

  return loc?.origin ? String(loc.origin).replace(/\/+$/, '') : '';
}
