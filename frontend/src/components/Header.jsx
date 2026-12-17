import React, { useEffect, useState } from 'react';
import { useLocation, Link } from 'react-router-dom';
import {
  ChevronRight,
  Menu,
  WifiOff,
  LogOut,
} from 'lucide-react';
import { checkBackendHealth } from '../api/billApi';
import { useAuth } from '../context/AuthContext';

function formatRoleLabel(role) {
  if (!role) return 'Guest';
  const map = {
    admin: 'Administrator',
    billing: 'Billing Desk',
    doctor: 'Doctor',
    receptionist: 'Receptionist',
    nurse: 'Nurse',
    lab_tech: 'Lab Technician',
    pharmacist: 'Pharmacist',
    patient: 'Patient',
  };
  return map[role] || role.replace(/_/g, ' ');
}

function getBreadcrumbs(pathname, role) {
  const isPatient = role === 'patient';
  const cleanPath = String(pathname || '').replace(/^\/billing(?=\/bills|$)/, '') || '/';
  const crumbs = [{ path: '/billing', label: 'Billing overview' }];

  if (cleanPath === '/' || pathname === '/billing') return crumbs;

  if (cleanPath === '/bills') {
    crumbs.push({ path: '/bills', label: 'Invoices' });
    return crumbs;
  }

  if (cleanPath === '/bills/new') {
    crumbs.push({ path: '/bills', label: 'Invoices' });
    crumbs.push({ path: '/bills/new', label: 'New invoice' });
    return crumbs;
  }

  const parts = cleanPath.split('/').filter(Boolean);
  if (parts[0] === 'bills' && parts[1]) {
    if (!isPatient) {
      crumbs.push({ path: '/bills', label: 'Invoices' });
    }
    const shortId = parts[1].length > 8 ? `${parts[1].slice(0, 8)}…` : parts[1];
    if (parts[2] === 'receipt') {
      crumbs.push({ path: `/bills/${parts[1]}`, label: `Invoice #${shortId}` });
      crumbs.push({ path: pathname, label: 'Tax receipt' });
    } else {
      crumbs.push({ path: pathname, label: `Invoice #${shortId}` });
    }
  }

  return crumbs;
}

export default function Header({ onMenuClick, isMenuOpen = false }) {
  const location = useLocation();
  const { role, isAuthenticated, signOut } = useAuth();
  const breadcrumbs = getBreadcrumbs(location.pathname, role);
  const [networkState, setNetworkState] = useState('checking');

  useEffect(() => {
    let active = true;
    const probe = async () => {
      const res = await checkBackendHealth();
      if (active) {
        setNetworkState(res.online ? 'online' : 'offline');
      }
    };

    probe();
    const timer = setInterval(probe, 30000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const todayFormatted = new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  return (
    <header className="h-[60px] bg-white flex items-center justify-between gap-3 px-4 sm:px-6 lg:px-8 no-print sticky top-0 z-30 border-b border-[var(--border)]">
      {/* Left: Mobile Menu Toggle + Breadcrumbs */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onMenuClick}
          aria-label="Open navigation menu"
          aria-expanded={isMenuOpen}
          className="lg:hidden min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
        >
          <Menu className="w-5 h-5" aria-hidden="true" />
        </button>

        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm min-w-0 overflow-hidden">
          {breadcrumbs.map((crumb, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            return (
              <React.Fragment key={crumb.path}>
                {idx > 0 && (
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" aria-hidden="true" />
                )}
                {isLast ? (
                  <span
                    aria-current="page"
                    className="font-semibold text-slate-900 truncate"
                  >
                    {crumb.label}
                  </span>
                ) : (
                  <Link
                    to={crumb.path}
                    className="text-slate-500 hover:text-teal-700 font-medium transition-colors duration-150 flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 rounded px-1"
                  >
                    {crumb.label}
                  </Link>
                )}
              </React.Fragment>
            );
          })}
        </nav>
      </div>

      {/* Right side: Quiet metadata & session role */}
      <div className="flex items-center gap-2.5 flex-shrink-0">
        <span className="hidden xl:inline-block text-xs text-slate-500 font-mono tabular-nums pr-1">
          {todayFormatted}
        </span>

        {networkState === 'offline' ? (
          <div
            role="status"
            className="connection-pill border-red-200 bg-red-50 text-red-800"
          >
            <WifiOff className="w-3.5 h-3.5 text-red-600" aria-hidden="true" />
            <span>Offline</span>
          </div>
        ) : networkState === 'checking' ? (
          <div role="status" className="hidden sm:inline-flex connection-pill is-local">
            <span className="dot-pulse" aria-hidden="true" />
            <span>Connecting</span>
          </div>
        ) : (
          <div role="status" className="hidden sm:inline-flex connection-pill is-live">
            <span className="dot-pulse" aria-hidden="true" />
            <span>Live API</span>
          </div>
        )}

        <span className="hidden sm:inline-flex role-badge">
          {formatRoleLabel(role)}
        </span>

        {isAuthenticated && (
          <button
            type="button"
            onClick={signOut}
            aria-label="Sign out of HIMS"
            title="Sign out"
            className="lg:hidden inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-red-700 transition-colors"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </header>
  );
}
