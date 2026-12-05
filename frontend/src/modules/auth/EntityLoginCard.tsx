import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Bank,
  CheckCircle,
  CurrencyInr,
  FirstAidKit,
  Flask,
  Heartbeat,
  LockKey,
  Pill,
  ShieldCheck,
  Sparkle,
  Stethoscope,
  UserCheck,
  UserCircle,
  WarningCircle,
} from '@phosphor-icons/react';
import {
  ENTITY_PORTALS,
  EntityPortalMeta,
  EntityRole,
  useRole,
} from '@/context/RoleContext';
import { useToast } from '@/context/ToastContext';
import { authService } from '@/services/hims';
import { navigateWithTransition } from '@/lib/viewTransition';
import { MagneticButton } from '@/components/ui/MagneticButton';
import { SpotlightCard } from '@/components/ui/SpotlightCard';

export const ENTITY_ORDER: EntityRole[] = [
  'admin',
  'doctor',
  'nurse',
  'receptionist',
  'lab_tech',
  'pharmacist',
  'billing',
  'patient',
];

export const ENTITY_ICONS: Record<
  EntityRole,
  React.ComponentType<{ className?: string; weight?: 'regular' | 'bold' | 'duotone' | 'fill' }>
> = {
  admin: ShieldCheck,
  doctor: Stethoscope,
  nurse: Heartbeat,
  receptionist: FirstAidKit,
  lab_tech: Flask,
  pharmacist: Pill,
  billing: CurrencyInr,
  patient: UserCircle,
};

const DOCTOR_SAMPLE_ACCOUNTS = [
  { username: 'DOC-OPD-101', label: 'Dr. Priya Sharma · Cardiology' },
  { username: 'DOC-OPD-102', label: 'Dr. Rajesh Patel · Orthopedics' },
  { username: 'DOC-OPD-103', label: 'Dr. Ananya Iyer · General Medicine' },
];

interface EntityLoginCardProps {
  entity: EntityRole;
}

