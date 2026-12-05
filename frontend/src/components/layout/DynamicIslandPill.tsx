import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CaretDown,
  Hospital,
  ShieldCheck,
  SignOut,
  Stethoscope,
  UserSwitch,
} from '@phosphor-icons/react';
import { useRole } from '@/context/RoleContext';
import { navigateWithTransition } from '@/lib/viewTransition';
import { Doctor } from '@/types/hims';
import { Badge } from '@/components/ui/Badge';
import { Field, Select } from '@/components/ui/FormControls';

interface DynamicIslandPillProps {
  doctors: Doctor[];
  activeDoctor?: Doctor;
}

export function DynamicIslandPill({
  doctors,
  activeDoctor,
}: DynamicIslandPillProps) {
  const navigate = useNavigate();
  const {
    role,
    entityRole,
    permissions,
    activeDoctorId,
    setActiveDoctorId,
    sessionUser,
    logout,
  } = useRole();

  const [expanded, setExpanded] = useState(false);
  const isPatient = entityRole === 'patient';

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className={`group flex h-9 items-center gap-2 rounded-full border px-3 text-xs transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer ${
          expanded
            ? 'border-[var(--accent)] bg-[var(--bg-surface)] shadow-[0_0_0_2px_var(--accent-soft)]'
            : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface)]'
        }`}
      >
        <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />

        <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
          <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent)]" weight="fill" />
          <span>{permissions.shortLabel}</span>
        </span>

        <span className="hidden h-3 w-px bg-[var(--border-subtle)] md:inline-block" />

        <span className="hidden max-w-[140px] truncate font-mono text-[10px] text-[var(--text-muted)] md:inline">
          {isPatient
            ? sessionUser?.patientUhid
            : role === 'doctor' && activeDoctor
              ? activeDoctor.full_name
              : sessionUser?.identifier || 'Main Campus'}
        </span>

        <CaretDown
          className={`h-3 w-3 text-[var(--text-muted)] transition-transform duration-200 ${
            expanded ? 'rotate-180 text-[var(--accent)]' : ''
          }`}
          weight="bold"
        />
      </button>

      {expanded && (
        <>
          <div
            className="fixed inset-0 z-30"
            onClick={() => setExpanded(false)}
            aria-hidden="true"
          />
          <div className="glass-elevated absolute right-0 top-11 z-40 w-[336px] max-w-[calc(100vw-2rem)] origin-top-right rounded-2xl p-4">
            <div className="flex items-start justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-soft-text)]">
                  <Hospital className="h-4 w-4" weight="duotone" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                    {sessionUser?.displayName || permissions.label}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-[var(--text-muted)]">
                    {sessionUser?.department || permissions.shortLabel}
                  </p>
                </div>
              </div>
              <Badge tone="teal">{permissions.shortLabel}</Badge>
            </div>

            <div className="mt-3 space-y-3">
              {!isPatient ? (
                <>
                  {role === 'admin' && doctors.length > 0 && (
                    <Field label="Default Physician Context (EMR / LIMS)">
                      <Select
                        value={activeDoctorId}
                        onChange={(e) => setActiveDoctorId(e.target.value)}
                      >
                        {doctors.map((doc) => (
                          <option key={doc.id} value={doc.id}>
                            {doc.full_name}
                            {doc.department?.code ? ` (${doc.department.code})` : ''}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  )}

                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 p-3 text-xs text-[var(--text-secondary)]">
                    <p className="font-medium text-[var(--text-primary)]">
                      Authenticated Server Session
                    </p>
                    <p className="mt-0.5 text-[11px]">
                      Permissions enforced for{' '}
                      <span className="font-mono font-medium text-[var(--text-primary)]">
                        {sessionUser?.identifier}
                      </span>
                      . To operate as another role, sign in via Entity Portals.
                    </p>
                  </div>
                </>
              ) : (
                <div className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 p-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                  <Stethoscope
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]"
                    weight="duotone"
                  />
                  <div>
                    <p className="font-medium text-[var(--text-primary)]">Personal Health Access</p>
                    <p className="mt-0.5">
                      UHID{' '}
                      <span className="font-mono font-semibold text-[var(--text-primary)]">
                        {sessionUser?.patientUhid}
                      </span>
                    </p>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setExpanded(false);
                    navigateWithTransition(navigate, '/login');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer"
                >
                  <UserSwitch className="h-3.5 w-3.5 text-[var(--accent)]" />
                  Switch Account
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setExpanded(false);
                    logout();
                    navigateWithTransition(navigate, '/login');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/25 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                >
                  <SignOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
