import React, { useState, useEffect, useCallback } from 'react';
import { Routes, Route, Outlet, useLocation, useNavigate, Link, Navigate } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { FileQuestion, LayoutDashboard, ShieldAlert, LogOut, ArrowUpRight, Home } from 'lucide-react';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import CentralAuthRequired from './components/CentralAuthRequired';
import { FrontPage } from './components/auth/FrontPage';
import { StaffLoginPage } from './components/auth/StaffLoginPage';
import { ProtectedRoute } from './components/common/ProtectedRoute';
import { PatientPortal } from './components/patient/PatientPortal';
import { DoctorPortal } from './components/doctor/DoctorPortal';
import { ReceptionistPortal } from './components/receptionist/ReceptionistPortal';
import { AdminPortal } from './components/admin/AdminPortal';
import Dashboard from './pages/Dashboard';
import BillList from './pages/BillList';
import CreateBill from './pages/CreateBill';
import BillDetails from './pages/BillDetails';
import ReceiptView from './pages/ReceiptView';
import MobilePaymentPortal from './pages/MobilePaymentPortal';
import { ToastProvider } from './components/common/Toast';
import { AuthProvider, useAuth } from './context/AuthContext';
import { canAccessRoute, getPortalTokenFromSearch } from './utils/authSession';
import { ROLES } from './types';

function NotFoundPage() {
  const { defaultRoute } = useAuth();
  return (
    <div className="max-w-md mx-auto my-12 bg-white border border-slate-200 rounded-xl p-7 text-center shadow-sm space-y-4">
      <div className="w-11 h-11 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center mx-auto">
        <FileQuestion className="w-5 h-5" aria-hidden="true" />
      </div>
      <div className="space-y-1">
        <h1 className="text-lg font-semibold text-slate-900">Page not found</h1>
        <p className="text-sm text-slate-600">
          The billing page or invoice URL you opened does not exist.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
        <Link
          to="/billing"
          className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-lg text-xs font-semibold transition-colors"
        >
          <LayoutDashboard className="w-4 h-4" aria-hidden="true" />
          Billing overview
        </Link>
        <Link
          to={defaultRoute || '/'}
          className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 rounded-lg text-xs font-medium transition-colors"
        >
          <Home className="w-4 h-4" aria-hidden="true" />
          Hospital home
        </Link>
      </div>
    </div>
  );
}

function AccessRestrictedPage() {
  const { role, defaultRoute, signOut } = useAuth();
  return (
    <div className="max-w-md mx-auto my-12 bg-white border border-slate-200 rounded-xl p-7 text-center shadow-sm space-y-4">
      <div className="w-11 h-11 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto">
        <ShieldAlert className="w-5 h-5" aria-hidden="true" />
      </div>
      <div className="space-y-1">
        <h1 className="text-lg font-semibold text-slate-900">Access restricted</h1>
        <p className="text-sm text-slate-600">
          Your signed-in role (<span className="font-mono font-medium">{role || 'unknown'}</span>)
          does not have permission for this billing action.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
        <Link
          to={defaultRoute || '/'}
          className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-lg text-xs font-semibold transition-colors"
        >
          <span>Return to my portal</span>
          <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
        </Link>
        <button
          type="button"
          onClick={signOut}
          className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 rounded-lg text-xs font-medium transition-colors"
        >
          <LogOut className="w-4 h-4" aria-hidden="true" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );
}

function RoleRoute({ children }) {
  const { role } = useAuth();
  const location = useLocation();
  if (!canAccessRoute(role, location.pathname)) {
    return <AccessRestrictedPage />;
  }
  return children;
}

