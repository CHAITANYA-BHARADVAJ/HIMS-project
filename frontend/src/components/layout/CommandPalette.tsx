import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  CalendarCheck,
  Flask,
  MagnifyingGlass,
  Pill,
  Receipt,
  Stethoscope,
  UserPlus,
  Users,
  X,
} from '@phosphor-icons/react';
import { searchPatients } from '@/lib/patientSearch';
import { useRole, ModuleKey } from '@/context/RoleContext';
import { fullPatientName } from '@/lib/format';
import { Badge } from '@/components/ui/Badge';

interface QuickRoute {
  label: string;
  path: string;
  module: ModuleKey;
  icon: typeof Users;
}

const QUICK_ROUTES: QuickRoute[] = [
  { label: 'Overview & Clinical Operations', path: '/', module: 'overview', icon: Stethoscope },
  { label: 'Patient Registry & UHID Lookup', path: '/patients', module: 'patients', icon: Users },
  { label: 'OPD Appointments & Live Queue', path: '/opd', module: 'opd', icon: CalendarCheck },
  { label: 'Clinical EMR & Consultations', path: '/clinical', module: 'clinical', icon: Stethoscope },
  { label: 'Laboratory Information System (LIMS)', path: '/lims', module: 'lims', icon: Flask },
  { label: 'Pharmacy Formulary & Dispensing', path: '/pharmacy', module: 'pharmacy', icon: Pill },
  { label: 'Billing, Invoices & Payments', path: '/finance', module: 'finance', icon: Receipt },
];

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const { hasModuleAccess, permissions } = useRole();
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(query.trim()), 200);
    return () => window.clearTimeout(t);
  }, [query]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setDebounced('');
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const { data: patients = [], isFetching, isError } = useQuery({
    queryKey: ['cmd-patients', debounced],
    queryFn: async () => {
      if (!debounced) return [];
      const res = await searchPatients({ query: debounced, limit: 6 });
      return res.patients;
    },
    enabled: open && debounced.length >= 2,
  });

  if (!open) return null;

  const accessibleRoutes = QUICK_ROUTES.filter((r) => hasModuleAccess(r.module));

  return (
    <div className="no-print fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4">
      <div
        className="fixed inset-0 bg-black/30 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Global quick search"
        className="relative z-10 w-full max-w-lg overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-sm"
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] px-3.5 py-2.5">
          <MagnifyingGlass className="h-4 w-4 text-[var(--text-muted)]" weight="bold" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search patient name, UHID (HIMS-2026-...), phone, or jump to module..."
            className="flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" weight="bold" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {debounced.length >= 2 && (
            <div className="mb-2">
              <div className="px-2 py-1 text-[11px] font-semibold text-[var(--text-muted)]">
                Patients
              </div>
              {isFetching ? (
                <div className="px-2.5 py-2 text-xs text-[var(--text-muted)]">Searching...</div>
              ) : isError ? (
                <div className="px-2.5 py-2 text-xs text-rose-600 dark:text-rose-400">
                  Failed to search patients. Check backend connection.
                </div>
              ) : patients.length === 0 ? (
                <div className="px-2.5 py-2 text-xs text-[var(--text-muted)]">
                  No active patients matched "{debounced}".
                </div>
              ) : (
                patients.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      navigate(`/patients/${p.id}`);
                      onClose();
                    }}
                    className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-sm hover:bg-[var(--bg-hover)] cursor-pointer"
                  >
                    <div>
                      <span className="font-medium text-[var(--text-primary)]">
                        {fullPatientName(p)}
                      </span>
                      <span className="ml-2 text-xs text-[var(--text-secondary)] tabular-nums">
                        {p.phone}
                      </span>
                    </div>
                    <Badge tone="teal" mono>
                      {p.uhid}
                    </Badge>
                  </button>
                ))
              )}
            </div>
          )}

          <div>
            <div className="px-2 py-1 text-[11px] font-semibold text-[var(--text-muted)]">
              Workspace Modules
            </div>
            {accessibleRoutes
              .filter(
                (r) =>
                  !debounced || r.label.toLowerCase().includes(debounced.toLowerCase())
              )
              .map((route) => {
                const Icon = route.icon;
                return (
                  <button
                    key={route.path}
                    type="button"
                    onClick={() => {
                      navigate(route.path);
                      onClose();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
                  >
                    <Icon className="h-4 w-4 text-[var(--text-secondary)]" weight="regular" />
                    <span>{route.label}</span>
                  </button>
                );
              })}

            {permissions.canRegisterPatient && (
              <button
                type="button"
                onClick={() => {
                  navigate('/patients?action=new');
                  onClose();
                }}
                className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm text-[var(--accent)] hover:bg-[var(--accent-soft)] cursor-pointer"
              >
                <UserPlus className="h-4 w-4" weight="bold" />
                <span>Register New Patient</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
