import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarPlus,
  Copy,
  Eye,
  MagnifyingGlass,
  PencilSimple,
  Trash,
  UserPlus,
  Users,
} from '@phosphor-icons/react';
import { patientService } from '@/services/hims';
import { searchPatients } from '@/lib/patientSearch';
import { useRole } from '@/context/RoleContext';
import { useToast } from '@/context/ToastContext';
import { Patient } from '@/types/hims';
import {
  calculateAge,
  formatDate,
  fullPatientName,
  isPhoneLikeQuery,
  isUhidQuery,
} from '@/lib/format';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/DataState';
import { Pagination } from '@/components/ui/Pagination';
import { ModuleHeader } from '@/components/layout/ModuleHeader';
import { SpotlightCard } from '@/components/ui/SpotlightCard';
import { PatientFormDrawer } from './PatientFormDrawer';

export function PatientsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { permissions } = useRole();
  const { pushToast } = useToast();

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingPatient, setEditingPatient] = useState<Patient | null>(null);
  const [deletingPatient, setDeletingPatient] = useState<Patient | null>(null);

  useEffect(() => {
    if (searchParams.get('action') === 'new' && permissions.canRegisterPatient) {
      setEditingPatient(null);
      setDrawerOpen(true);
      searchParams.delete('action');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams, permissions.canRegisterPatient]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 280);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const isUhidMode = isUhidQuery(debouncedSearch);
  const isPhoneMode = !isUhidMode && isPhoneLikeQuery(debouncedSearch);

  const patientsQuery = useQuery({
    queryKey: ['patients', { debouncedSearch, page, isUhidMode, isPhoneMode }],
    queryFn: () => searchPatients({ query: debouncedSearch, page, limit: 20 }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => patientService.softDelete(id),
    onSuccess: (_res, id) => {
      queryClient.invalidateQueries({ queryKey: ['patients'] });
      queryClient.invalidateQueries({ queryKey: ['patient', id] });
      queryClient.invalidateQueries({ queryKey: ['overview-patients'] });
      pushToast({
        type: 'info',
        title: 'Patient record deactivated',
        description: 'Soft-deleted (is_active set to false). Historical clinical records remain intact.',
      });
      setDeletingPatient(null);
    },
    onError: (err) => {
      pushToast({
        type: 'error',
        title: 'Could not deactivate patient',
        description: err instanceof Error ? err.message : 'Request failed',
      });
    },
  });

  const handleCopyUhid = async (uhid: string) => {
    try {
      await navigator.clipboard.writeText(uhid);
      pushToast({ type: 'info', title: `Copied ${uhid}` });
    } catch {
      // ignore clipboard errors
    }
  };

  const patients = patientsQuery.data?.patients || [];
  const pagination = patientsQuery.data?.pagination;

  return (
    <div className="space-y-5">
      {/* Header & Primary Action */}
      <ModuleHeader
        badge="UHID Registry"
        title="Patient Directory"
        description="Register patients, verify UHIDs, and access longitudinal OPD, EMR, diagnostic, and billing records."
        icon={Users}
        stats={
          pagination
            ? [{ label: 'Active Records', value: pagination.total, tone: 'accent' }]
            : undefined
        }
        actions={
          permissions.canRegisterPatient && (
            <Button
              onClick={() => {
                setEditingPatient(null);
                setDrawerOpen(true);
              }}
            >
              <UserPlus className="h-4 w-4" weight="bold" />
              Register Patient
            </Button>
          )
        }
      />

      {/* Search Bar */}
      <SpotlightCard surface="glass" className="p-3.5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full max-w-md">
            <MagnifyingGlass
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--accent)]"
              weight="bold"
            />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by name, UHID (HIMS-2026-00001), or phone..."
              className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-all focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-soft)] focus:outline-none"
            />
          </div>
          <div className="text-xs text-[var(--text-muted)]">
            {isUhidMode && 'Exact UHID lookup active'}
            {isPhoneMode && 'Phone search active'}
            {!isUhidMode && !isPhoneMode && pagination && (
              <span className="font-mono tabular-nums">{pagination.total} registered patients</span>
            )}
          </div>
        </div>
      </SpotlightCard>

      {/* Content */}
      {patientsQuery.isLoading ? (
        <TableSkeleton rows={6} cols={6} />
      ) : patientsQuery.isError ? (
        <ErrorBanner
          title="Unable to load patient directory"
          error={patientsQuery.error}
          onRetry={() => patientsQuery.refetch()}
        />
      ) : patients.length === 0 ? (
        <EmptyState
          icon={Users}
          title={debouncedSearch ? 'No matching patients found' : 'No registered patients yet'}
          description={
            debouncedSearch
              ? `No active patient matched "${debouncedSearch}". Try full UHID (e.g. HIMS-2026-00001) or register a new patient.`
              : 'Start by registering a patient to generate a unique hospital ID (UHID).'
          }
          action={
            permissions.canRegisterPatient && (
              <Button
                size="sm"
                onClick={() => {
                  setEditingPatient(null);
                  setDrawerOpen(true);
                }}
              >
                <UserPlus className="h-3.5 w-3.5" weight="bold" />
                Register Patient
              </Button>
            )
          }
        />
      ) : (
        <SpotlightCard className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/75 text-xs font-medium text-[var(--text-secondary)]">
                  <th className="px-4 py-2.5">UHID</th>
                  <th className="px-4 py-2.5">Patient</th>
                  <th className="px-4 py-2.5">Age / Gender</th>
                  <th className="px-4 py-2.5">Blood</th>
                  <th className="px-4 py-2.5">Phone</th>
                  <th className="px-4 py-2.5">Registered</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {patients.map((p) => (
                  <tr
                    key={p.id}
                    className="transition-colors hover:bg-[var(--bg-hover)]"
                  >
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <Badge tone="teal" mono>
                          {p.uhid}
                        </Badge>
                        <button
                          type="button"
                          onClick={() => handleCopyUhid(p.uhid)}
                          className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
                          title="Copy UHID"
                          aria-label={`Copy ${p.uhid}`}
                        >
                          <Copy className="h-3.5 w-3.5" weight="regular" />
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        to={`/patients/${p.id}`}
                        className="font-medium text-[var(--text-primary)] hover:text-[var(--accent)]"
                      >
                        {fullPatientName(p)}
                      </Link>
                      {p.email && (
                        <p className="text-xs text-[var(--text-muted)]">{p.email}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-xs text-[var(--text-secondary)] tabular-nums">
                      {calculateAge(p.date_of_birth)}
                      {p.gender ? ` · ${p.gender.charAt(0).toUpperCase() + p.gender.slice(1)}` : ''}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {p.blood_group ? (
                        <Badge tone="neutral" mono>
                          {p.blood_group}
                        </Badge>
                      ) : (
                        <span className="text-xs text-[var(--text-muted)]">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                      {p.phone}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-xs text-[var(--text-secondary)] tabular-nums">
                      {formatDate(p.created_at)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => navigate(`/patients/${p.id}`)}
                          title="Open Patient 360°"
                        >
                          <Eye className="h-3.5 w-3.5" weight="bold" />
                          View
                        </Button>
                        {permissions.canBookAppointment && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => navigate(`/opd?bookPatientId=${p.id}`)}
                            title="Book OPD Appointment"
                          >
                            <CalendarPlus className="h-3.5 w-3.5" weight="regular" />
                          </Button>
                        )}
                        {permissions.canEditPatient && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setEditingPatient(p);
                              setDrawerOpen(true);
                            }}
                            title="Edit Patient"
                          >
                            <PencilSimple className="h-3.5 w-3.5" weight="regular" />
                          </Button>
                        )}
                        {permissions.canDeletePatient && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setDeletingPatient(p)}
                            title="Deactivate Patient"
                            className="text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:text-rose-400 dark:hover:bg-rose-950/40"
                          >
                            <Trash className="h-3.5 w-3.5" weight="regular" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination pagination={pagination} onPageChange={setPage} />
        </SpotlightCard>
      )}

      <PatientFormDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        patient={editingPatient}
      />

      <ConfirmDialog
        open={Boolean(deletingPatient)}
        onClose={() => setDeletingPatient(null)}
        onConfirm={() => deletingPatient && deleteMutation.mutate(deletingPatient.id)}
        loading={deleteMutation.isPending}
        danger
        title="Deactivate patient record?"
        description={
          deletingPatient
            ? `${fullPatientName(deletingPatient)} (${deletingPatient.uhid}) will be marked inactive (soft-deleted) and hidden from active patient lists.`
            : ''
        }
        confirmLabel="Deactivate"
      />
    </div>
  );
}
