import React, { useEffect, useRef } from 'react';
import { NavLink, Link, useLocation } from 'react-router-dom';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  LayoutDashboard,
  FileText,
  PlusCircle,
  X,
  LogOut,
  ArrowUpRight,
} from 'lucide-react';
import {
  getDrawerVariants,
  getOverlayBackdropVariants,
} from '../utils/motionTokens';
import { useAuth } from '../context/AuthContext';
import { canAccessRoute } from '../utils/authSession';
import { BrandMark } from './common/PortalLayout';

function getBillingNavItems(role) {
  if (!role) return [];
  const items = [
    { to: '/billing', icon: LayoutDashboard, label: 'Billing overview' },
    { to: '/bills', icon: FileText, label: 'Invoices' },
    { to: '/bills/new', icon: PlusCircle, label: 'New invoice' },
  ];
  return items.filter((item) => canAccessRoute(role, item.to));
}

function getPortalReturnMeta(role) {
  switch (role) {
    case 'admin':
      return { to: '/admin', label: 'Admin Portal' };
    case 'doctor':
      return { to: '/doctor', label: 'Doctor Portal' };
    case 'receptionist':
      return { to: '/receptionist', label: 'Receptionist Portal' };
    case 'patient':
      return { to: '/patient', label: 'Patient Portal' };
    default:
      return null;
  }
}

function getInitials(name = 'Billing') {
  return String(name || 'B')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0].toUpperCase())
    .join('');
}

