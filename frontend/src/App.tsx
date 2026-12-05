import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from '@/context/ThemeContext';
import { ToastProvider } from '@/context/ToastContext';
import { RoleProvider } from '@/context/RoleContext';
import { AppShell, RoleAccessGuard } from '@/components/layout/AppShell';
import { TableSkeleton } from '@/components/ui/DataState';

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

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <ToastProvider>
          <RoleProvider>
            <BrowserRouter>
              <AppShell>
                <Suspense fallback={<TableSkeleton rows={6} cols={5} />}>
                  <Routes>
                    <Route
                      path="/"
                      element={
                        <RoleAccessGuard module="overview">
                          <OverviewPage />
                        </RoleAccessGuard>
                      }
                    />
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
                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Routes>
                </Suspense>
              </AppShell>
            </BrowserRouter>
          </RoleProvider>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
