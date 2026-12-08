import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowsOut,
  ArrowClockwise,
  BuildingOffice,
  CalendarCheck,
  CalendarPlus,
  CheckCircle,
  ClockCounterClockwise,
  Play,
  Plus,
  Stethoscope,
  Trash,
  UserCheck,
  UserPlus,
  XCircle,
} from '@phosphor-icons/react';
import { opdService } from '@/services/hims';
import { useRole } from '@/context/RoleContext';
import { useToast } from '@/context/ToastContext';
import { ApiResponse, Appointment, AppointmentStatus, Doctor, QueueItem } from '@/types/hims';
import {
  formatDate,
  formatDateTime,
  formatTimeOnly,
  fullPatientName,
  generateUuid,
  isUuid,
  toLocalDateTimeInputValue,
  todayUTCYYYYMMDD,
} from '@/lib/format';
import { Badge, formatStatusLabel, statusTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Drawer } from '@/components/ui/Drawer';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/DataState';
import { Field, Input, Select } from '@/components/ui/FormControls';
import { Pagination } from '@/components/ui/Pagination';
import { ModuleHeader } from '@/components/layout/ModuleHeader';
import { BookAppointmentDrawer } from './BookAppointmentDrawer';

type OpdTab = 'queue' | 'appointments' | 'doctors' | 'departments';

const APPOINTMENT_STATUSES: AppointmentStatus[] = [
  'scheduled',
  'checked_in',
  'in_progress',
  'completed',
  'cancelled',
  'no_show',
];