function SidebarContent({ onClose, showCloseButton, closeBtnRef }) {
  const { pathname } = useLocation();
  const { user, role, signOut } = useAuth();

  const navItems = getBillingNavItems(role);
  const portalReturn = getPortalReturnMeta(role);

  const isNavItemActive = (to) => {
    const cleanPath = pathname.replace(/\/+$/, '') || '/';
    if (to === '/billing') return cleanPath === '/billing';
    if (to === '/bills') {
      return (
        cleanPath === '/bills' ||
        cleanPath === '/billing/bills' ||
        ((cleanPath.startsWith('/bills/') || cleanPath.startsWith('/billing/bills/')) &&
          !cleanPath.endsWith('/new'))
      );
    }
    if (to === '/bills/new') {
      return cleanPath === '/bills/new' || cleanPath === '/billing/bills/new';
    }
    return cleanPath === to || cleanPath.startsWith(`${to}/`);
  };

  return (
    <>
      {/* Brand Identity */}
      <div className="h-[60px] px-4 border-b border-[var(--border)] flex items-center justify-between gap-2">
        <Link
          to="/billing"
          onClick={() => onClose && onClose()}
          className="flex items-center gap-2.5 min-w-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
        >
          <BrandMark />
          <div className="min-w-0 leading-tight">
            <p className="text-[14px] font-semibold tracking-tight text-slate-900 truncate">
              PCT-HIMS
            </p>
            <p className="text-[11.5px] text-slate-500 font-medium truncate">
              Billing Desk
            </p>
          </div>
        </Link>

        {showCloseButton && (
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="lg:hidden min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Navigation */}
      <nav aria-label="Primary navigation" className="flex-1 px-2.5 py-4 space-y-5 overflow-y-auto">
        <div>
          <p className="px-2.5 pb-1.5 text-[11.5px] font-semibold text-slate-500">
            Revenue &amp; Invoices
          </p>
          <div className="space-y-0.5">
            {navItems.map(({ to, icon: Icon, label }) => {
              const itemActive = isNavItemActive(to);
              return (
                <NavLink
                  key={to}
                  to={to}
                  end
                  onClick={() => onClose && onClose()}
                  className={() =>
                    `flex items-center gap-2.5 min-h-[38px] px-2.5 py-1.5 rounded-lg text-[13.5px] border transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 ${
                      itemActive
                        ? 'bg-white border-[var(--border)] text-teal-700 font-semibold shadow-sm'
                        : 'border-transparent text-slate-600 hover:bg-[#eff2f5] hover:text-slate-900 font-medium'
                    }`
                  }
                >
                  <Icon
                    aria-hidden="true"
                    className={`w-[17px] h-[17px] flex-shrink-0 ${
                      itemActive ? 'text-teal-700' : 'text-slate-500'
                    }`}
                    strokeWidth={1.75}
                  />
                  <span className="truncate">{label}</span>
                </NavLink>
              );
            })}
          </div>
        </div>

        {(portalReturn || true) && (
          <div>
            <p className="px-2.5 pb-1.5 text-[11.5px] font-semibold text-slate-500">
              Shortcuts
            </p>
            <div className="space-y-0.5">
              {portalReturn && (
                <Link
                  to={portalReturn.to}
                  onClick={() => onClose && onClose()}
                  className="flex items-center justify-between gap-2 min-h-[38px] px-2.5 py-1.5 rounded-lg text-[13.5px] font-medium text-slate-600 hover:bg-[#eff2f5] hover:text-slate-900 transition-colors"
                >
                  <span className="truncate">{portalReturn.label}</span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" aria-hidden="true" />
                </Link>
              )}
              <Link
                to="/"
                onClick={() => onClose && onClose()}
                className="flex items-center justify-between gap-2 min-h-[38px] px-2.5 py-1.5 rounded-lg text-[13.5px] font-medium text-slate-600 hover:bg-[#eff2f5] hover:text-slate-900 transition-colors"
              >
                <span className="truncate">Hospital Home</span>
                <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" aria-hidden="true" />
              </Link>
            </div>
          </div>
        )}
      </nav>

      {/* Footer */}
      <div className="p-2.5 border-t border-[var(--border)] space-y-1.5">
        <div className="flex items-center gap-2.5 px-2.5 py-2 bg-white border border-[var(--border)] rounded-lg">
          <div className="user-avatar">{getInitials(user?.full_name || 'Billing')}</div>
          <div className="min-w-0 flex-1 leading-tight">
            <p className="text-[13px] font-semibold text-slate-900 truncate">
              {user?.full_name || 'Billing desk'}
            </p>
            <p className="text-[11px] text-slate-500 truncate capitalize">
              {role ? role.replace(/_/g, ' ') : 'Finance session'}
            </p>
          </div>
        </div>

        {user && (
          <button
            type="button"
            onClick={() => {
              if (onClose) onClose();
              signOut();
            }}
            className="w-full flex items-center gap-2.5 min-h-[38px] px-2.5 py-1.5 rounded-lg text-[13.5px] font-medium text-slate-600 hover:bg-[#eff2f5] hover:text-red-700 transition-colors"
          >
            <LogOut className="w-[17px] h-[17px]" strokeWidth={1.75} aria-hidden="true" />
            <span>Sign out</span>
          </button>
        )}
      </div>
    </>
  );
}

export default function Sidebar({ isOpen = false, onClose }) {
  const shouldReduceMotion = useReducedMotion();
  const closeBtnRef = useRef(null);
  const previousFocusRef = useRef(null);
  const backdropVariants = getOverlayBackdropVariants(shouldReduceMotion);
  const drawerVariants = getDrawerVariants(shouldReduceMotion);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current = document.activeElement;
    const focusTimer = setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 20);

    const onKeyDown = (e) => {
      if (e.key === 'Escape' && onCloseRef.current) onCloseRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
      if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
        previousFocusRef.current.focus();
      }
    };
  }, [isOpen]);

  return (
    <>
      {/* Desktop Static Sidebar */}
      <aside className="hidden lg:flex w-[248px] bg-[#fbfcfd] border-r border-[var(--border)] flex-col flex-shrink-0 no-print sticky top-0 h-screen">
        <SidebarContent onClose={onClose} showCloseButton={false} />
      </aside>

      {/* Mobile / Tablet Drawer Sidebar */}
      <AnimatePresence>
        {isOpen && (
          <div
            className="fixed inset-0 z-50 lg:hidden flex no-print"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
          >
            <motion.div
              className="fixed inset-0 bg-slate-950/40"
              variants={backdropVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              onClick={onClose}
              aria-hidden="true"
            />
            <motion.aside
              className="relative w-72 max-w-[85vw] bg-[#fbfcfd] h-full border-r border-[var(--border)] flex flex-col shadow-xl z-10"
              variants={drawerVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
            >
              <SidebarContent
                onClose={onClose}
                showCloseButton={true}
                closeBtnRef={closeBtnRef}
              />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
