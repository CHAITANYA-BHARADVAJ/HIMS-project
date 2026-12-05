import React, { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarCheck,
  Check,
  Flask,
  GearSix,
  List,
  MagnifyingGlass,
  Moon,
  Pill,
  PlugsConnected,
  Receipt,
  ShieldCheck,
  SquaresFour,
  Stethoscope,
  Sun,
  Users,
  X,
} from '@phosphor-icons/react';
import { healthService, opdService } from '@/services/hims';
import {
  DEFAULT_STAFF_UUID,
  ModuleKey,
  ROLE_MATRIX,
  StaffRole,
  useRole,
} from '@/context/RoleContext';
import { useTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';
import {
  getApiBaseUrl,
  getDefaultApiUrl,
  hasApiBaseUrlOverride,
  setApiBaseUrlOverride,
} from '@/lib/env';
import { isUuid } from '@/lib/format';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select } from '@/components/ui/FormControls';
import { CommandPalette } from './CommandPalette';

interface NavItem {
  label: string;
  to: string;
  module: ModuleKey;
  icon: typeof SquaresFour;
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Overview', to: '/', module: 'overview', icon: SquaresFour },
  { label: 'Patients', to: '/patients', module: 'patients', icon: Users },
  { label: 'OPD & Queue', to: '/opd', module: 'opd', icon: CalendarCheck },
  { label: 'Clinical EMR', to: '/clinical', module: 'clinical', icon: Stethoscope },
  { label: 'Laboratory', to: '/lims', module: 'lims', icon: Flask },
  { label: 'Pharmacy', to: '/pharmacy', module: 'pharmacy', icon: Pill },
  { label: 'Finance', to: '/finance', module: 'finance', icon: Receipt },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const queryClient = useQueryClient();
  const { theme, toggleTheme } = useTheme();
  const { pushToast } = useToast();
  const {
    role,
    setRole,
    permissions,
    activeDoctorId,
    setActiveDoctorId,
    staffUserId,
    setStaffUserId,
    hasModuleAccess,
  } = useRole();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [rolePanelOpen, setRolePanelOpen] = useState(false);
  const [connPanelOpen, setConnPanelOpen] = useState(false);
  const [apiInput, setApiInput] = useState(() => getApiBaseUrl());
  const [staffUuidDraft, setStaffUuidDraft] = useState(staffUserId);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const healthQuery = useQuery({
    queryKey: ['backend-health'],
    queryFn: () => healthService.check(),
    retry: 1,
    refetchInterval: 60_000,
  });

  const doctorsQuery = useQuery({
    queryKey: ['doctors-list-shell'],
    queryFn: async () => (await opdService.listDoctors()).data || [],
    staleTime: 60_000,
  });

  const doctors = doctorsQuery.data || [];
  const activeDoctor = doctors.find((d) => d.id === activeDoctorId) || doctors[0];

  useEffect(() => {
    if (doctors.length > 0 && !doctors.some((d) => d.id === activeDoctorId)) {
      setActiveDoctorId(doctors[0].id);
    }
  }, [doctors, activeDoctorId, setActiveDoctorId]);

  const currentNav =
    NAV_ITEMS.find((n) =>
      n.to === '/' ? location.pathname === '/' : location.pathname.startsWith(n.to)
    ) || NAV_ITEMS[0];

  const handleSaveApiUrl = () => {
    const cleaned = apiInput.trim();
    if (!cleaned) {
      setApiBaseUrlOverride(null);
      setApiInput(getDefaultApiUrl());
    } else {
      setApiBaseUrlOverride(cleaned);
    }
    queryClient.invalidateQueries();
    setConnPanelOpen(false);
    pushToast({
      type: 'info',
      title: 'Backend endpoint updated',
      description: `Requests now target ${getApiBaseUrl()}`,
    });
  };

  const handleSaveStaffUuid = () => {
    if (!isUuid(staffUuidDraft)) {
      pushToast({
        type: 'error',
        title: 'Invalid Staff UUID',
        description: 'Staff / collector ID must be a valid UUID v4.',
      });
      return;
    }
    setStaffUserId(staffUuidDraft.trim());
    pushToast({ type: 'success', title: 'Staff identity updated' });
  };

