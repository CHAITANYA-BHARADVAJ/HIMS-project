import { useAuth } from '../../context/AuthContext';
import { getDefaultRouteForRole } from '../../utils/authSession';
import { Icon } from './Icon';

/**
 * Authorization Guard Component:
 * Ensures a user is logged in AND has one of the allowed roles before
 * rendering a protected portal.
 */
export function ProtectedRoute({ allowedRoles = [], navigate, children }) {
  const { isAuthenticated, initializing, role, user, logout } = useAuth();

  if (initializing) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Verifying HIMS session"
        className="min-h-screen bg-[var(--surface-canvas)] flex items-center justify-center p-4"
      >
        <div className="flex flex-col items-center gap-3">
          <div className="w-7 h-7 border-2 border-teal-700 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-medium text-slate-600">Verifying session…</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="auth-page-wrap">
        <div className="auth-card space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="brand-mark-box">
              <Icon name="shield" size={16} />
            </div>
            <div>
              <h1 className="text-base font-semibold text-slate-900 leading-tight">
                Sign in required
              </h1>
              <p className="text-xs text-slate-500">PCT-HIMS Portal Access</p>
            </div>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            Sign in with an authorized patient or staff account to open this workspace.
          </p>
          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <button type="button" className="btn btn-primary flex-1" onClick={() => navigate('/')}>
              Patient sign in
            </button>
            <button type="button" className="btn btn-outline flex-1" onClick={() => navigate('/staff-login')}>
              Staff sign in
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (allowedRoles.length > 0 && !allowedRoles.includes(role)) {
    const portalDest = getDefaultRouteForRole(role);
    return (
      <div className="auth-page-wrap">
        <div className="auth-card space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-red-50 border border-red-200 text-red-700 flex items-center justify-center">
              <Icon name="shield" size={17} />
            </div>
            <div>
              <h1 className="text-base font-semibold text-slate-900 leading-tight">
                Access restricted
              </h1>
              <p className="text-xs text-slate-500">
                Signed in as {user?.full_name || 'User'} ({role})
              </p>
            </div>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            Your current role does not have permission to view this portal section.
          </p>
          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <button
              type="button"
              className="btn btn-primary flex-1"
              onClick={() => navigate(portalDest)}
            >
              Return to my portal
            </button>
            <button
              type="button"
              className="btn btn-outline flex-1"
              onClick={() => {
                logout();
                navigate('/staff-login');
              }}
            >
              Switch account
            </button>
          </div>
        </div>
      </div>
    );
  }

  return children;
}