function BillingShell({ children = null }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated, initializing, centralLoginUrl } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleNavigate = useCallback(
    (to) => {
      navigate(to);
    },
    [navigate]
  );

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  if (initializing) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Verifying HIMS session"
        className="min-h-screen bg-[var(--surface-canvas)] flex items-center justify-center p-4"
      >
        <div className="flex flex-col items-center gap-3">
          <div className="w-7 h-7 border-2 border-teal-700 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-medium text-slate-600">Verifying session…</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    if (centralLoginUrl) {
      return <CentralAuthRequired />;
    }
    return (
      <ProtectedRoute
        allowedRoles={[ROLES.ADMIN, ROLES.BILLING, ROLES.DOCTOR, ROLES.RECEPTIONIST]}
        navigate={handleNavigate}
      />
    );
  }

  return (
    <div className="flex min-h-screen bg-[var(--surface-canvas)] text-slate-900 font-sans">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:px-4 focus:py-2 focus:bg-teal-700 focus:text-white focus:rounded-xl focus:text-xs focus:font-bold focus:shadow-lg"
      >
        Skip to main content
      </a>

      <Sidebar isOpen={mobileMenuOpen} onClose={() => setMobileMenuOpen(false)} />

      <div className="flex-1 flex flex-col min-w-0">
        <Header onMenuClick={() => setMobileMenuOpen(true)} isMenuOpen={mobileMenuOpen} />
        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto focus:outline-none print:p-0 print:overflow-visible"
        >
          {children || <Outlet />}
        </main>
      </div>
    </div>
  );
}

function ReceiptRoute() {
  const location = useLocation();
  const portalToken = getPortalTokenFromSearch(location.search);
  if (portalToken) {
    return <ReceiptView standalone={true} />;
  }
  return (
    <BillingShell>
      <RoleRoute>
        <ReceiptView />
      </RoleRoute>
    </BillingShell>
  );
}

function AppRoutes() {
  const routerNavigate = useNavigate();

  const navigate = useCallback(
    (nextPath) => {
      routerNavigate(nextPath);
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [routerNavigate]
  );

  return (
    <Routes>
      <Route path="/" element={<FrontPage navigate={navigate} />} />
      <Route path="/home" element={<FrontPage navigate={navigate} />} />
      <Route path="/staff-login" element={<StaffLoginPage navigate={navigate} />} />
      <Route path="/login" element={<StaffLoginPage navigate={navigate} />} />

      <Route
        path="/patient/*"
        element={
          <ProtectedRoute allowedRoles={[ROLES.PATIENT]} navigate={navigate}>
            <PatientPortal navigate={navigate} />
          </ProtectedRoute>
        }
      />
      <Route
        path="/doctor/*"
        element={
          <ProtectedRoute allowedRoles={[ROLES.DOCTOR]} navigate={navigate}>
            <DoctorPortal navigate={navigate} />
          </ProtectedRoute>
        }
      />
      <Route
        path="/receptionist/*"
        element={
          <ProtectedRoute allowedRoles={[ROLES.RECEPTIONIST]} navigate={navigate}>
            <ReceptionistPortal navigate={navigate} />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/*"
        element={
          <ProtectedRoute allowedRoles={[ROLES.ADMIN]} navigate={navigate}>
            <AdminPortal navigate={navigate} />
          </ProtectedRoute>
        }
      />

      <Route path="/pay/:id" element={<MobilePaymentPortal />} />
      <Route path="/portal/pay/:id" element={<MobilePaymentPortal />} />
      <Route path="/bills/:id/receipt" element={<ReceiptRoute />} />
      <Route path="/billing/bills/:id/receipt" element={<ReceiptRoute />} />

      <Route element={<BillingShell />}>
        <Route path="/billing" element={<RoleRoute><Dashboard /></RoleRoute>} />
        <Route path="/billing/bills" element={<RoleRoute><BillList /></RoleRoute>} />
        <Route path="/billing/bills/new" element={<RoleRoute><CreateBill /></RoleRoute>} />
        <Route path="/billing/bills/:id" element={<RoleRoute><BillDetails /></RoleRoute>} />
        <Route path="/billing/*" element={<NotFoundPage />} />
        <Route path="/bills" element={<RoleRoute><BillList /></RoleRoute>} />
        <Route path="/bills/new" element={<RoleRoute><CreateBill /></RoleRoute>} />
        <Route path="/bills/:id" element={<RoleRoute><BillDetails /></RoleRoute>} />
        <Route path="/bills/*" element={<NotFoundPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </ToastProvider>
    </MotionConfig>
  );
}