  return (
    <div className="flex min-h-[100dvh] bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Mobile Sidebar Backdrop */}
      {mobileNavOpen && (
        <div
          className="no-print fixed inset-0 z-30 bg-black/30 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] transition-transform duration-150 lg:static lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand */}
        <div className="flex h-14 items-center justify-between border-b border-[var(--border-subtle)] px-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[var(--accent)] text-[var(--accent-fg)]">
              <svg viewBox="0 0 20 20" className="h-4 w-4 fill-current" aria-hidden="true">
                <rect x="8.25" y="3" width="3.5" height="14" rx="0.75" />
                <rect x="3" y="8.25" width="14" height="3.5" rx="0.75" />
              </svg>
            </div>
            <div>
              <span className="block text-sm font-semibold tracking-tight text-[var(--text-primary)]">
                HIMS Core
              </span>
              <span className="block text-[10px] font-medium text-[var(--text-muted)]">
                Clinical Operations
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" weight="bold" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-2.5 py-3" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const allowed = hasModuleAccess(item.module);
            if (!allowed) return null;

            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-soft-text)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" weight="regular" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        {/* Active Role Card at Bottom of Sidebar */}
        <div className="border-t border-[var(--border-subtle)] p-3">
          <button
            type="button"
            onClick={() => setRolePanelOpen((v) => !v)}
            className="flex w-full items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-2 text-left transition-colors hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" weight="bold" />
                <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                  {permissions.label}
                </span>
              </div>
              <p className="mt-0.5 truncate font-mono text-[10px] text-[var(--text-muted)]">
                {role === 'doctor' && activeDoctor
                  ? activeDoctor.full_name
                  : `${staffUserId.slice(0, 8)}...`}
              </p>
            </div>
            <GearSix className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" weight="regular" />
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="app-main-column flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="no-print sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 px-4 backdrop-blur-sm sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="rounded-md border border-[var(--border-subtle)] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] lg:hidden"
              aria-label="Open menu"
            >
              <List className="h-4 w-4" weight="bold" />
            </button>
            <h1 className="truncate text-sm font-semibold text-[var(--text-primary)] sm:text-base">
              {currentNav.label}
            </h1>
          </div>

          <div className="flex items-center gap-2">
            {/* Global Search Trigger */}
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="flex h-8 items-center gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <MagnifyingGlass className="h-3.5 w-3.5" weight="bold" />
              <span className="hidden sm:inline">Search UHID or module...</span>
              <kbd className="hidden rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)] md:inline">
                Ctrl K
              </kbd>
            </button>

            {/* Backend Connection Indicator */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setApiInput(getApiBaseUrl());
                  setConnPanelOpen((v) => !v);
                  setRolePanelOpen(false);
                }}
                className="flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-pointer"
                title={`API: ${getApiBaseUrl()}`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    healthQuery.isSuccess
                      ? 'bg-emerald-500'
                      : healthQuery.isFetching
                      ? 'bg-amber-400 animate-pulse'
                      : 'bg-rose-500'
                  }`}
                />
                <span className="hidden md:inline">
                  {healthQuery.isSuccess ? 'API Online' : healthQuery.isFetching ? 'Checking' : 'Offline'}
                </span>
              </button>

              {connPanelOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setConnPanelOpen(false)}
                    aria-hidden="true"
                  />
                  <div className="absolute right-0 top-10 z-40 w-80 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-sm">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                        <PlugsConnected className="h-3.5 w-3.5 text-[var(--accent)]" weight="bold" />
                        Backend Connection
                      </span>
                      <Badge tone={healthQuery.isSuccess ? 'green' : 'red'}>
                        {healthQuery.isSuccess ? 'Connected' : 'Unreachable'}
                      </Badge>
                    </div>
                    <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
                      Default from <code className="font-mono">VITE_API_URL</code>:{' '}
                      <span className="font-mono text-[11px]">{getDefaultApiUrl()}</span>
                    </p>
                    <div className="mt-3 space-y-2.5">
                      <Field label="Active API Base URL">
                        <Input
                          value={apiInput}
                          onChange={(e) => setApiInput(e.target.value)}
                          placeholder="https://13.233.50.12.nip.io"
                        />
                      </Field>
                      <div className="flex items-center justify-between gap-2">
                        {hasApiBaseUrlOverride() ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setApiBaseUrlOverride(null);
                              setApiInput(getDefaultApiUrl());
                              queryClient.invalidateQueries();
                              setConnPanelOpen(false);
                            }}
                          >
                            Reset Default
                          </Button>
                        ) : (
                          <span />
                        )}
                        <Button size="sm" onClick={handleSaveApiUrl}>
                          Apply URL
                        </Button>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Role / Identity Switcher */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setStaffUuidDraft(staffUserId);
                  setRolePanelOpen((v) => !v);
                  setConnPanelOpen(false);
                }}
                className="flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent)]" weight="bold" />
                <span>{permissions.shortLabel}</span>
              </button>

              {rolePanelOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setRolePanelOpen(false)}
                    aria-hidden="true"
                  />
                  <div className="absolute right-0 top-10 z-40 w-80 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-sm">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-semibold text-[var(--text-primary)]">
                        Active Role & Staff Context
                      </span>
                      <Badge tone="teal">{permissions.shortLabel}</Badge>
                    </div>
                    <p className="mb-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {permissions.description}
                    </p>

                    <div className="grid grid-cols-2 gap-1.5">
                      {(Object.keys(ROLE_MATRIX) as StaffRole[]).map((r) => {
                        const active = r === role;
                        return (
                          <button
                            key={r}
                            type="button"
                            onClick={() => setRole(r)}
                            className={`flex items-center justify-between rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                              active
                                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-soft-text)]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                            }`}
                          >
                            <span>{ROLE_MATRIX[r].shortLabel}</span>
                            {active && <Check className="h-3 w-3" weight="bold" />}
                          </button>
                        );
                      })}
                    </div>

                    <div className="mt-3.5 space-y-3 border-t border-[var(--border-subtle)] pt-3">
                      <Field label="Active Doctor Profile (EMR / LIMS)">
                        <Select
                          value={activeDoctorId}
                          onChange={(e) => setActiveDoctorId(e.target.value)}
                        >
                          {doctors.length === 0 ? (
                            <option value={activeDoctorId}>Default Seed Doctor</option>
                          ) : (
                            doctors.map((doc) => (
                              <option key={doc.id} value={doc.id}>
                                {doc.full_name}
                                {doc.department?.code ? ` (${doc.department.code})` : ''}
                              </option>
                            ))
                          )}
                        </Select>
                      </Field>

                      <Field
                        label="Staff / Collector UUID (Dispense & Payments)"
                        hint="Pre-filled for dispensed_by and collected_by payloads."
                      >
                        <div className="flex gap-1.5">
                          <Input
                            value={staffUuidDraft}
                            onChange={(e) => setStaffUuidDraft(e.target.value)}
                            className="font-mono text-xs"
                          />
                          <Button size="sm" variant="secondary" onClick={handleSaveStaffUuid}>
                            Save
                          </Button>
                        </div>
                        {staffUuidDraft !== DEFAULT_STAFF_UUID && (
                          <button
                            type="button"
                            onClick={() => {
                              setStaffUuidDraft(DEFAULT_STAFF_UUID);
                              setStaffUserId(DEFAULT_STAFF_UUID);
                            }}
                            className="mt-1 text-left text-[11px] text-[var(--accent)] hover:underline cursor-pointer"
                          >
                            Use seeded staff UUID ({DEFAULT_STAFF_UUID.slice(0, 13)}...)
                          </button>
                        )}
                      </Field>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              className="flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
              title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
            >
              {theme === 'light' ? (
                <Moon className="h-4 w-4" weight="regular" />
              ) : (
                <Sun className="h-4 w-4" weight="regular" />
              )}
            </button>
          </div>
        </header>

        {/* Main Content */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6">
          {children}
        </main>
      </div>

      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />
    </div>
  );
}

export function RoleAccessGuard({
  module,
  children,
}: {
  module: ModuleKey;
  children: React.ReactNode;
}) {
  const { hasModuleAccess, permissions, setRole } = useRole();

  if (hasModuleAccess(module)) {
    return <>{children}</>;
  }

  return (
    <div className="mx-auto mt-10 max-w-lg rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center">
      <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-md bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
        <ShieldCheck className="h-5 w-5" weight="bold" />
      </div>
      <h2 className="text-base font-semibold text-[var(--text-primary)]">
        Module restricted for {permissions.label}
      </h2>
      <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
        Based on the HIMS RBAC matrix, this module is outside the {permissions.shortLabel} role
        workspace. Switch roles to access it.
      </p>
      <div className="mt-5 flex justify-center gap-2">
        <Button onClick={() => setRole('admin')}>Switch to Hospital Admin</Button>
      </div>
    </div>
  );
}
