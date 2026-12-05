import React, { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from '@/context/ThemeContext';
import { ToastProvider } from '@/context/ToastContext';
import { RoleProvider, useRole } from '@/context/RoleContext';
import { AppShell, RoleAccessGuard } from '@/components/layout/AppShell';
import { TableSkeleton } from '@/components/ui/DataState';

const LoginPage = lazy(() => import('@/modules/auth/LoginPage'));
const OverviewPage = lazy(() =>
  import('@/modules/overview/OverviewPage').then((m) => ({ default: m.OverviewPage }))
);
const PatientsPage = lazy(() =>
  import('@/modules/patients/PatientsPage').then((m) => ({ default: m.PatientsPage }))
);
const PatientDetailPage = lazy(() =>
  import('@/modules/patients/PatientDetailPage').then((m) => ({ default: m.PatientDetailPage }))
);
const OpdPage = lazy(() =>
  import('@/modules/opd/OpdPage').then((m) => ({ default: m.OpdPage }))
);
const ClinicalPage = lazy(() =>
  import('@/modules/clinical/ClinicalPage').then((m) => ({ default: m.ClinicalPage }))
);
const LimsPage = lazy(() =>
  import('@/modules/lims/LimsPage').then((m) => ({ default: m.LimsPage }))
);
const PharmacyPage = lazy(() =>
  import('@/modules/pharmacy/PharmacyPage').then((m) => ({ default: m.PharmacyPage }))
);
const FinancePage = lazy(() =>
  import('@/modules/finance/FinancePage').then((m) => ({ default: m.FinancePage }))
);
const AdminStaffPage = lazy(() =>
  import('@/modules/admin/AdminStaffPage').then((m) => ({ default: m.AdminStaffPage }))
);
const PatientPortalPage = lazy(() =>
  import('@/modules/portal/PatientPortalPage').then((m) => ({ default: m.PatientPortalPage }))
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function RequireSession({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useRole();
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

function DefaultWorkspaceRedirect() {
  const { entityRole } = useRole();
  if (entityRole === 'patient') {
    return <Navigate to="/my-portal" replace />;
  }
  return (
    <RoleAccessGuard module="overview">
      <OverviewPage />
    </RoleAccessGuard>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <ToastProvider>
          <RoleProvider>
            <BrowserRouter>
              <Suspense
                fallback={
                  <div className="p-6">
                    <TableSkeleton rows={6} cols={5} />
                  </div>
                }
              >
                <Routes>
                  {/* Multi-Entity Login Portals (outside workspace chrome) */}
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/login/:entity" element={<LoginPage />} />

                  {/* Authenticated Multi-Entity Workspace Routes */}
                  <Route
                    path="/*"
                    element={
                      <RequireSession>
                        <AppShell>
                          <Routes>
                            <Route path="/" element={<DefaultWorkspaceRedirect />} />
                            <Route path="/my-portal" element={<PatientPortalPage />} />
                            <Route
                              path="/patients"
                              element={
                                <RoleAccessGuard module="patients">
                                  <PatientsPage />
                                </RoleAccessGuard>
                              }
                            />
                            <Route
                              path="/patients/:id"
                              element={
                                <RoleAccessGuard module="patients">
                                  <PatientDetailPage />
                                </RoleAccessGuard>
                              }
                            />
                            <Route
                              path="/opd"
                              element={
                                <RoleAccessGuard module="opd">
                                  <OpdPage />
                                </RoleAccessGuard>
                              }
                            />
                            <Route
                              path="/clinical"
                              element={
                                <RoleAccessGuard module="clinical">
                                  <ClinicalPage />
                                </RoleAccessGuard>
                              }
                            />
                            <Route
                              path="/lims"
                              element={
                                <RoleAccessGuard module="lims">
                                  <LimsPage />
                                </RoleAccessGuard>
                              }
                            />
                            <Route
                              path="/pharmacy"
                              element={
                                <RoleAccessGuard module="pharmacy">
                                  <PharmacyPage />
                                </RoleAccessGuard>
                              }
                            />
                            <Route
                              path="/finance"
                              element={
                                <RoleAccessGuard module="finance">
                                  <FinancePage />
                                </RoleAccessGuard>
                              }
                            />
                            <Route
                              path="/admin/staff"
                              element={
                                <RoleAccessGuard module="admin_staff">
                                  <AdminStaffPage />
                                </RoleAccessGuard>
                              }
                            />
                            <Route path="*" element={<Navigate to="/" replace />} />
                          </Routes>
                        </AppShell>
                      </RequireSession>
                    }
                  />
                </Routes>
              </Suspense>
            </BrowserRouter>
          </RoleProvider>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
