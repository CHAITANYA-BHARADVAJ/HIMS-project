import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  CalendarCheck,
  Flask,
  List,
  MagnifyingGlass,
  Moon,
  Pill,
  Receipt,
  ShieldCheck,
  SignOut,
  SquaresFour,
  Stethoscope,
  Sun,
  UserCircle,
  Users,
  UsersFour,
  UserSwitch,
  X,
} from '@phosphor-icons/react';
import { opdService } from '@/services/hims';
import {
  ENTITY_PORTALS,
  ModuleKey,
  useRole,
} from '@/context/RoleContext';
import { useTheme } from '@/context/ThemeContext';
import { navigateWithTransition } from '@/lib/viewTransition';
import { Button } from '@/components/ui/Button';
import { CommandPalette } from './CommandPalette';
import { DynamicIslandPill } from './DynamicIslandPill';
import { FloatingDock } from './FloatingDock';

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
  { label: 'Staff & Access', to: '/admin/staff', module: 'admin_staff', icon: UsersFour },
];

function getActiveModuleKey(pathname: string, isPatient: boolean): string {
  if (isPatient || pathname.startsWith('/my-portal')) return 'my-portal';
  if (pathname.startsWith('/patients')) return 'patients';
  if (pathname.startsWith('/opd')) return 'opd';
  if (pathname.startsWith('/clinical')) return 'clinical';
  if (pathname.startsWith('/lims')) return 'lims';
  if (pathname.startsWith('/pharmacy')) return 'pharmacy';
  if (pathname.startsWith('/finance')) return 'finance';
  if (pathname.startsWith('/admin')) return 'overview';
  return 'overview';
}

