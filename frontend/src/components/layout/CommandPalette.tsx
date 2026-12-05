import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  CalendarCheck,
  Flask,
  MagnifyingGlass,
  Moon,
  Pill,
  Receipt,
  SignOut,
  Stethoscope,
  Sun,
  UserPlus,
  Users,
  UsersFour,
  UserSwitch,
  X,
} from '@phosphor-icons/react';
import { searchPatients } from '@/lib/patientSearch';
import { ModuleKey, useRole } from '@/context/RoleContext';
import { useTheme } from '@/context/ThemeContext';
import { fullPatientName } from '@/lib/format';
import { navigateWithTransition } from '@/lib/viewTransition';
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
  { label: 'Staff Accounts & Role Directory', path: '/admin/staff', module: 'admin_staff', icon: UsersFour },
];

interface CommandEntry {
  id: string;
  label: string;
  badge?: string;
  sublabel?: string;
  icon: typeof Users;
  accent?: boolean;
  onSelect: () => void;
}

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const { hasModuleAccess, permissions, entityRole, logout } = useRole();
  const { theme, toggleTheme } = useTheme();
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(query.trim()), 200);
    return () => window.clearTimeout(t);
  }, [query]);

  const { data: patients = [], isFetching, isError } = useQuery({
    queryKey: ['cmd-patients', debounced],
    queryFn: async () => {
      if (!debounced) return [];
      const res = await searchPatients({ query: debounced, limit: 6 });
      return res.patients;
    },
    enabled: open && entityRole !== 'patient' && debounced.length >= 2,
  });

  const accessibleRoutes = QUICK_ROUTES.filter((r) => hasModuleAccess(r.module));

  const actionEntries = useMemo<CommandEntry[]>(() => {
    const q = debounced.toLowerCase();
    const list: CommandEntry[] = [];

    if (entityRole !== 'patient') {
      accessibleRoutes
        .filter((r) => !q || r.label.toLowerCase().includes(q))
        .forEach((route) => {
          list.push({
            id: `route-${route.path}`,
            label: route.label,
            icon: route.icon,
            onSelect: () => {
              navigateWithTransition(navigate, route.path);
              onClose();
            },
          });
        });

      if (permissions.canRegisterPatient && (!q || 'register new patient'.includes(q))) {
        list.push({
          id: 'action-register-patient',
          label: 'Register New Patient',
          icon: UserPlus,
          accent: true,
          onSelect: () => {
            navigateWithTransition(navigate, '/patients?action=new');
            onClose();
          },
        });
      }
    }

    const portalCommands: CommandEntry[] = [
      {
        id: 'action-toggle-theme',
        label: `Switch to ${theme === 'dark' ? 'Daylight Light' : 'Obsidian Dark'} Theme`,
        icon: theme === 'dark' ? Sun : Moon,
        onSelect: () => {
          toggleTheme();
          onClose();
        },
      },
      {
        id: 'action-entity-portals',
        label: 'Open Multi-Entity Login Hub (/login)',
        icon: UserSwitch,
        onSelect: () => {
          navigateWithTransition(navigate, '/login');
          onClose();
        },
      },
      {
        id: 'action-logout',
        label: 'Sign Out of Active Session',
        icon: SignOut,
        onSelect: () => {
          logout();
          navigateWithTransition(navigate, '/login');
          onClose();
        },
      },
    ];

    portalCommands
      .filter((c) => !q || c.label.toLowerCase().includes(q))
      .forEach((c) => list.push(c));

    return list;
  }, [
    accessibleRoutes,
    debounced,
    entityRole,
    logout,
    navigate,
    onClose,
    permissions.canRegisterPatient,
    theme,
    toggleTheme,
  ]);

  const totalItems = patients.length + actionEntries.length;

  useEffect(() => {
    setActiveIndex(0);
  }, [debounced, open]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setDebounced('');
      setActiveIndex(0);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (totalItems > 0 ? (prev + 1) % totalItems : 0));
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          totalItems > 0 ? (prev - 1 + totalItems) % totalItems : 0
        );
        return;
      }
      if (e.key === 'Enter' && totalItems > 0) {
        e.preventDefault();
        if (activeIndex < patients.length) {
          const p = patients[activeIndex];
          navigateWithTransition(navigate, `/patients/${p.id}`);
          onClose();
        } else {
          const entry = actionEntries[activeIndex - patients.length];
          entry?.onSelect();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, totalItems, activeIndex, patients, actionEntries, navigate]);

  if (!open) return null;

  return (
    <div className="no-print fixed inset-0 z-50 flex items-start justify-center pt-[11vh] px-4">
      <div
        className="fixed inset-0 bg-black/45 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Global quick command launcher"
        className="glass-elevated relative z-10 w-full max-w-xl overflow-hidden rounded-2xl border border-[var(--border-strong)]"
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] px-4 py-3">
          <MagnifyingGlass className="h-4 w-4 text-[var(--accent)]" weight="bold" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              entityRole === 'patient'
                ? 'Jump to command or theme toggle...'
                : 'Search patient UHID, name, phone, module, or switch entity...'
            }
            className="flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <kbd className="hidden rounded border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)] sm:inline">
            ↑↓ Enter
          </kbd>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" weight="bold" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-2.5 space-y-2">
          {entityRole !== 'patient' && debounced.length >= 2 && (
            <div>
              <div className="px-2 py-1 text-[10px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)]">
                Patients
              </div>
              {isFetching ? (
                <div className="px-2.5 py-2 text-xs text-[var(--text-muted)]">
                  Searching patient directory…
                </div>
              ) : isError ? (
                <div className="px-2.5 py-2 text-xs text-rose-600 dark:text-rose-400">
                  Unable to search patients right now. Please try again.
                </div>
              ) : patients.length === 0 ? (
                <div className="px-2.5 py-2 text-xs text-[var(--text-muted)]">
                  No active patients matched "{debounced}".
                </div>
              ) : (
                patients.map((p, idx) => {
                  const isHighlighted = activeIndex === idx;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => {
                        navigateWithTransition(navigate, `/patients/${p.id}`);
                        onClose();
                      }}
                      className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm transition-colors cursor-pointer ${
                        isHighlighted
                          ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                          : 'hover:bg-[var(--bg-hover)]'
                      }`}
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
                  );
                })
              )}
            </div>
          )}

          <div>
            <div className="px-2 py-1 text-[10px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)]">
              Workspace & Commands
            </div>
            {actionEntries.map((entry, idx) => {
              const Icon = entry.icon;
              const combinedIdx = patients.length + idx;
              const isHighlighted = activeIndex === combinedIdx;

              return (
                <button
                  key={entry.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(combinedIdx)}
                  onClick={entry.onSelect}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm transition-colors cursor-pointer ${
                    isHighlighted
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-soft-text)]'
                      : entry.accent
                        ? 'text-[var(--accent)] hover:bg-[var(--accent-soft)]'
                        : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" weight={isHighlighted ? 'fill' : 'regular'} />
                  <span className="flex-1 truncate">{entry.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
