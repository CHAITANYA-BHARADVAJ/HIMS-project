import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  CalendarCheck,
  Flask,
  MagnifyingGlass,
  Pill,
  Receipt,
  SignOut,
  SquaresFour,
  Stethoscope,
  UserCircle,
  Users,
  UsersFour,
} from '@phosphor-icons/react';
import { ModuleKey, useRole } from '@/context/RoleContext';
import { navigateWithTransition } from '@/lib/viewTransition';

interface DockRoute {
  label: string;
  to: string;
  module?: ModuleKey;
  icon: React.ComponentType<{ className?: string; weight?: 'regular' | 'bold' | 'fill' | 'duotone' }>;
}

const STAFF_DOCK_ROUTES: DockRoute[] = [
  { label: 'Overview', to: '/', module: 'overview', icon: SquaresFour },
  { label: 'Patients', to: '/patients', module: 'patients', icon: Users },
  { label: 'OPD Queue', to: '/opd', module: 'opd', icon: CalendarCheck },
  { label: 'Clinical', to: '/clinical', module: 'clinical', icon: Stethoscope },
  { label: 'LIMS', to: '/lims', module: 'lims', icon: Flask },
  { label: 'Pharmacy', to: '/pharmacy', module: 'pharmacy', icon: Pill },
  { label: 'Finance', to: '/finance', module: 'finance', icon: Receipt },
  { label: 'Staff Admin', to: '/admin/staff', module: 'admin_staff', icon: UsersFour },
];

interface FloatingDockProps {
  onOpenCommand: () => void;
}

/**
 * Floating pill dock anchored at bottom-center on desktop viewports.
 * Smoothly hides when scrolling downward and reveals immediately when scrolling up.
 */
export function FloatingDock({ onOpenCommand }: FloatingDockProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { entityRole, hasModuleAccess, logout } = useRole();
  const [hidden, setHidden] = useState(false);
  const lastScrollY = useRef(0);

  useEffect(() => {
    lastScrollY.current = window.scrollY;
    const onScroll = () => {
      const currentY = window.scrollY;
      const delta = currentY - lastScrollY.current;
      if (currentY < 72) {
        setHidden(false);
      } else if (delta > 12) {
        setHidden(true);
      } else if (delta < -8) {
        setHidden(false);
      }
      lastScrollY.current = currentY;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const visibleItems: DockRoute[] =
    entityRole === 'patient'
      ? [{ label: 'My Portal', to: '/my-portal', icon: UserCircle }]
      : STAFF_DOCK_ROUTES.filter((r) => !r.module || hasModuleAccess(r.module));

  return (
    <nav
      aria-label="Quick floating dock"
      className={`no-print fixed bottom-4 left-1/2 z-30 hidden -translate-x-1/2 items-center gap-1 rounded-2xl glass-elevated px-2.5 py-1.5 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] md:flex ${
        hidden
          ? 'translate-y-20 opacity-0 pointer-events-none'
          : 'translate-y-0 opacity-100'
      }`}
    >
      {visibleItems.map((item) => {
        const Icon = item.icon;
        const active =
          item.to === '/'
            ? location.pathname === '/'
            : location.pathname.startsWith(item.to);

        return (
          <button
            key={item.to}
            type="button"
            onClick={() => navigateWithTransition(navigate, item.to)}
            className={`group relative flex h-10 w-10 items-center justify-center rounded-xl transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-1 hover:scale-110 active:scale-95 cursor-pointer ${
              active
                ? 'bg-[var(--accent-soft)] text-[var(--accent-soft-text)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
            }`}
            aria-label={item.label}
          >
            <Icon className="h-[18px] w-[18px]" weight={active ? 'fill' : 'regular'} />
            {active && (
              <span className="absolute -bottom-0.5 h-1 w-1 rounded-full bg-[var(--accent)]" />
            )}
            <span className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)] opacity-0 shadow-sm transition-opacity duration-150 group-hover:opacity-100">
              {item.label}
            </span>
          </button>
        );
      })}

      <span className="mx-1 h-5 w-px bg-[var(--border-subtle)]" />

      {entityRole !== 'patient' && (
        <button
          type="button"
          onClick={onOpenCommand}
          className="group relative flex h-10 w-10 items-center justify-center rounded-xl text-[var(--text-secondary)] transition-all duration-200 hover:-translate-y-1 hover:scale-110 hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
          aria-label="Command palette"
        >
          <MagnifyingGlass className="h-[18px] w-[18px]" weight="bold" />
          <span className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)] opacity-0 shadow-sm transition-opacity duration-150 group-hover:opacity-100">
            Command (Ctrl+K)
          </span>
        </button>
      )}

      <button
        type="button"
        onClick={() => {
          logout();
          navigateWithTransition(navigate, '/login');
        }}
        className="group relative flex h-10 w-10 items-center justify-center rounded-xl text-[var(--text-secondary)] transition-all duration-200 hover:-translate-y-1 hover:scale-110 hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
        aria-label="Switch Entity or Sign Out"
      >
        <SignOut className="h-[18px] w-[18px]" weight="bold" />
        <span className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)] opacity-0 shadow-sm transition-opacity duration-150 group-hover:opacity-100">
          Entity Portals / Sign Out
        </span>
      </button>
    </nav>
  );
}
