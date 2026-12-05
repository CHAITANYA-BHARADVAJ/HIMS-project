import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Stethoscope } from '@phosphor-icons/react';
import { clinicalService, opdService } from '@/services/hims';
import { useRole } from '@/context/RoleContext';
import { ConsultationStatus, Patient } from '@/types/hims';
import { formatDate, formatDateTime, fullPatientName } from '@/lib/format';
import { Badge, formatStatusLabel, statusTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/DataState';
import { Field, Select } from '@/components/ui/FormControls';
import { Pagination } from '@/components/ui/Pagination';
import { PatientSelect } from '@/components/ui/PatientSelect';
import { ModuleHeader } from '@/components/layout/ModuleHeader';
import { SpotlightCard } from '@/components/ui/SpotlightCard';
import { ConsultationDrawer } from './ConsultationDrawer';

export function ClinicalPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { role, activeDoctorId, permissions } = useRole();

  const [filterPatientId, setFilterPatientId] = useState('');
  const [filterPatient, setFilterPatient] = useState<Patient | null>(null);
  const [filterDoctorId, setFilterDoctorId] = useState('');
  const [filterStatus, setFilterStatus] = useState<ConsultationStatus | ''>('');
  const [page, setPage] = useState(1);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeAppointmentId, setActiveAppointmentId] = useState<string | undefined>();
  const [activeConsultationId, setActiveConsultationId] = useState<string | undefined>();

  useEffect(() => {
    const aptId = searchParams.get('appointmentId');
    const cId = searchParams.get('consultationId');
    if (aptId) {
      setActiveAppointmentId(aptId);
      setActiveConsultationId(undefined);
      setDrawerOpen(true);
      searchParams.delete('appointmentId');
      setSearchParams(searchParams, { replace: true });
    } else if (cId) {
      setActiveConsultationId(cId);
      setActiveAppointmentId(undefined);
      setDrawerOpen(true);
      searchParams.delete('consultationId');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const doctorsQuery = useQuery({
    queryKey: ['opd-doctors', 'all'],
    queryFn: async () => (await opdService.listDoctors()).data || [],
  });

  // Active appointments ready for consultation
  const readyAppointmentsQuery = useQuery({
    queryKey: ['clinical-ready-appointments', role === 'doctor' ? activeDoctorId : 'all'],
    queryFn: async () => {
      const [inProg, checkedIn] = await Promise.all([
        opdService.listAppointments({ status: 'in_progress', limit: 10 }),
        opdService.listAppointments({ status: 'checked_in', limit: 10 }),
      ]);
      return [...(inProg.data || []), ...(checkedIn.data || [])];
    },
  });

  const consultationsQuery = useQuery({
    queryKey: [
      'clinical-consultations',
      { filterPatientId, filterDoctorId, filterStatus, page },
    ],
    queryFn: () =>
      clinicalService.list({
        patientId: filterPatientId || undefined,
        doctorId: filterDoctorId || undefined,
        status: filterStatus || undefined,
        page,
        limit: 20,
      }),
  });

  const doctors = doctorsQuery.data || [];
  const readyAppointments = Array.from(
    new Map((readyAppointmentsQuery.data || []).map((a) => [a.id, a])).values()
  );
  const consultations = consultationsQuery.data?.data || [];

  return (
    <div className="space-y-5">
      <ModuleHeader
        badge="EMR & Consultations"
        title="Clinical Workbench"
        description="Review checked-in patients, chart SOAP notes, tag ICD-10 codes, write prescriptions, and order diagnostics."
        icon={Stethoscope}
        stats={[
          { label: 'Ready Queue', value: readyAppointments.length, tone: 'accent' },
          { label: 'Consultations', value: consultations.length },
        ]}
        actions={
          role === 'doctor' && (
            <Button
              variant={filterDoctorId === activeDoctorId ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => {
                setFilterDoctorId((prev) => (prev === activeDoctorId ? '' : activeDoctorId));
                setPage(1);
              }}
            >
              {filterDoctorId === activeDoctorId ? 'Showing My Consultations' : 'Filter: My Consultations'}
            </Button>
          )
        }
      />

      {/* Active OPD Patients Waiting / In Progress */}
      {readyAppointments.length > 0 && (
        <SpotlightCard surface="glass" className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[var(--text-secondary)]">
              Active OPD Visits Ready for Consultation ({readyAppointments.length})
            </h3>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {readyAppointments.slice(0, 6).map((apt) => (
              <button
                key={apt.id}
                type="button"
                onClick={() => {
                  setActiveAppointmentId(apt.id);
                  setActiveConsultationId(undefined);
                  setDrawerOpen(true);
                }}
                className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-left transition-all hover:border-[var(--accent)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-xs font-bold text-[var(--accent-soft-text)]">
                      #{apt.token_number ?? '—'}
                    </span>
                    <span className="truncate text-sm font-medium text-[var(--text-primary)]">
                      {fullPatientName(apt.patient)}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                    {apt.department?.code || 'OPD'} · {apt.doctor?.full_name || 'Any Doctor'}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Badge tone={statusTone(apt.status)}>{formatStatusLabel(apt.status)}</Badge>
                  <ArrowRight className="h-3.5 w-3.5 text-[var(--text-muted)]" weight="bold" />
                </div>
              </button>
            ))}
          </div>
        </SpotlightCard>
      )}

      {/* Filters */}
      <SpotlightCard surface="glass" className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-3">
        <Field label="Filter by Patient">
          <PatientSelect
            value={filterPatientId}
            selectedPatient={filterPatient}
            onChange={(id, p) => {
              setFilterPatientId(id);
              setFilterPatient(p);
              setPage(1);
            }}
          />
        </Field>
        <Field label="Consulting Doctor">
          <Select
            value={filterDoctorId}
            onChange={(e) => {
              setFilterDoctorId(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Doctors</option>
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.full_name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Status">
          <Select
            value={filterStatus}
            onChange={(e) => {
              setFilterStatus(e.target.value as ConsultationStatus | '');
              setPage(1);
            }}
          >
            <option value="">All Statuses</option>
            <option value="open">Open</option>
            <option value="completed">Completed</option>
            <option value="referred">Referred</option>
          </Select>
        </Field>
      </SpotlightCard>

      {/* Consultations List */}
      {consultationsQuery.isLoading ? (
        <TableSkeleton rows={5} cols={6} />
      ) : consultationsQuery.isError ? (
        <ErrorBanner
          error={consultationsQuery.error}
          onRetry={() => consultationsQuery.refetch()}
        />
      ) : consultations.length === 0 ? (
        <EmptyState
          icon={Stethoscope}
          title="No consultations match filters"
          description="Select an active checked-in or in-progress OPD visit above to begin documenting a consultation."
        />
      ) : (
        <SpotlightCard className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/75 text-xs font-medium text-[var(--text-secondary)]">
                  <th className="px-4 py-2.5">Patient</th>
                  <th className="px-4 py-2.5">Diagnosis / Chief Complaint</th>
                  <th className="px-4 py-2.5">ICD-10</th>
                  <th className="px-4 py-2.5">Rx / Referrals</th>
                  <th className="px-4 py-2.5">Doctor & Date</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {consultations.map((c) => {
                  const rxCount = (c.prescriptions || []).length;
                  const refCount = (c.referrals || []).length;
                  return (
                    <tr key={c.id} className="hover:bg-[var(--bg-hover)]">
                      <td className="px-4 py-3">
                        <div className="font-medium text-[var(--text-primary)]">
                          {fullPatientName(c.patient)}
                        </div>
                        <div className="font-mono text-xs text-[var(--text-muted)]">
                          {c.patient?.uhid}
                        </div>
                      </td>
                      <td className="max-w-xs px-4 py-3">
                        <p className="truncate font-medium text-[var(--text-primary)]">
                          {c.diagnosis || 'Pending diagnosis'}
                        </p>
                        {c.chief_complaint && (
                          <p className="truncate text-xs text-[var(--text-secondary)]">
                            {c.chief_complaint}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {(c.icd10_codes || []).length === 0 ? (
                            <span className="text-xs text-[var(--text-muted)]">—</span>
                          ) : (
                            c.icd10_codes!.map((code) => (
                              <Badge key={code} tone="purple" mono>
                                {code}
                              </Badge>
                            ))
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-xs text-[var(--text-secondary)] tabular-nums">
                        {rxCount} Rx · {refCount} Ref
                        {c.follow_up_date && (
                          <span className="block text-[11px] text-[var(--text-muted)]">
                            F/U {formatDate(c.follow_up_date)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div className="font-medium text-[var(--text-primary)]">
                          {c.doctor?.full_name || '—'}
                        </div>
                        <div className="text-[var(--text-muted)] tabular-nums">
                          {formatDateTime(c.created_at)}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={statusTone(c.status)}>{formatStatusLabel(c.status)}</Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setActiveConsultationId(c.id);
                            setActiveAppointmentId(undefined);
                            setDrawerOpen(true);
                          }}
                        >
                          {permissions.canWriteConsultation ? 'Open / Edit' : 'View'}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination
            pagination={consultationsQuery.data?.pagination}
            onPageChange={setPage}
          />
        </SpotlightCard>
      )}

      <ConsultationDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        appointmentId={activeAppointmentId}
        consultationId={activeConsultationId}
      />
    </div>
  );
}
