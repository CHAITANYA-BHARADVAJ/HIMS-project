import { useEffect, useState } from 'react';
import { ArrowRight, CalendarCheck2, FlaskConical, Receipt } from 'lucide-react';
import { StatusBadge } from '../common/StatusBadge';
import { BrandMark } from '../common/PortalLayout';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';
import { getDefaultRouteForRole } from '../../utils/authSession';
import { ROLES } from '../../types';

const PUBLIC_DEPARTMENTS = [
  { code: 'CARD', name: 'Cardiology', desc: 'Outpatient cardiac consultations, ECG review, and vascular follow-ups.' },
  { code: 'ORTH', name: 'Orthopedics', desc: 'Bone, joint, fracture management, and musculoskeletal clinics.' },
  { code: 'GENM', name: 'General Medicine', desc: 'Primary adult outpatient care, fever clinics, and chronic condition management.' },
  { code: 'PEDI', name: 'Pediatrics', desc: 'Infant, child, and adolescent outpatient consultations and immunizations.' },
  { code: 'DERM', name: 'Dermatology', desc: 'Clinical dermatology, skin diagnostics, and follow-up care.' },
];

export function FrontPage({ navigate }) {
  const { isAuthenticated, role, user, loginPatient, logout } = useAuth();

  const [serverOnline, setServerOnline] = useState(false);
  const [departments, setDepartments] = useState([]);
  const [doctors, setDoctors] = useState([]);

  const [identifier, setIdentifier] = useState('');
  const [verification, setVerification] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api
      .checkHealth()
      .then((res) => {
        if (active && res?.status === 'ok') setServerOnline(true);
      })
      .catch(() => {
        if (active) setServerOnline(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Only call protected /api/opd/* endpoints when authenticated
  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    Promise.all([api.getDepartments(), api.getDoctors()])
      .then(([depts, docs]) => {
        if (active) {
          setDepartments(depts);
          setDoctors(docs);
        }
      })
      .catch(() => {
        /* ignore */
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated]);

  async function handlePatientLogin(e) {
    e.preventDefault();
    setError('');
    if (!identifier.trim() || !verification.trim()) {
      return setError('Enter your UHID or registered phone number, and your date of birth.');
    }
    try {
      setSubmitting(true);
      await loginPatient({ identifier, verification });
      navigate('/patient');
    } catch (err) {
      setError(err.message || 'Patient sign-in failed. Verify your UHID/phone and date of birth.');
    } finally {
      setSubmitting(false);
    }
  }

  const portalPath = getDefaultRouteForRole(role);
  const roleLabel =
    role === ROLES.PATIENT
      ? 'Patient'
      : role === ROLES.BILLING
      ? 'Billing'
      : role
      ? role.replace(/_/g, ' ')
      : '';

  return (
    <div className="min-h-screen bg-[var(--bg-page)] text-slate-900">
      {/* Quiet Top Bar */}
      <header className="public-header">
        <div className="public-header-inner">
          <div className="flex items-center gap-2.5">
            <BrandMark />
            <div className="leading-tight">
              <strong className="block text-[15px] font-semibold tracking-tight text-slate-900">
                PCT-HIMS
              </strong>
              <small className="block text-[11.5px] text-slate-500 font-medium">
                Hospital Information &amp; Billing
              </small>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <span role="status" aria-live="polite" className={`connection-pill ${serverOnline ? 'is-live' : 'is-local'}`}>
              <span className="dot-pulse" aria-hidden="true" />
              {serverOnline ? 'System online' : 'Connecting'}
            </span>

            {isAuthenticated && (
              <>
                <button
                  type="button"
                  className="btn btn-primary btn-xs"
                  onClick={() => navigate(portalPath)}
                >
                  Open {roleLabel} portal
                </button>
                <button type="button" className="btn btn-outline btn-xs" onClick={logout}>
                  Sign out
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="public-main">
        {/* Asymmetric Hero Split */}
        <section className="hero-split">
          <div className="space-y-6 pt-1">
            <div className="space-y-3 max-w-xl">
              <h1 className="text-2xl sm:text-[32px] font-semibold tracking-tight text-slate-950 leading-[1.2]">
                Outpatient appointments, clinical records, and billing in one place
              </h1>
              <p className="text-[15px] text-slate-600 leading-relaxed">
                Sign in with your Universal Hospital ID (UHID) or registered mobile number to book
                OPD visits, review prescriptions, download lab reports, and settle invoices.
              </p>
            </div>

            {/* Clean 2-column hairline service overview (no 3-card grid) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 border border-[var(--border)] rounded-xl bg-white overflow-hidden">
              <div className="p-4 border-b sm:border-r border-[var(--border)] flex items-start gap-3">
                <CalendarCheck2 className="w-4 h-4 text-teal-700 mt-0.5 flex-shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold text-slate-900">OPD token booking</p>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    Reserve slots across {departments.length || PUBLIC_DEPARTMENTS.length} outpatient specialties.
                  </p>
                </div>
              </div>
              <div className="p-4 border-b border-[var(--border)] flex items-start gap-3">
                <FlaskConical className="w-4 h-4 text-teal-700 mt-0.5 flex-shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold text-slate-900">Diagnostic reports</p>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    Download verified laboratory PDFs once published by LIMS.
                  </p>
                </div>
              </div>
              <div className="p-4 border-b sm:border-b-0 sm:border-r border-[var(--border)] flex items-start gap-3">
                <Receipt className="w-4 h-4 text-teal-700 mt-0.5 flex-shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold text-slate-900">Invoices &amp; receipts</p>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    Review itemized charges, pay balances online, and save tax receipts.
                  </p>
                </div>
              </div>
              <div className="p-4 flex items-start gap-3 bg-slate-50/70">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">First visit to the hospital?</p>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    Register at the Reception Desk to receive your <span className="font-mono text-slate-800">HIMS-YYYY-NNNNN</span> ID.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Patient Sign-In or Active Session */}
          {isAuthenticated ? (
            <div className="panel-card space-y-4">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-slate-900">Active session</h2>
                <p className="text-sm text-slate-600">
                  Signed in as <strong className="font-semibold text-slate-900">{user?.full_name || 'User'}</strong> ({roleLabel}).
                </p>
              </div>
              <div className="flex flex-col gap-2 pt-1">
                <button
                  type="button"
                  className="btn btn-primary btn-lg w-full justify-between"
                  onClick={() => navigate(portalPath)}
                >
                  <span>Open {roleLabel} portal</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <button type="button" className="btn btn-outline w-full" onClick={logout}>
                  Sign out
                </button>
              </div>
            </div>
          ) : (
            <div className="panel-card">
              <div className="mb-5">
                <h2 className="text-base font-semibold text-slate-900">Patient portal sign in</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Verify your identity with your UHID or phone number and date of birth.
                </p>
              </div>

              {error && (
                <div role="alert" className="alert-banner is-err">
                  {error}
                </div>
              )}

              <form onSubmit={handlePatientLogin} className="space-y-4">
                <div className="field-group">
                  <label htmlFor="fp-patient-identifier" className="field-label">
                    UHID or registered phone <span className="req">*</span>
                  </label>
                  <input
                    id="fp-patient-identifier"
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="e.g. HIMS-2026-00001 or 9876543210"
                  />
                </div>

                <div className="field-group">
                  <label htmlFor="fp-patient-dob" className="field-label">
                    Date of birth <span className="req">*</span>
                  </label>
                  <input
                    id="fp-patient-dob"
                    type="date"
                    required
                    value={verification}
                    onChange={(e) => setVerification(e.target.value)}
                  />
                </div>

                <button type="submit" className="btn btn-primary btn-lg w-full" disabled={submitting}>
                  {submitting ? 'Verifying…' : 'Sign in to patient portal'}
                </button>
              </form>
            </div>
          )}
        </section>

        {/* Clinical Departments Directory (Clean 2-column hairline grid, never 3-col) */}
        <section className="panel-card p-0 overflow-hidden">
          <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Clinical departments</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {isAuthenticated
                  ? 'Live outpatient specialties and currently available consultants.'
                  : 'Hospital outpatient specialties. Sign in above to check live slot availability.'}
              </p>
            </div>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {(isAuthenticated && departments.length > 0 ? departments.length : PUBLIC_DEPARTMENTS.length)} specialties
            </span>
          </div>

          {isAuthenticated && departments.length > 0 ? (
            <div className="directory-grid">
              {departments.map((dept) => {
                const deptDocs = doctors.filter(
                  (d) => String(d.department_id) === String(dept.id) && d.is_available
                );
                return (
                  <div key={dept.id} className="directory-item">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="dept-code">{dept.code}</span>
                        <h3 className="text-sm font-semibold text-slate-900 truncate">{dept.name}</h3>
                      </div>
                      <span className="text-xs text-slate-500 tabular-nums flex-shrink-0">
                        {deptDocs.length} available
                      </span>
                    </div>
                    {deptDocs.length > 0 ? (
                      <div className="divide-y divide-slate-100 pt-1">
                        {deptDocs.map((doc) => (
                          <div key={doc.id} className="py-2 flex items-center justify-between gap-3 text-sm">
                            <div className="min-w-0">
                              <p className="font-medium text-slate-900 truncate">{doc.full_name}</p>
                              <p className="text-xs text-slate-500 truncate">{doc.specialization || dept.name}</p>
                            </div>
                            <StatusBadge status="available" label="Available" />
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500">No doctors currently on duty</p>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="directory-grid">
              {PUBLIC_DEPARTMENTS.map((dept) => (
                <div key={dept.code} className="directory-item">
                  <div className="flex items-center gap-2.5">
                    <span className="dept-code">{dept.code}</span>
                    <h3 className="text-sm font-semibold text-slate-900">{dept.name}</h3>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{dept.desc}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