export function EntityLoginCard({ entity }: EntityLoginCardProps) {
  const portal: EntityPortalMeta = ENTITY_PORTALS[entity];
  const navigate = useNavigate();
  const { login } = useRole();
  const { pushToast } = useToast();

  const [identifier, setIdentifier] = useState(portal.demoIdentifier);
  const [passcode, setPasscode] = useState(portal.demoPasscode);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    setFormError(null);
    setIdentifier(portal.demoIdentifier);
    setPasscode(portal.demoPasscode);
  }, [entity, portal]);

  const fillDemo = () => {
    setFormError(null);
    setIdentifier(portal.demoIdentifier);
    setPasscode(portal.demoPasscode);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!identifier.trim()) {
      setFormError(`Please enter your ${portal.identifierLabel}.`);
      return;
    }
    if (!passcode.trim()) {
      setFormError(
        entity === 'patient'
          ? 'Please enter your date of birth (YYYY-MM-DD) or registered phone number.'
          : 'Please enter your portal password.'
      );
      return;
    }

    setSubmitting(true);
    try {
      if (entity === 'patient') {
        const res = await authService.loginPatient({
          identifier: identifier.trim(),
          verification: passcode.trim(),
        });
        const { token, user } = res.data;

        login({
          entityRole: 'patient',
          displayName: user.full_name,
          identifier: user.uhid || identifier.trim(),
          department: 'Patient Self-Service Portal',
          patientId: user.patient_id || user.id,
          patientUhid: user.uhid || undefined,
          token,
        });

        pushToast({
          type: 'success',
          title: `Welcome, ${user.full_name}`,
          description: `Signed in to UHID ${user.uhid || identifier.trim()}.`,
        });
        navigateWithTransition(navigate, '/my-portal');
        return;
      }

      const res = await authService.loginStaff({
        identifier: identifier.trim(),
        password: passcode,
      });
      const { token, user } = res.data;
      const serverRole = user.role as EntityRole;
      const targetPortal = ENTITY_PORTALS[serverRole] || portal;

      login({
        entityRole: serverRole,
        displayName: user.full_name,
        identifier: user.username || identifier.trim(),
        department: user.department?.name || targetPortal.department,
        doctorId: user.doctor_id || undefined,
        staffUserId: user.id,
        token,
      });

      pushToast({
        type: 'success',
        title: `Signed in as ${targetPortal.shortTitle}`,
        description: `${user.full_name}${user.department?.name ? ` — ${user.department.name}` : ''}`,
      });
      navigateWithTransition(navigate, targetPortal.landingRoute);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Authentication failed. Check your credentials and try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const Icon = ENTITY_ICONS[entity];

  return (
    <SpotlightCard surface="glass" className="p-6 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-5">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--accent)]/25 bg-[var(--accent-soft)] text-[var(--accent-soft-text)]">
            <Icon className="h-5 w-5" weight="duotone" />
          </div>
          <div>
            <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--accent-soft-text)]">
              {portal.department}
            </span>
            <h2 className="mt-0.5 text-lg font-semibold tracking-tight text-[var(--text-primary)]">
              {portal.title} Login
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
              {portal.subtitle}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={fillDemo}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <Sparkle className="h-3.5 w-3.5 text-[var(--accent)]" weight="fill" />
          Fill Sample Account
        </button>
      </div>

      {/* Capability Strip */}
      <div className="mt-4 flex flex-wrap gap-1.5">
        {portal.capabilities.map((cap) => (
          <span
            key={cap}
            className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 px-2.5 py-0.5 text-[11px] text-[var(--text-secondary)]"
          >
            <CheckCircle className="h-3 w-3 text-[var(--accent)]" weight="fill" />
            {cap}
          </span>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        {entity === 'doctor' && (
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
              Quick Pick Physician Account
            </label>
            <select
              value={
                DOCTOR_SAMPLE_ACCOUNTS.some((d) => d.username === identifier.toUpperCase())
                  ? identifier.toUpperCase()
                  : ''
              }
              onChange={(e) => {
                if (e.target.value) {
                  setIdentifier(e.target.value);
                  setPasscode(portal.demoPasscode);
                }
              }}
              className="h-9 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
            >
              <option value="">Custom physician username / email…</option>
              {DOCTOR_SAMPLE_ACCOUNTS.map((d) => (
                <option key={d.username} value={d.username}>
                  {d.username} — {d.label}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div>
            <label
              htmlFor={`id-${entity}`}
              className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]"
            >
              <UserCheck className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              {portal.identifierLabel}
            </label>
            <input
              id={`id-${entity}`}
              type="text"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder={portal.identifierPlaceholder}
              autoComplete="username"
              className="h-10 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor={`pass-${entity}`}
              className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]"
            >
              <LockKey className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              {entity === 'patient' ? 'Date of Birth or Phone' : 'Password'}
            </label>
            <input
              id={`pass-${entity}`}
              type={entity === 'patient' ? 'text' : 'password'}
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder={entity === 'patient' ? '1990-05-15 or +919876543210' : '••••••••••••'}
              autoComplete="current-password"
              className="h-10 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>
        </div>

        {formError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-700 dark:text-rose-300"
          >
            <WarningCircle className="mt-0.5 h-4 w-4 shrink-0" weight="fill" />
            <span>{formError}</span>
          </div>
        )}

        <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[11px] text-[var(--text-muted)]">
            {entity === 'patient'
              ? 'Verify with Date of Birth (YYYY-MM-DD) or registered mobile number.'
              : 'Server-verified role session · JWT bearer protected.'}
          </p>
          <MagneticButton
            type="submit"
            size="lg"
            loading={submitting}
            secondaryLabel={`Launch ${portal.shortTitle} Portal`}
            className="w-full sm:w-auto sm:min-w-[210px]"
          >
            <span>Sign in to {portal.shortTitle}</span>
            <ArrowRight className="h-4 w-4" weight="bold" />
          </MagneticButton>
        </div>
      </form>

      <div className="mt-5 flex items-center justify-between border-t border-[var(--border-subtle)] pt-3.5 text-[11px] text-[var(--text-muted)]">
        <span className="inline-flex items-center gap-1.5">
          <Bank className="h-3.5 w-3.5 text-[var(--accent)]" />
          Signed session · Encrypted clinical access
        </span>
        <span className="font-mono uppercase">{portal.entity}</span>
      </div>
    </SpotlightCard>
  );
}