export function OpdPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { permissions } = useRole();
  const { pushToast } = useToast();

  const [tab, setTab] = useState<OpdTab>('queue');
  const [bookOpen, setBookOpen] = useState(false);
  const [initialPatientId, setInitialPatientId] = useState('');

  // Queue state
  const [queueDeptId, setQueueDeptId] = useState('');
  const [queueDate, setQueueDate] = useState(() => todayUTCYYYYMMDD());
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [waitingRoomMode, setWaitingRoomMode] = useState(false);

  // Appointments filters
  const [aptDept, setAptDept] = useState('');
  const [aptDoctor, setAptDoctor] = useState('');
  const [aptStatus, setAptStatus] = useState<AppointmentStatus | ''>('');
  const [aptDate, setAptDate] = useState('');
  const [aptPage, setAptPage] = useState(1);

  // Doctor & Department forms
  const [docDrawerOpen, setDocDrawerOpen] = useState(false);
  const [docForm, setDocForm] = useState({
    user_id: generateUuid(),
    full_name: '',
    specialization: '',
    department_id: '',
    is_available: true,
  });
  const [deptDrawerOpen, setDeptDrawerOpen] = useState(false);
  const [deptForm, setDeptForm] = useState({ name: '', code: '' });
  const [includeInactiveDoctors, setIncludeInactiveDoctors] = useState(false);
  const [deletingDoctor, setDeletingDoctor] = useState<Doctor | null>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<Appointment | null>(null);
  const [rescheduleAt, setRescheduleAt] = useState('');
  const [rescheduleDoctorId, setRescheduleDoctorId] = useState('');

  useEffect(() => {
    const bookPid = searchParams.get('bookPatientId');
    if (bookPid && permissions.canBookAppointment) {
      setInitialPatientId(bookPid);
      setBookOpen(true);
      searchParams.delete('bookPatientId');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams, permissions.canBookAppointment]);

  const deptsQuery = useQuery({
    queryKey: ['opd-departments'],
    queryFn: async () => (await opdService.listDepartments()).data || [],
  });

  const showInactiveDoctors = includeInactiveDoctors && permissions.canManageOpdSetup;
  const doctorsQuery = useQuery({
    queryKey: ['opd-doctors', { includeInactive: showInactiveDoctors }],
    queryFn: async () =>
      (
        await opdService.listDoctors({
          includeInactive: showInactiveDoctors ? true : undefined,
        })
      ).data || [],
  });

  const departments = deptsQuery.data || [];
  const doctors = doctorsQuery.data || [];

  useEffect(() => {
    if (!queueDeptId && departments.length > 0) {
      setQueueDeptId(departments[0].id);
    }
    if (!docForm.department_id && departments.length > 0) {
      setDocForm((prev) => ({ ...prev, department_id: departments[0].id }));
    }
  }, [departments, queueDeptId, docForm.department_id]);

  const queueQuery = useQuery({
    queryKey: ['opd-queue', queueDeptId, queueDate],
    queryFn: async () => (await opdService.getDepartmentQueue(queueDeptId, queueDate)).data || [],
    enabled: Boolean(queueDeptId && queueDate) && tab === 'queue',
    refetchInterval: autoRefresh && tab === 'queue' ? 15_000 : false,
  });

  const appointmentsQuery = useQuery({
    queryKey: ['opd-appointments', { aptDept, aptDoctor, aptStatus, aptDate, aptPage }],
    queryFn: () =>
      opdService.listAppointments({
        departmentId: aptDept || undefined,
        doctorId: aptDoctor || undefined,
        status: aptStatus || undefined,
        date: aptDate || undefined,
        page: aptPage,
        limit: 20,
      }),
    enabled: tab === 'appointments',
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: AppointmentStatus }) =>
      opdService.updateAppointmentStatus(id, status),
    onMutate: async ({ id, status }) => {
      await queryClient.cancelQueries({ queryKey: ['opd-queue'] });
      await queryClient.cancelQueries({ queryKey: ['opd-appointments'] });

      const prevQueue = queryClient.getQueriesData<QueueItem[]>({ queryKey: ['opd-queue'] });
      const prevApts = queryClient.getQueriesData<ApiResponse<Appointment[]>>({
        queryKey: ['opd-appointments'],
      });

      queryClient.setQueriesData<QueueItem[]>({ queryKey: ['opd-queue'] }, (old) =>
        old ? old.map((item) => (item.id === id ? { ...item, status } : item)) : old
      );

      queryClient.setQueriesData<ApiResponse<Appointment[]>>(
        { queryKey: ['opd-appointments'] },
        (old) =>
          old
            ? {
                ...old,
                data: old.data.map((apt) => (apt.id === id ? { ...apt, status } : apt)),
              }
            : old
      );

      return { prevQueue, prevApts };
    },
    onSuccess: (_res, vars) => {
      pushToast({
        type: 'success',
        title: `Status updated to ${formatStatusLabel(vars.status)}`,
      });
    },
    onError: (err, _vars, ctx) => {
      ctx?.prevQueue?.forEach(([key, data]) => queryClient.setQueryData(key, data));
      ctx?.prevApts?.forEach(([key, data]) => queryClient.setQueryData(key, data));
      pushToast({
        type: 'error',
        title: 'Status update failed — reverted',
        description: err instanceof Error ? err.message : 'Unable to update status',
      });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['opd-queue'] });
      queryClient.invalidateQueries({ queryKey: ['opd-appointments'] });
      queryClient.invalidateQueries({ queryKey: ['overview-appointments'] });
      queryClient.invalidateQueries({ queryKey: ['clinical-ready-appointments'] });
    },
  });

  const toggleDoctorAvailMutation = useMutation({
    mutationFn: ({ id, is_available }: { id: string; is_available: boolean }) =>
      opdService.updateDoctor(id, { is_available }),
    onMutate: async ({ id, is_available }) => {
      await queryClient.cancelQueries({ queryKey: ['opd-doctors'] });
      await queryClient.cancelQueries({ queryKey: ['doctors-list-shell'] });

      const prevDocs = queryClient.getQueriesData<Doctor[]>({ queryKey: ['opd-doctors'] });
      const prevShellDocs = queryClient.getQueriesData<Doctor[]>({
        queryKey: ['doctors-list-shell'],
      });

      queryClient.setQueriesData<Doctor[]>({ queryKey: ['opd-doctors'] }, (old) =>
        old ? old.map((d) => (d.id === id ? { ...d, is_available } : d)) : old
      );
      queryClient.setQueriesData<Doctor[]>({ queryKey: ['doctors-list-shell'] }, (old) =>
        old ? old.map((d) => (d.id === id ? { ...d, is_available } : d)) : old
      );

      return { prevDocs, prevShellDocs };
    },
    onSuccess: (res) => {
      pushToast({
        type: 'info',
        title: `${res.data.full_name} marked ${res.data.is_available ? 'available' : 'unavailable'}`,
      });
    },
    onError: (err, _vars, ctx) => {
      ctx?.prevDocs?.forEach(([key, data]) => queryClient.setQueryData(key, data));
      ctx?.prevShellDocs?.forEach(([key, data]) => queryClient.setQueryData(key, data));
      pushToast({
        type: 'error',
        title: 'Could not update doctor availability',
        description: err instanceof Error ? err.message : 'Request failed',
      });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['opd-doctors'] });
      queryClient.invalidateQueries({ queryKey: ['doctors-list-shell'] });
    },
  });

  const createDoctorMutation = useMutation({
    mutationFn: async () => {
      if (!isUuid(docForm.user_id)) throw new Error('User ID must be a valid UUID');
      if (!docForm.full_name.trim()) throw new Error('Doctor full name is required');
      if (!docForm.department_id) throw new Error('Department is required');
      return (
        await opdService.createDoctor({
          user_id: docForm.user_id.trim(),
          full_name: docForm.full_name.trim(),
          specialization: docForm.specialization.trim() || undefined,
          department_id: docForm.department_id,
          is_available: docForm.is_available,
        })
      ).data;
    },
    onSuccess: (doc) => {
      queryClient.invalidateQueries({ queryKey: ['opd-doctors'] });
      queryClient.invalidateQueries({ queryKey: ['doctors-list-shell'] });
      pushToast({ type: 'success', title: `Added ${doc.full_name}` });
      setDocDrawerOpen(false);
      setDocForm({
        user_id: generateUuid(),
        full_name: '',
        specialization: '',
        department_id: departments[0]?.id || '',
        is_available: true,
      });
    },
    onError: (err) => {
      pushToast({
        type: 'error',
        title: 'Could not add doctor',
        description: err instanceof Error ? err.message : 'Validation failed',
      });
    },
  });

  const createDeptMutation = useMutation({
    mutationFn: async () => {
      if (!deptForm.name.trim()) throw new Error('Department name is required');
      if (!deptForm.code.trim()) throw new Error('Department code is required');
      return (
        await opdService.createDepartment({
          name: deptForm.name.trim(),
          code: deptForm.code.trim().toUpperCase(),
        })
      ).data;
    },
    onSuccess: (dept) => {
      queryClient.invalidateQueries({ queryKey: ['opd-departments'] });
      pushToast({ type: 'success', title: `Department ${dept.name} (${dept.code}) created` });
      setDeptDrawerOpen(false);
      setDeptForm({ name: '', code: '' });
    },
    onError: (err) => {
      pushToast({
        type: 'error',
        title: 'Could not create department',
        description: err instanceof Error ? err.message : 'Request failed',
      });
    },
  });

  const deleteDoctorMutation = useMutation({
    mutationFn: (id: string) => opdService.deleteDoctor(id),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['opd-doctors'] });
      queryClient.invalidateQueries({ queryKey: ['doctors-list-shell'] });
      queryClient.invalidateQueries({ queryKey: ['admin-staff'] });
      queryClient.invalidateQueries({ queryKey: ['opd-appointments'] });
      queryClient.invalidateQueries({ queryKey: ['opd-queue'] });
      const mode = res.meta?.deletion_mode;
      pushToast({
        type: 'info',
        title:
          mode === 'hard'
            ? `Permanently deleted ${res.data.full_name}`
            : `Archived ${res.data.full_name}`,
        description: res.message,
      });
      setDeletingDoctor(null);
    },
    onError: (err) => {
      pushToast({
        type: 'error',
        title: 'Could not remove doctor',
        description: err instanceof Error ? err.message : 'Request failed',
      });
    },
  });

  const restoreDoctorMutation = useMutation({
    mutationFn: (id: string) => opdService.updateDoctor(id, { is_active: true }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['opd-doctors'] });
      queryClient.invalidateQueries({ queryKey: ['doctors-list-shell'] });
      pushToast({
        type: 'success',
        title: `Restored ${res.data.full_name} to active roster`,
        description:
          'If they also have a staff login, reactivate it in Admin → Staff Accounts.',
      });
    },
    onError: (err) => {
      pushToast({
        type: 'error',
        title: 'Could not restore doctor',
        description: err instanceof Error ? err.message : 'Request failed',
      });
    },
  });

  const rescheduleMutation = useMutation({
    mutationFn: async () => {
      if (!rescheduleTarget) throw new Error('No appointment selected');
      const parsed = new Date(rescheduleAt);
      if (Number.isNaN(parsed.getTime())) throw new Error('Valid date & time is required');
      return (
        await opdService.rescheduleAppointment(rescheduleTarget.id, {
          scheduled_at: parsed.toISOString(),
          doctor_id: rescheduleDoctorId || null,
        })
      ).data;
    },
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['opd-queue'] });
      queryClient.invalidateQueries({ queryKey: ['opd-appointments'] });
      queryClient.invalidateQueries({ queryKey: ['overview-appointments'] });
      pushToast({
        type: 'success',
        title: `Appointment rescheduled · Token #${updated.token_number ?? '—'}`,
        description: formatDateTime(updated.scheduled_at),
      });
      setRescheduleTarget(null);
    },
    onError: (err) => {
      pushToast({
        type: 'error',
        title: 'Reschedule failed',
        description: err instanceof Error ? err.message : 'Unable to update appointment',
      });
    },
  });

  const queueItems = queueQuery.data || [];
  const inProgressQueue = queueItems.filter((q) => q.status === 'in_progress');
  const waitingQueue = queueItems.filter(
    (q) => q.status === 'checked_in' || q.status === 'scheduled'
  );
  const selectedDept = departments.find((d) => d.id === queueDeptId);

  return (
    <div className="space-y-5">
      {/* Header */}
      <ModuleHeader
        badge="Outpatient Care"
        title="OPD & Queue Management"
        description="Orchestrate daily department token queues, patient check-ins, physician availability, and outpatient scheduling."
        icon={CalendarCheck}
        stats={[
          { label: 'In Consultation', value: inProgressQueue.length, tone: 'accent' },
          { label: 'Waiting', value: waitingQueue.length },
        ]}
        actions={
          permissions.canBookAppointment && (
            <Button
              onClick={() => {
                setInitialPatientId('');
                setBookOpen(true);
              }}
            >
              <CalendarPlus className="h-4 w-4" weight="bold" />
              Book Appointment
            </Button>
          )
        }
      />

      {/* Pill Tabs */}
      <div className="inline-flex max-w-full overflow-x-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5">
        <div className="flex gap-1">
          {(
            [
              { key: 'queue', label: 'Live Token Queue' },
              { key: 'appointments', label: 'All Appointments' },
              { key: 'doctors', label: 'Doctors Directory' },
              { key: 'departments', label: 'Departments' },
            ] as Array<{ key: OpdTab; label: string }>
          ).map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`rounded-xl px-3.5 py-2 text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                tab === t.key
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: LIVE DEPARTMENT QUEUE */}
      {tab === 'queue' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Department" className="w-56">
                <Select value={queueDeptId} onChange={(e) => setQueueDeptId(e.target.value)}>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Queue Date (UTC)" className="w-44">
                <Input
                  type="date"
                  value={queueDate}
                  onChange={(e) => setQueueDate(e.target.value)}
                />
              </Field>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 rounded-md border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoRefresh}
                  onChange={(e) => setAutoRefresh(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                Auto-refresh 15s
              </label>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setWaitingRoomMode((v) => !v)}
              >
                <ArrowsOut className="h-3.5 w-3.5" weight="bold" />
                {waitingRoomMode ? 'Standard Desk' : 'Waiting Room Board'}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => queueQuery.refetch()}>
                <ArrowClockwise className="h-3.5 w-3.5" weight="bold" />
                Refresh
              </Button>
            </div>
          </div>

          {queueQuery.isLoading ? (
            <TableSkeleton rows={5} cols={5} />
          ) : queueQuery.isError ? (
            <ErrorBanner error={queueQuery.error} onRetry={() => queueQuery.refetch()} />
          ) : waitingRoomMode ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              {/* Now Serving */}
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 lg:col-span-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-secondary)]">
                    Now Serving · {selectedDept?.name}
                  </span>
                  <Badge tone="teal">{formatDate(queueDate)}</Badge>
                </div>
                {inProgressQueue.length === 0 ? (
                  <p className="mt-8 text-sm text-[var(--text-muted)]">
                    No active consultation in progress.
                  </p>
                ) : (
                  <div className="mt-5 space-y-4">
                    {inProgressQueue.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-lg border border-teal-200 bg-[var(--accent-soft)] p-5 dark:border-teal-800/60"
                      >
                        <div className="font-mono text-4xl font-bold tracking-tight text-[var(--accent-soft-text)] tabular-nums">
                          Token #{item.token_number ?? '—'}
                        </div>
                        <p className="mt-2 text-lg font-semibold text-[var(--text-primary)]">
                          {fullPatientName(item.patient)}
                        </p>
                        <p className="mt-0.5 font-mono text-xs text-[var(--text-secondary)]">
                          {item.patient?.uhid} · {item.doctor?.full_name || 'Assigned Doctor'}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Waiting List */}
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 lg:col-span-7">
                <h3 className="text-xs font-semibold text-[var(--text-secondary)]">
                  Up Next ({waitingQueue.length} waiting)
                </h3>
                {waitingQueue.length === 0 ? (
                  <p className="mt-6 text-sm text-[var(--text-muted)]">Queue is clear.</p>
                ) : (
                  <div className="mt-4 divide-y divide-[var(--border-subtle)]">
                    {waitingQueue.map((item) => (
                      <div key={item.id} className="flex items-center justify-between py-3">
                        <div className="flex items-center gap-4">
                          <span className="font-mono text-xl font-bold text-[var(--text-primary)] tabular-nums">
                            #{item.token_number ?? '—'}
                          </span>
                          <div>
                            <p className="text-sm font-medium text-[var(--text-primary)]">
                              {fullPatientName(item.patient)}
                            </p>
                            <p className="text-xs text-[var(--text-muted)]">
                              {item.patient?.uhid} · {item.doctor?.full_name || 'Any Doctor'}
                            </p>
                          </div>
                        </div>
                        <Badge tone={statusTone(item.status)}>
                          {formatStatusLabel(item.status)}
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : queueItems.length === 0 ? (
            <EmptyState
              icon={CalendarCheck}
              title={`No tokens in ${selectedDept?.name || 'department'} queue`}
              description={`No appointments scheduled for ${formatDate(queueDate)} (UTC day). Book an appointment to assign Token #1.`}
            />
          ) : (
            <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-secondary)]">
                      <th className="px-4 py-2.5">Token</th>
                      <th className="px-4 py-2.5">Patient</th>
                      <th className="px-4 py-2.5">Doctor</th>
                      <th className="px-4 py-2.5">Time</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Queue Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {queueItems.map((item) => (
                      <tr key={item.id} className="hover:bg-[var(--bg-hover)]">
                        <td className="px-4 py-3 font-mono text-sm font-bold tabular-nums text-[var(--text-primary)]">
                          #{item.token_number ?? '—'}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-[var(--text-primary)]">
                            {fullPatientName(item.patient)}
                          </div>
                          <div className="font-mono text-xs text-[var(--text-muted)]">
                            {item.patient?.uhid}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                          {item.doctor?.full_name || 'Unassigned'}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                          {formatTimeOnly(item.scheduled_at)}
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone={statusTone(item.status)}>
                            {formatStatusLabel(item.status)}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            {permissions.canCallQueue && item.status === 'scheduled' && (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() =>
                                  statusMutation.mutate({ id: item.id, status: 'checked_in' })
                                }
                              >
                                <UserCheck className="h-3.5 w-3.5" weight="bold" />
                                Check In
                              </Button>
                            )}
                            {permissions.canCallQueue &&
                              (item.status === 'scheduled' || item.status === 'checked_in') && (
                                <Button
                                  size="sm"
                                  onClick={() =>
                                    statusMutation.mutate({ id: item.id, status: 'in_progress' })
                                  }
                                >
                                  <Play className="h-3.5 w-3.5" weight="fill" />
                                  Call In
                                </Button>
                              )}
                            {permissions.canViewClinical &&
                              (item.status === 'checked_in' ||
                                item.status === 'in_progress' ||
                                item.status === 'completed') && (
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => navigate(`/clinical?appointmentId=${item.id}`)}
                                >
                                  <Stethoscope className="h-3.5 w-3.5" weight="bold" />
                                  EMR
                                </Button>
                              )}
                            {permissions.canCallQueue && item.status === 'in_progress' && (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() =>
                                  statusMutation.mutate({ id: item.id, status: 'completed' })
                                }
                              >
                                <CheckCircle className="h-3.5 w-3.5" weight="bold" />
                                Complete
                              </Button>
                            )}
                            {permissions.canCallQueue &&
                              (item.status === 'scheduled' || item.status === 'checked_in') && (
                                <>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() =>
                                      statusMutation.mutate({ id: item.id, status: 'no_show' })
                                    }
                                    title="Mark No Show"
                                  >
                                    No Show
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() =>
                                      statusMutation.mutate({ id: item.id, status: 'cancelled' })
                                    }
                                    title="Cancel Appointment"
                                    className="text-rose-600 dark:text-rose-400"
                                  >
                                    <XCircle className="h-3.5 w-3.5" weight="regular" />
                                  </Button>
                                </>
                              )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ALL APPOINTMENTS */}
      {tab === 'appointments' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Department">
              <Select
                value={aptDept}
                onChange={(e) => {
                  setAptDept(e.target.value);
                  setAptPage(1);
                }}
              >
                <option value="">All Departments</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Doctor">
              <Select
                value={aptDoctor}
                onChange={(e) => {
                  setAptDoctor(e.target.value);
                  setAptPage(1);
                }}
              >
                <option value="">All Doctors</option>
                {doctors.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.full_name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Status">
              <Select
                value={aptStatus}
                onChange={(e) => {
                  setAptStatus(e.target.value as AppointmentStatus | '');
                  setAptPage(1);
                }}
              >
                <option value="">All Statuses</option>
                {APPOINTMENT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {formatStatusLabel(s)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Date (UTC)">
              <div className="flex gap-1.5">
                <Input
                  type="date"
                  value={aptDate}
                  onChange={(e) => {
                    setAptDate(e.target.value);
                    setAptPage(1);
                  }}
                />
                {aptDate && (
                  <Button variant="ghost" size="sm" onClick={() => setAptDate('')}>
                    Clear
                  </Button>
                )}
              </div>
            </Field>
          </div>

          {appointmentsQuery.isLoading ? (
            <TableSkeleton rows={6} cols={6} />
          ) : appointmentsQuery.isError ? (
            <ErrorBanner
              error={appointmentsQuery.error}
              onRetry={() => appointmentsQuery.refetch()}
            />
          ) : (appointmentsQuery.data?.data || []).length === 0 ? (
            <EmptyState
              icon={CalendarCheck}
              title="No appointments match your filters"
              description="Clear filters or book a new OPD appointment."
            />
          ) : (
            <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-secondary)]">
                      <th className="px-4 py-2.5">Token</th>
                      <th className="px-4 py-2.5">Patient</th>
                      <th className="px-4 py-2.5">Department / Doctor</th>
                      <th className="px-4 py-2.5">Scheduled</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {(appointmentsQuery.data?.data || []).map((apt) => (
                      <tr key={apt.id} className="hover:bg-[var(--bg-hover)]">
                        <td className="px-4 py-3 font-mono text-xs font-semibold tabular-nums">
                          #{apt.token_number ?? '—'}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium">{fullPatientName(apt.patient)}</div>
                          <div className="font-mono text-xs text-[var(--text-muted)]">
                            {apt.patient?.uhid}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div className="font-medium text-[var(--text-primary)]">
                            {apt.department?.name || '—'}
                          </div>
                          <div className="text-[var(--text-secondary)]">
                            {apt.doctor?.full_name || 'Any Available Doctor'}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-[var(--text-secondary)] tabular-nums">
                          {formatDateTime(apt.scheduled_at)}
                        </td>
                        <td className="px-4 py-3">
                          <Select
                            aria-label="Update appointment status"
                            value={apt.status}
                            disabled={!permissions.canCallQueue || statusMutation.isPending}
                            onChange={(e) =>
                              statusMutation.mutate({
                                id: apt.id,
                                status: e.target.value as AppointmentStatus,
                              })
                            }
                            className="h-7 w-36 text-xs"
                          >
                            {APPOINTMENT_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {formatStatusLabel(s)}
                              </option>
                            ))}
                          </Select>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {permissions.canBookAppointment &&
                              (apt.status === 'scheduled' || apt.status === 'checked_in') && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => {
                                    setRescheduleTarget(apt);
                                    setRescheduleAt(toLocalDateTimeInputValue(new Date(apt.scheduled_at)));
                                    setRescheduleDoctorId(apt.doctor_id || '');
                                  }}
                                >
                                  <ClockCounterClockwise className="h-3.5 w-3.5" weight="bold" />
                                  Reschedule
                                </Button>
                              )}
                            {permissions.canViewClinical && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => navigate(`/clinical?appointmentId=${apt.id}`)}
                              >
                                <Stethoscope className="h-3.5 w-3.5" weight="bold" />
                                Open EMR
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination
                pagination={appointmentsQuery.data?.pagination}
                onPageChange={setAptPage}
              />
            </div>
          )}
        </div>
      )}

      {/* TAB 3: DOCTORS DIRECTORY */}
      {tab === 'doctors' && (
        <div className="space-y-4">
          {permissions.canManageOpdSetup && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeInactiveDoctors}
                  onChange={(e) => setIncludeInactiveDoctors(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                Include archived doctors
              </label>
              <Button size="sm" onClick={() => setDocDrawerOpen(true)}>
                <UserPlus className="h-3.5 w-3.5" weight="bold" />
                Add Doctor
              </Button>
            </div>
          )}

          {doctorsQuery.isLoading ? (
            <TableSkeleton rows={4} cols={5} />
          ) : doctorsQuery.isError ? (
            <ErrorBanner error={doctorsQuery.error} onRetry={() => doctorsQuery.refetch()} />
          ) : doctors.length === 0 ? (
            <EmptyState
              title="No doctors registered"
              description="Add doctors linked to active departments to enable scheduling and consultations."
            />
          ) : (
            <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-secondary)]">
                    <th className="px-4 py-2.5">Doctor</th>
                    <th className="px-4 py-2.5">Specialization</th>
                    <th className="px-4 py-2.5">Department</th>
                    <th className="px-4 py-2.5">Status</th>
                    {permissions.canManageOpdSetup && (
                      <th className="px-4 py-2.5 text-right">Availability</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {doctors.map((doc) => (
                    <tr key={doc.id} className="hover:bg-[var(--bg-hover)]">
                      <td className="px-4 py-3">
                        <div className="font-medium text-[var(--text-primary)]">{doc.full_name}</div>
                        <div className="font-mono text-[11px] text-[var(--text-muted)]">
                          Auth UID: {doc.user_id.slice(0, 13)}...
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                        {doc.specialization || '—'}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone="neutral">
                          {doc.department?.name || '—'} ({doc.department?.code || '—'})
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        {doc.is_active === false ? (
                          <Badge tone="red">Archived</Badge>
                        ) : (
                          <Badge tone={doc.is_available ? 'green' : 'amber'}>
                            {doc.is_available ? 'Available' : 'Unavailable'}
                          </Badge>
                        )}
                      </td>
                      {permissions.canManageOpdSetup && (
                        <td className="px-4 py-3 text-right">
                          {doc.is_active === false ? (
                            <Button
                              variant="secondary"
                              size="sm"
                              loading={restoreDoctorMutation.isPending}
                              onClick={() => restoreDoctorMutation.mutate(doc.id)}
                            >
                              Restore
                            </Button>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() =>
                                  toggleDoctorAvailMutation.mutate({
                                    id: doc.id,
                                    is_available: !doc.is_available,
                                  })
                                }
                              >
                                {doc.is_available ? 'Mark Unavailable' : 'Mark Available'}
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setDeletingDoctor(doc)}
                                className="text-rose-600 dark:text-rose-400"
                                title="Remove or archive doctor"
                              >
                                <Trash className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: DEPARTMENTS */}
      {tab === 'departments' && (
        <div className="space-y-4">
          {permissions.canManageOpdSetup && (
            <div className="flex justify-end">
              <Button size="sm" onClick={() => setDeptDrawerOpen(true)}>
                <Plus className="h-3.5 w-3.5" weight="bold" />
                Add Department
              </Button>
            </div>
          )}

          {deptsQuery.isLoading ? (
            <TableSkeleton rows={4} cols={3} />
          ) : deptsQuery.isError ? (
            <ErrorBanner error={deptsQuery.error} onRetry={() => deptsQuery.refetch()} />
          ) : departments.length === 0 ? (
            <EmptyState
              icon={BuildingOffice}
              title="No departments found"
              description="Create hospital departments like Cardiology (CARD) or Pediatrics (PEDS)."
            />
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {departments.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
                >
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">{d.name}</h3>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                      Added {formatDate(d.created_at)}
                    </p>
                  </div>
                  <Badge tone="teal" mono>
                    {d.code}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Book Appointment Drawer */}
      <BookAppointmentDrawer
        open={bookOpen}
        onClose={() => setBookOpen(false)}
        initialPatientId={initialPatientId}
      />

      {/* Add Doctor Drawer */}
      <Drawer
        open={docDrawerOpen}
        onClose={() => setDocDrawerOpen(false)}
        title="Register Doctor"
        subtitle="Link doctor profile to an active department and auth user UUID."
        footer={
          <>
            <Button variant="secondary" onClick={() => setDocDrawerOpen(false)}>
              Cancel
            </Button>
            <Button
              loading={createDoctorMutation.isPending}
              onClick={() => createDoctorMutation.mutate()}
            >
              Create Doctor
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Staff Directory Reference ID" required>
            <div className="flex gap-2">
              <Input
                value={docForm.user_id}
                onChange={(e) => setDocForm({ ...docForm, user_id: e.target.value })}
                className="font-mono text-xs"
              />
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setDocForm({ ...docForm, user_id: generateUuid() })}
              >
                New UUID
              </Button>
            </div>
          </Field>
          <Field label="Full Name" required>
            <Input
              value={docForm.full_name}
              onChange={(e) => setDocForm({ ...docForm, full_name: e.target.value })}
              placeholder="Dr. Kavita Menon"
            />
          </Field>
          <Field label="Specialization">
            <Input
              value={docForm.specialization}
              onChange={(e) => setDocForm({ ...docForm, specialization: e.target.value })}
              placeholder="Neurology"
            />
          </Field>
          <Field label="Department" required>
            <Select
              value={docForm.department_id}
              onChange={(e) => setDocForm({ ...docForm, department_id: e.target.value })}
            >
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.code})
                </option>
              ))}
            </Select>
          </Field>
          <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={docForm.is_available}
              onChange={(e) => setDocForm({ ...docForm, is_available: e.target.checked })}
              className="accent-[var(--accent)]"
            />
            Available for OPD consultations immediately
          </label>
        </div>
      </Drawer>

      {/* Add Department Drawer */}
      <Drawer
        open={deptDrawerOpen}
        onClose={() => setDeptDrawerOpen(false)}
        title="Add Hospital Department"
        subtitle="Code is automatically normalized to uppercase (e.g. NEUR)."
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeptDrawerOpen(false)}>
              Cancel
            </Button>
            <Button
              loading={createDeptMutation.isPending}
              onClick={() => createDeptMutation.mutate()}
            >
              Create Department
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Department Name" required>
            <Input
              value={deptForm.name}
              onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })}
              placeholder="Neurology"
            />
          </Field>
          <Field label="Department Code" required hint="Max 20 characters, unique">
            <Input
              value={deptForm.code}
              maxLength={20}
              onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value.toUpperCase() })}
              placeholder="NEUR"
              className="font-mono uppercase"
            />
          </Field>
        </div>
      </Drawer>

      {/* Reschedule Appointment Drawer */}
      <Drawer
        open={Boolean(rescheduleTarget)}
        onClose={() => setRescheduleTarget(null)}
        title="Reschedule Appointment"
        subtitle={
          rescheduleTarget
            ? `${fullPatientName(rescheduleTarget.patient)} · ${rescheduleTarget.department?.name || 'OPD'}`
            : ''
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setRescheduleTarget(null)}>
              Cancel
            </Button>
            <Button
              loading={rescheduleMutation.isPending}
              onClick={() => rescheduleMutation.mutate()}
            >
              Save Reschedule
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field
            label="New Date & Time"
            required
            hint="If moved to a different date, a fresh token number is assigned automatically."
          >
            <Input
              type="datetime-local"
              value={rescheduleAt}
              onChange={(e) => setRescheduleAt(e.target.value)}
            />
          </Field>

          <Field label="Assigned Doctor">
            <Select
              value={rescheduleDoctorId}
              onChange={(e) => setRescheduleDoctorId(e.target.value)}
            >
              <option value="">First Available Physician</option>
              {doctors
                .filter(
                  (d) =>
                    d.is_active !== false &&
                    (!rescheduleTarget?.department_id ||
                      d.department_id === rescheduleTarget.department_id)
                )
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.full_name} {d.specialization ? `· ${d.specialization}` : ''}
                  </option>
                ))}
            </Select>
          </Field>
        </div>
      </Drawer>

      <ConfirmDialog
        open={Boolean(deletingDoctor)}
        onClose={() => setDeletingDoctor(null)}
        onConfirm={() => deletingDoctor && deleteDoctorMutation.mutate(deletingDoctor.id)}
        loading={deleteDoctorMutation.isPending}
        danger
        title="Remove or archive doctor?"
        description={
          deletingDoctor
            ? `${deletingDoctor.full_name} will be permanently deleted if no appointments, consultations, referrals, or lab orders exist. Otherwise, they will be archived (preserving historical records), their linked staff login will be deactivated, and open scheduled appointments will be unassigned.`
            : ''
        }
        confirmLabel="Remove Doctor"
      />
    </div>
  );
}
