import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { getCurrentUser, getErrorMessage } from '../api/billApi';
import { api as himsApi, setAuthToken as setServiceAuthToken, setUnauthorizedHandler } from '../services/api';
import { ROLES } from '../types';
import {
  clearAuthSession,
  extractSsoTokenFromLocation,
  getAuthToken,
  getCentralLoginUrl,
  getDefaultRouteForRole,
  getRoleCapabilities,
  getStoredAuthUser,
  isPublicPortalRoute,
  isStaffRole as checkIsStaffRole,
  canViewBilling as checkCanViewBilling,
  canMutateBilling as checkCanMutateBilling,
  notifyAuthError,
  onAuthError,
  setAuthSession,
  setAuthToken,
  setAuthTokenProvider,
  setStoredAuthUser,
  stripSsoTokenFromLocation,
} from '../utils/authSession';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const navigate = useNavigate();
  const location = useLocation();

  const initialSsoToken = extractSsoTokenFromLocation(
    location.pathname,
    location.search,
    location.hash
  );
  const initialStoredToken = getAuthToken();

  const [token, setToken] = useState(() => {
    const resolved = initialSsoToken || initialStoredToken;
    if (resolved) setServiceAuthToken(resolved);
    return resolved;
  });
  const [user, setUser] = useState(() => {
    if (initialSsoToken && initialSsoToken !== initialStoredToken) {
      return null;
    }
    return getStoredAuthUser();
  });
  const [initializing, setInitializing] = useState(() => {
    const hasToken = Boolean(initialSsoToken || initialStoredToken);
    if (!hasToken || isPublicPortalRoute(location.pathname, location.search)) {
      return false;
    }
    const cachedUser = initialSsoToken && initialSsoToken !== initialStoredToken ? null : getStoredAuthUser();
    return !cachedUser;
  });
  const [sessionError, setSessionError] = useState('');
  const [didFailVerification, setDidFailVerification] = useState(false);
  const [signedOutLocally, setSignedOutLocally] = useState(false);

  const tokenRef = useRef(token);
  tokenRef.current = token;

  const verifiedTokenRef = useRef('');
  const inFlightTokenRef = useRef('');
  const requestIdRef = useRef(0);
  const mountedRef = useRef(true);

  const centralLoginUrl = useMemo(() => getCentralLoginUrl(), []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    setAuthTokenProvider(() => tokenRef.current || getAuthToken());
    return () => setAuthTokenProvider(null);
  }, []);

  // Capture any external SSO token passed in query or hash, persist it, and scrub the URL bar.
  useEffect(() => {
    const incomingToken = extractSsoTokenFromLocation(
      location.pathname,
      location.search,
      location.hash
    );
    if (!incomingToken) return;

    const currentToken = tokenRef.current || getAuthToken();
    const tokenChanged = incomingToken !== currentToken;

    if (tokenChanged) {
      verifiedTokenRef.current = '';
      setStoredAuthUser(null);
      setUser(null);
    }

    setAuthToken(incomingToken);
    setServiceAuthToken(incomingToken);
    tokenRef.current = incomingToken;
    setToken(incomingToken);
    setDidFailVerification(false);
    setSignedOutLocally(false);
    setSessionError('');

    const cleanedTarget = stripSsoTokenFromLocation(
      location.pathname,
      location.search,
      location.hash
    );
    navigate(cleanedTarget, { replace: true, state: location.state });
  }, [location.pathname, location.search, location.hash, location.state, navigate]);

  const verifyTokenWithBackend = useCallback(async (candidateToken, { force = false, silent = false } = {}) => {
    const cleanToken = String(candidateToken || '').trim();
    if (!cleanToken) {
      setInitializing(false);
      return null;
    }

    if (!force && verifiedTokenRef.current === cleanToken && getStoredAuthUser()) {
      setInitializing(false);
      return getStoredAuthUser();
    }
    if (!force && inFlightTokenRef.current === cleanToken) {
      return null;
    }

    inFlightTokenRef.current = cleanToken;
    const reqId = ++requestIdRef.current;
    if (!silent) setInitializing(true);

    try {
      const me = await getCurrentUser();
      if (!mountedRef.current || reqId !== requestIdRef.current) return null;
      verifiedTokenRef.current = cleanToken;
      setServiceAuthToken(cleanToken);
      setUser(me);
      setStoredAuthUser(me);
      setSessionError('');
      setDidFailVerification(false);
      return me;
    } catch (err) {
      if (!mountedRef.current || reqId !== requestIdRef.current) return null;
      const status = err?.response?.status;
      if (status === 401 || status === 403) {
        verifiedTokenRef.current = '';
        clearAuthSession();
        setServiceAuthToken(null);
        tokenRef.current = '';
        setToken('');
        setUser(null);
        setDidFailVerification(true);
        setSessionError(
          status === 403
            ? getErrorMessage(err) || 'This account is inactive or unauthorized for HIMS.'
            : 'Your HIMS session expired or the token was invalid.'
        );
      } else if (!silent) {
        setDidFailVerification(true);
        setSessionError(
          getErrorMessage(err) ||
            'Unable to verify your HIMS session with the backend server.'
        );
      }
      return null;
    } finally {
      if (inFlightTokenRef.current === cleanToken) {
        inFlightTokenRef.current = '';
      }
      if (mountedRef.current && reqId === requestIdRef.current) {
        setInitializing(false);
      }
    }
  }, []);

  // Verify active token on mount/token change (never probing on patient payment/receipt links).
  useEffect(() => {
    if (isPublicPortalRoute(location.pathname, location.search)) {
      setInitializing(false);
      return;
    }
    if (!token) {
      setInitializing(false);
      return;
    }

    const hasCachedUser = Boolean(user);
    verifyTokenWithBackend(token, { silent: hasCachedUser });
  }, [token, location.pathname, location.search, verifyTokenWithBackend]);

  // Listen for session updates across same-origin tabs.
  useEffect(() => {
    const handleStorage = () => {
      const nextStoredToken = getAuthToken();
      const nextStoredUser = getStoredAuthUser();
      if (!nextStoredToken && tokenRef.current) {
        verifiedTokenRef.current = '';
        setServiceAuthToken(null);
        tokenRef.current = '';
        setToken('');
        setUser(null);
        setSessionError('');
        return;
      }
      if (nextStoredToken && nextStoredToken !== tokenRef.current) {
        verifiedTokenRef.current = '';
        setServiceAuthToken(nextStoredToken);
        tokenRef.current = nextStoredToken;
        setUser(nextStoredUser);
        setToken(nextStoredToken);
        setDidFailVerification(false);
        setSignedOutLocally(false);
        setSessionError('');
      }
    };

    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const clearLocalAuth = useCallback((errorMsg = '') => {
    verifiedTokenRef.current = '';
    inFlightTokenRef.current = '';
    clearAuthSession();
    setServiceAuthToken(null);
    tokenRef.current = '';
    setToken('');
    setUser(null);
    if (errorMsg) {
      setDidFailVerification(true);
      setSessionError(errorMsg);
    }
  }, []);

  const handleAuthError = useCallback(() => {
    if (isPublicPortalRoute(location.pathname, location.search)) return;
    clearLocalAuth('Your HIMS session has expired. Please sign in again.');
  }, [location.pathname, location.search, clearLocalAuth]);

  useEffect(() => {
    onAuthError(() => {
      handleAuthError();
    });
    setUnauthorizedHandler(() => {
      handleAuthError();
    });
    return () => {
      onAuthError(null);
      setUnauthorizedHandler(null);
    };
  }, [handleAuthError]);

  const loginStaff = useCallback(async ({ identifier, password, expectedRole }) => {
    const res = await himsApi.loginStaff({ identifier, password });
    const { token: nextToken, user: nextUser } = res || {};
    if (!nextToken || !nextUser) {
      throw new Error('Invalid login response from server.');
    }
    if (expectedRole && nextUser.role !== expectedRole) {
      throw new Error(
        `Access denied: This account is "${nextUser.role}", not "${expectedRole}".`
      );
    }
    verifiedTokenRef.current = nextToken;
    setAuthSession(nextToken, nextUser);
    setServiceAuthToken(nextToken);
    tokenRef.current = nextToken;
    setToken(nextToken);
    setUser(nextUser);
    setDidFailVerification(false);
    setSignedOutLocally(false);
    setSessionError('');
    setInitializing(false);
    return { token: nextToken, user: nextUser };
  }, []);

  const loginPatient = useCallback(async ({ identifier, verification }) => {
    const res = await himsApi.loginPatient({ identifier, verification });
    const { token: nextToken, user: nextUser } = res || {};
    if (!nextToken || !nextUser) {
      throw new Error('Invalid login response from server.');
    }
    const normalizedUser = {
      ...nextUser,
      id: nextUser.patient_id || nextUser.id,
      patient_id: nextUser.patient_id || nextUser.id,
      role: ROLES.PATIENT,
    };
    verifiedTokenRef.current = nextToken;
    setAuthSession(nextToken, normalizedUser);
    setServiceAuthToken(nextToken);
    tokenRef.current = nextToken;
    setToken(nextToken);
    setUser(normalizedUser);
    setDidFailVerification(false);
    setSignedOutLocally(false);
    setSessionError('');
    setInitializing(false);
    return { token: nextToken, user: normalizedUser };
  }, []);

  const updatePatientSession = useCallback((updatedPatient) => {
    setUser((prev) => {
      if (!prev || prev.role !== ROLES.PATIENT) return prev;
      const merged = {
        ...prev,
        ...updatedPatient,
        patient_id: updatedPatient.id || prev.patient_id,
      };
      setStoredAuthUser(merged);
      return merged;
    });
  }, []);

  const retrySession = useCallback(async () => {
    const latestToken = getAuthToken();
    if (!latestToken) {
      clearLocalAuth('');
      setDidFailVerification(false);
      setSignedOutLocally(false);
      setSessionError('');
      return null;
    }
    setServiceAuthToken(latestToken);
    tokenRef.current = latestToken;
    setToken(latestToken);
    setDidFailVerification(false);
    setSignedOutLocally(false);
    setSessionError('');
    return verifyTokenWithBackend(latestToken, { force: true });
  }, [verifyTokenWithBackend, clearLocalAuth]);

  const logout = useCallback(() => {
    clearLocalAuth('');
    setSignedOutLocally(true);
    setDidFailVerification(false);
    setSessionError('');
  }, [clearLocalAuth]);

  const signOut = useCallback(() => {
    const wasPatient = user?.role === ROLES.PATIENT;
    clearLocalAuth('');
    setSignedOutLocally(true);
    setDidFailVerification(false);
    setSessionError('');
    if (centralLoginUrl && typeof window !== 'undefined') {
      window.location.assign(centralLoginUrl);
      return;
    }
    navigate(wasPatient ? '/' : '/staff-login');
  }, [user?.role, clearLocalAuth, centralLoginUrl, navigate]);

  const refreshSession = useCallback(async () => {
    const activeToken = tokenRef.current || getAuthToken();
    return verifyTokenWithBackend(activeToken, { force: true });
  }, [verifyTokenWithBackend]);

  const value = useMemo(() => {
    const role = user?.role || '';
    const session = token && user ? { token, user } : null;
    return {
      session,
      token,
      user,
      role,
      initializing,
      sessionError,
      didFailVerification,
      signedOutLocally,
      centralLoginUrl,
      isAuthenticated: Boolean(token && user),
      isStaff: checkIsStaffRole(role),
      isPatient: role === ROLES.PATIENT,
      canViewBilling: checkCanViewBilling(role),
      canMutateBilling: checkCanMutateBilling(role),
      capabilities: getRoleCapabilities(role),
      defaultRoute: getDefaultRouteForRole(role),
      loginStaff,
      loginPatient,
      updatePatientSession,
      logout,
      retrySession,
      signOut,
      refreshSession,
      notifyAuthError,
    };
  }, [
    token,
    user,
    initializing,
    sessionError,
    didFailVerification,
    signedOutLocally,
    centralLoginUrl,
    loginStaff,
    loginPatient,
    updatePatientSession,
    logout,
    retrySession,
    signOut,
    refreshSession,
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
