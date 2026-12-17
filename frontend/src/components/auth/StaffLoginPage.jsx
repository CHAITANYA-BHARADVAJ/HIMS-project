import { useState } from 'react';
import { ArrowLeft, Eye, EyeOff } from 'lucide-react';
import { Icon } from '../common/Icon';
import { BrandMark } from '../common/PortalLayout';
import { useAuth } from '../../context/AuthContext';
import { getDefaultRouteForRole } from '../../utils/authSession';
import { ROLES } from '../../types';

const ROLE_OPTIONS = [
  { key: ROLES.DOCTOR, label: 'Doctor' },
  { key: ROLES.RECEPTIONIST, label: 'Receptionist' },
  { key: ROLES.BILLING, label: 'Billing' },
  { key: ROLES.ADMIN, label: 'Admin' },
];

export function StaffLoginPage({ navigate }) {
  const { loginStaff } = useAuth();
  const [selectedRole, setSelectedRole] = useState(ROLES.DOCTOR);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!identifier.trim() || !password) {
      return setError('Enter both your staff username/email and password.');
    }

    try {
      setSubmitting(true);
      const session = await loginStaff({
        identifier,
        password,
        expectedRole: selectedRole,
      });
      const role = session.user.role;
      navigate(getDefaultRouteForRole(role));
    } catch (err) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  }

  const activeRoleMeta = ROLE_OPTIONS.find((r) => r.key === selectedRole);

  return (
    <div className="auth-page-wrap">
      <div className="w-full max-w-[440px] space-y-4">
        <div className="flex items-center justify-between">
          <button
            type="button"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors py-1"
            onClick={() => navigate('/')}
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to patient home</span>
          </button>
          <span className="text-xs text-slate-500 font-medium">Staff portal</span>
        </div>

        <div className="auth-card">
          <div className="flex items-center gap-2.5 mb-5">
            <BrandMark />
            <div className="leading-tight">
              <strong className="block text-sm font-semibold text-slate-900">PCT-HIMS</strong>
              <small className="block text-xs text-slate-500">Authorized staff sign in</small>
            </div>
          </div>

          <h1 className="text-lg font-semibold text-slate-900 tracking-tight mb-1">
            Sign in to workspace
          </h1>
          <p className="text-xs text-slate-500 mb-5">
            Select your department role and authenticate with your hospital credentials.
          </p>

          <div
            className="role-selector-tabs"
            role="tablist"
            aria-label="Staff role"
            onKeyDown={(e) => {
              const idx = ROLE_OPTIONS.findIndex((r) => r.key === selectedRole);
              if (e.key === 'ArrowRight') {
                const next = ROLE_OPTIONS[(idx + 1) % ROLE_OPTIONS.length];
                setSelectedRole(next.key);
                setError('');
              } else if (e.key === 'ArrowLeft') {
                const prev = ROLE_OPTIONS[(idx - 1 + ROLE_OPTIONS.length) % ROLE_OPTIONS.length];
                setSelectedRole(prev.key);
                setError('');
              }
            }}
          >
            {ROLE_OPTIONS.map((r) => (
              <button
                key={r.key}
                type="button"
                role="tab"
                aria-selected={selectedRole === r.key}
                className={`role-tab-btn ${selectedRole === r.key ? 'active' : ''}`}
                onClick={() => {
                  setSelectedRole(r.key);
                  setError('');
                }}
              >
                {r.label}
              </button>
            ))}
          </div>

          {error && (
            <div role="alert" className="alert-banner is-err">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="field-group">
              <label htmlFor="staff-login-identifier" className="field-label">
                Username or email
              </label>
              <input
                id="staff-login-identifier"
                type="text"
                required
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="Enter staff username or email"
              />
            </div>

            <div className="field-group">
              <label htmlFor="staff-login-password" className="field-label">
                Password
              </label>
              <div className="relative">
                <input
                  id="staff-login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  style={{ paddingRight: 42 }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <button type="submit" className="btn btn-primary btn-lg w-full" disabled={submitting}>
              <Icon name="shield" size={16} />
              <span>{submitting ? 'Verifying…' : `Sign in as ${activeRoleMeta?.label}`}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