function ScrollProgressBar() {
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const supportsNative =
      typeof CSS !== 'undefined' &&
      typeof CSS.supports === 'function' &&
      CSS.supports('animation-timeline', 'scroll()');
    if (supportsNative) return;

    const update = () => {
      const el = barRef.current;
      if (!el) return;
      const scrollTop = window.scrollY;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const progress = docHeight > 0 ? Math.max(0, Math.min(1, scrollTop / docHeight)) : 0;
      el.style.transform = `scaleX(${progress})`;
    };

    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);

  return (
    <div
      aria-hidden="true"
      className="no-print pointer-events-none fixed inset-x-0 top-0 z-50 h-[2px] bg-transparent"
    >
      <div
        ref={barRef}
        className="scroll-progress-native h-full w-full origin-left bg-gradient-to-r from-[var(--accent)] to-[var(--accent-hover)]"
        style={{ transform: 'scaleX(0)' }}
      />
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const {
    role,
    entityRole,
    permissions,
    activeDoctorId,
    setActiveDoctorId,
    hasModuleAccess,
    sessionUser,
    logout,
  } = useRole();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);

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

  const doctorsQuery = useQuery({
    queryKey: ['doctors-list-shell'],
    queryFn: async () => (await opdService.listDoctors()).data || [],
    staleTime: 60_000,
    enabled: entityRole !== 'patient',
  });

  const doctors = doctorsQuery.data || [];
  const activeDoctor = doctors.find((d) => d.id === activeDoctorId) || doctors[0];

  useEffect(() => {
    if (doctors.length > 0 && !doctors.some((d) => d.id === activeDoctorId)) {
      setActiveDoctorId(doctors[0].id);
    }
  }, [doctors, activeDoctorId, setActiveDoctorId]);

  const isPatient = entityRole === 'patient';
  const activeModuleKey = getActiveModuleKey(location.pathname, isPatient);

  const currentNav = isPatient
    ? { label: 'Patient Health Portal' }
    : NAV_ITEMS.find((n) =>
        n.to === '/' ? location.pathname === '/' : location.pathname.startsWith(n.to)
      ) || NAV_ITEMS[0];

  return (
    <div
      data-module={activeModuleKey}
      className={`flex min-h-[100dvh] bg-[var(--bg-canvas)] text-[var(--text-primary)] ${
        theme === 'dark' ? 'obsidian-radial' : 'light-radial'
      }`}
    >
      <ScrollProgressBar />

      {/* Mobile Sidebar Backdrop */}
      {mobileNavOpen && (
        <div
          className="no-print fixed inset-0 z-30 bg-black/40 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Left Spatial Sidebar */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] lg:static lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand */}
        <div className="flex h-14 items-center justify-between border-b border-[var(--border-subtle)] px-4">
          <Link
            to={isPatient ? '/my-portal' : '/'}
            onClick={(e) => {
              e.preventDefault();
              navigateWithTransition(navigate, isPatient ? '/my-portal' : '/');
            }}
            className="flex items-center gap-2.5 group"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] shadow-[0_4px_12px_-3px_var(--accent)] transition-transform duration-200 group-hover:scale-105">
              <svg viewBox="0 0 20 20" className="h-4 w-4 fill-current" aria-hidden="true">
                <rect x="8.25" y="3" width="3.5" height="14" rx="0.75" />
                <rect x="3" y="8.25" width="14" height="3.5" rx="0.75" />
              </svg>
            </div>
            <div>
              <span className="block text-sm font-semibold tracking-tight text-[var(--text-primary)]">
                Klinik HIMS
              </span>
              <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
                {ENTITY_PORTALS[entityRole].shortTitle} Workspace
              </span>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" weight="bold" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-2.5 py-3.5" aria-label="Main navigation">
          {isPatient ? (
            <NavLink
              to="/my-portal"
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-all ${
                  isActive
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-soft-text)] shadow-[inset_0_0_0_1px_var(--accent-soft)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`
              }
            >
              <UserCircle className="h-4 w-4 shrink-0" weight="duotone" />
              <span>My Health Portal</span>
            </NavLink>
          ) : (
            NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const allowed = hasModuleAccess(item.module);
              if (!allowed) return null;

              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  onClick={(e) => {
                    e.preventDefault();
                    navigateWithTransition(navigate, item.to);
                  }}
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-all duration-150 ${
                      isActive
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-soft-text)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon
                        className="h-4 w-4 shrink-0"
                        weight={isActive ? 'fill' : 'regular'}
                      />
                      <span>{item.label}</span>
                    </>
                  )}
                </NavLink>
              );
            })
          )}
        </nav>

        {/* Active Session Entity Card at Bottom of Sidebar */}
        <div className="border-t border-[var(--border-subtle)] p-3 space-y-2">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 px-3 py-2.5">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" weight="fill" />
              <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                {sessionUser?.displayName || permissions.label}
              </span>
            </div>
            <p className="mt-0.5 truncate font-mono text-[10px] text-[var(--text-muted)]">
              {isPatient
                ? `UHID ${sessionUser?.patientUhid}`
                : role === 'doctor' && activeDoctor
                  ? activeDoctor.full_name
                  : sessionUser?.identifier || permissions.shortLabel}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => navigateWithTransition(navigate, '/login')}
              className="flex items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <UserSwitch className="h-3.5 w-3.5 text-[var(--accent)]" />
              Portals
            </button>
            <button
              type="button"
              onClick={() => {
                logout();
                navigateWithTransition(navigate, '/login');
              }}
              className="flex items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1.5 text-[11px] font-medium text-rose-600 dark:text-rose-400 transition-colors hover:border-rose-500/40 hover:bg-rose-500/10 cursor-pointer"
            >
              <SignOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="app-main-column flex min-w-0 flex-1 flex-col">
        {/* Top Bar with Translucent Blur + Dynamic Island Morphing Pill */}
        <header className="no-print sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 px-4 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="rounded-lg border border-[var(--border-subtle)] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] lg:hidden"
              aria-label="Open menu"
            >
              <List className="h-4 w-4" weight="bold" />
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent)]" />
              <h1 className="truncate text-sm font-semibold tracking-tight text-[var(--text-primary)] sm:text-base">
                {currentNav.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Global Search Trigger */}
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="flex h-9 items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/90 px-3 text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <MagnifyingGlass className="h-3.5 w-3.5 text-[var(--accent)]" weight="bold" />
              <span className="hidden sm:inline">
                {isPatient ? 'Quick menu...' : 'Search UHID or jump...'}
              </span>
              <kbd className="hidden rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)] md:inline">
                Ctrl K
              </kbd>
            </button>

            {/* Morphing Session Pill */}
            <DynamicIslandPill doctors={doctors} activeDoctor={activeDoctor} />

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
              aria-label={`Switch to ${theme === 'light' ? 'obsidian dark' : 'daylight'} mode`}
              title={`Switch to ${theme === 'light' ? 'obsidian dark' : 'daylight'} mode`}
            >
              {theme === 'light' ? (
                <Moon className="h-4 w-4" weight="duotone" />
              ) : (
                <Sun className="h-4 w-4 text-amber-400" weight="duotone" />
              )}
            </button>
          </div>
        </header>

        {/* Main Content */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 pb-24 sm:px-6">
          {children}
        </main>
      </div>

      {/* Scroll-Aware Floating Pill Dock */}
      <FloatingDock onOpenCommand={() => setCmdOpen(true)} />

      {/* Keyboard-first Command Palette */}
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
  const navigate = useNavigate();
  const { entityRole, hasModuleAccess, permissions } = useRole();

  if (hasModuleAccess(module)) {
    return <>{children}</>;
  }

  return (
    <div className="mx-auto mt-10 max-w-lg rounded-2xl glass-surface p-7 text-center">
      <div className="mx-auto mb-3.5 flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--accent)]">
        <ShieldCheck className="h-5 w-5" weight="duotone" />
      </div>
      <h2 className="text-base font-semibold text-[var(--text-primary)]">
        Restricted for {permissions.label}
      </h2>
      <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
        {entityRole === 'patient'
          ? 'Patient sessions are scoped strictly to your personal health record, appointments, and billing.'
          : `This department module is outside the ${permissions.shortLabel} role permissions.`}
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        {entityRole === 'patient' ? (
          <>
            <Button onClick={() => navigateWithTransition(navigate, '/my-portal')}>
              Go to My Health Portal
            </Button>
            <Button
              variant="secondary"
              onClick={() => navigateWithTransition(navigate, '/login')}
            >
              Staff Login
            </Button>
          </>
        ) : (
          <Button onClick={() => navigateWithTransition(navigate, '/login')}>
            Switch Portal Account
          </Button>
        )}
      </div>
    </div>
  );
}
