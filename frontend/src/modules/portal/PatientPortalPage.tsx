import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  CalendarCheck,
  CalendarPlus,
  ClockCounterClockwise,
  CreditCard,
  Drop,
  FilePdf,
  Flask,
  IdentificationCard,
  Phone,
  Pill,
  Receipt,
  Stethoscope,
  UserCircle,
  WarningCircle,
  XCircle,
} from '@phosphor-icons/react';
import {
  clinicalService,
  financeService,
  limsService,
  opdService,
  patientService,
  pharmacyService,
} from '@/services/hims';
import { useRole } from '@/context/RoleContext';
import { useToast } from '@/context/ToastContext';
import {
  calculateAge,
  formatDate,
  formatDateTime,
  formatINR,
  fullPatientName,
  toLocalDateTimeInputValue,
} from '@/lib/format';
import { Appointment } from '@/types/hims';
import { navigateWithTransition } from '@/lib/viewTransition';
import { Badge, formatStatusLabel, statusTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Drawer } from '@/components/ui/Drawer';
import { Field, Input, Select, Textarea } from '@/components/ui/FormControls';
import { CardSkeleton, ErrorBanner, TableSkeleton } from '@/components/ui/DataState';
import { SpotlightCard } from '@/components/ui/SpotlightCard';
import { MagneticButton } from '@/components/ui/MagneticButton';
import {
  RazorpayGatewayModal,
  RazorpayGatewayTarget,
} from '@/components/payments/RazorpayGatewayModal';

type PortalTab = 'appointments' | 'clinical' | 'labs' | 'pharmacy' | 'billing';

const SLOT_TIMES = ['09:30', '10:30', '11:30', '14:30', '16:30'];

function formatDateSlotInput(timeHHMM: string): string {
  const now = new Date();
  const [hh, mm] = timeHHMM.split(':').map(Number);
  const target = new Date(now);
  target.setHours(hh, mm, 0, 0);
  if (target.getTime() <= now.getTime()) {
    target.setDate(target.getDate() + 1);
  }
  return toLocalDateTimeInputValue(target);
}

export function PatientPortalPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { sessionUser, logout } = useRole();
  const { pushToast } = useToast();

  const [tab, setTab] = useState<PortalTab>('appointments');
  const [bookOpen, setBookOpen] = useState(false);
  const [deptId, setDeptId] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [scheduledLocal, setScheduledLocal] = useState(() =>
    toLocalDateTimeInputValue(new Date(Date.now() + 2 * 60 * 60 * 1000))
  );
  const [visitNotes, setVisitNotes] = useState('');
  const [rescheduleApt, setRescheduleApt] = useState<Appointment | null>(null);
  const [rescheduleAt, setRescheduleAt] = useState('');
  const [rescheduleDoctorId, setRescheduleDoctorId] = useState('');
  const [rescheduleNotes, setRescheduleNotes] = useState('');
  const [razorpayTarget, setRazorpayTarget] = useState<RazorpayGatewayTarget | null>(null);

  const patientId = sessionUser?.patientId;

  const patientQuery = useQuery({
    queryKey: ['portal-patient', patientId],
    queryFn: async () => (await patientService.getById(patientId!)).data,
    enabled: Boolean(patientId),
  });

  const appointmentsQuery = useQuery({
    queryKey: ['portal-appointments', patientId],
    queryFn: async () =>
      (await opdService.listAppointments({ patientId: patientId!, limit: 30 })).data || [],
    enabled: Boolean(patientId),
  });

  const clinicalQuery = useQuery({
    queryKey: ['portal-clinical', patientId],
    queryFn: async () =>
      (await clinicalService.list({ patientId: patientId!, limit: 25 })).data || [],
    enabled: Boolean(patientId),
  });

  const labsQuery = useQuery({
    queryKey: ['portal-labs', patientId],
    queryFn: async () =>
      (await limsService.listOrders({ patientId: patientId!, limit: 25 })).data || [],
    enabled: Boolean(patientId),
  });

  const pharmacyQuery = useQuery({
    queryKey: ['portal-pharmacy', patientId],
    queryFn: async () =>
      (await pharmacyService.listDispenseOrders({ patientId: patientId!, limit: 25 })).data || [],
    enabled: Boolean(patientId),
  });

  const billingQuery = useQuery({
    queryKey: ['portal-billing', patientId],
    queryFn: async () => (await financeService.getPatientSummaries(patientId!)).data || [],
    enabled: Boolean(patientId),
  });

  const billingInvoicesQuery = useQuery({
    queryKey: ['portal-billing-invoices', patientId],
    queryFn: async () =>
      (await financeService.listInvoices({ patientId: patientId!, limit: 25 })).data || [],
    enabled: Boolean(patientId),
  });

  const departmentsQuery = useQuery({
    queryKey: ['portal-opd-departments'],
    queryFn: async () => (await opdService.listDepartments()).data || [],
    enabled: bookOpen,
  });

  const activeDeptForDoctors = rescheduleApt?.department_id || deptId;

  const doctorsQuery = useQuery({
    queryKey: ['portal-opd-doctors', activeDeptForDoctors],
    queryFn: async () =>
      (await opdService.listDoctors({ departmentId: activeDeptForDoctors || undefined })).data ||
      [],
    enabled: bookOpen || Boolean(rescheduleApt),
  });

  const departments = (departmentsQuery.data || []).filter((d) => d.is_active);
  const doctors = doctorsQuery.data || [];

  useEffect(() => {
    if (bookOpen && !deptId && departments.length > 0) {
      setDeptId(departments[0].id);
    }
  }, [bookOpen, deptId, departments]);

  const bookAppointmentMutation = useMutation({
    mutationFn: async () => {
      if (!patientId) throw new Error('Patient session missing');
      if (!deptId) throw new Error('Please choose a clinical department.');
      if (!scheduledLocal) throw new Error('Please choose a preferred appointment date and time.');

      const parsedDate = new Date(scheduledLocal);
      if (Number.isNaN(parsedDate.getTime())) throw new Error('Invalid date/time.');

      return (
        await opdService.createAppointment({
          patient_id: patientId,
          department_id: deptId,
          doctor_id: doctorId || undefined,
          scheduled_at: parsedDate.toISOString(),
          notes: visitNotes.trim() || undefined,
        })
      ).data;
    },
    onSuccess: (apt) => {
      queryClient.invalidateQueries({ queryKey: ['portal-appointments', patientId] });
      queryClient.invalidateQueries({ queryKey: ['opd-appointments'] });
      queryClient.invalidateQueries({ queryKey: ['opd-queue'] });
      queryClient.invalidateQueries({ queryKey: ['overview-appointments'] });
      pushToast({
        type: 'success',
        title: `Appointment booked · Token #${apt.token_number ?? 'Confirmed'}`,
        description: `${apt.department?.name || 'OPD'} on ${formatDateTime(apt.scheduled_at)}`,
      });
      setBookOpen(false);
      setVisitNotes('');
      setTab('appointments');
    },
    onError: (err) => {
      pushToast({
        type: 'error',
        title: 'Unable to book appointment',
        description: err instanceof Error ? err.message : 'Please try another time slot.',
      });
    },
  });

  const cancelAppointmentMutation = useMutation({
    mutationFn: (aptId: string) => opdService.updateAppointmentStatus(aptId, 'cancelled'),
    onMutate: async (aptId) => {
      await queryClient.cancelQueries({ queryKey: ['portal-appointments', patientId] });
      const prev = queryClient.getQueryData<Appointment[]>(['portal-appointments', patientId]);
      queryClient.setQueryData<Appointment[]>(['portal-appointments', patientId], (old) =>
        old ? old.map((a) => (a.id === aptId ? { ...a, status: 'cancelled' } : a)) : old
      );
      return { prev };
    },
    onSuccess: () => {
      pushToast({ type: 'info', title: 'Appointment cancelled' });
    },
    onError: (err, _id, ctx) => {
      if (ctx?.prev) {
        queryClient.setQueryData(['portal-appointments', patientId], ctx.prev);
      }
      pushToast({
        type: 'error',
        title: 'Unable to cancel visit',
        description: err instanceof Error ? err.message : 'Please contact front desk.',
      });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['portal-appointments', patientId] });
      queryClient.invalidateQueries({ queryKey: ['opd-appointments'] });
      queryClient.invalidateQueries({ queryKey: ['opd-queue'] });
    },
  });

  const rescheduleMutation = useMutation({
    mutationFn: async () => {
      if (!rescheduleApt) throw new Error('No appointment selected');
      const parsedDate = new Date(rescheduleAt);
      if (Number.isNaN(parsedDate.getTime())) throw new Error('Valid date/time is required.');
      return (
        await opdService.rescheduleAppointment(rescheduleApt.id, {
          scheduled_at: parsedDate.toISOString(),
          doctor_id: rescheduleDoctorId || null,
          notes: rescheduleNotes.trim() || null,
        })
      ).data;
    },
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['portal-appointments', patientId] });
      queryClient.invalidateQueries({ queryKey: ['opd-appointments'] });
      queryClient.invalidateQueries({ queryKey: ['opd-queue'] });
      pushToast({
        type: 'success',
        title: `Visit rescheduled · Token #${updated.token_number ?? 'Confirmed'}`,
        description: formatDateTime(updated.scheduled_at),
      });
      setRescheduleApt(null);
    },
    onError: (err) => {
      pushToast({
        type: 'error',
        title: 'Unable to reschedule visit',
        description: err instanceof Error ? err.message : 'Please try another slot.',
      });
    },
  });

  const downloadMutation = useMutation({
    mutationFn: (orderId: string) => limsService.getReportDownloadUrl(orderId),
    onSuccess: (res) => {
      if (res.data?.signedUrl) {
        window.open(res.data.signedUrl, '_blank', 'noopener,noreferrer');
      } else {
        pushToast({ type: 'info', title: 'PDF report will appear once uploaded by diagnostics' });
      }
    },
    onError: (err) => {
      pushToast({
        type: 'error',
        title: 'Unable to download report',
        description: err instanceof Error ? err.message : 'Report currently unavailable',
      });
    },
  });

  if (!patientId) {
    return (
      <SpotlightCard surface="glass" className="mx-auto mt-10 max-w-md p-6 text-center">
        <WarningCircle className="mx-auto h-8 w-8 text-amber-500" weight="fill" />
        <h2 className="mt-3 text-base font-semibold">No Patient Account Linked</h2>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Sign in via the Patient Portal using your UHID and registered mobile number.
        </p>
        <div className="mt-4">
          <Button
            onClick={() => {
              logout();
              navigateWithTransition(navigate, '/login/patient');
            }}
          >
            Open Patient Login
          </Button>
        </div>
      </SpotlightCard>
    );
  }

  if (patientQuery.isLoading) {
    return (
      <div className="space-y-4">
        <CardSkeleton count={4} />
        <TableSkeleton rows={4} cols={4} />
      </div>
    );
  }

  if (patientQuery.isError || !patientQuery.data) {
    return (
      <ErrorBanner
        title="Unable to load your patient record"
        error={patientQuery.error}
        onRetry={() => patientQuery.refetch()}
      />
    );
  }

  const patient = patientQuery.data;
  const appointments = appointmentsQuery.data || [];
  const consultations = clinicalQuery.data || [];
  const labs = labsQuery.data || [];
  const dispenseOrders = pharmacyQuery.data || [];
  const summaries = billingQuery.data || [];
  const invoices = billingInvoicesQuery.data || [];

  const summaryById = new Map(summaries.map((s) => [s.id, s]));
  const payableSummaries = summaries.filter(
    (s) =>
      (s.status === 'issued' || s.status === 'partially_paid') && Number(s.balance_due) > 0
  );
  const totalBalance = summaries.reduce((acc, inv) => acc + Number(inv.balance_due || 0), 0);
  const patientName = fullPatientName(patient);

  const openRazorpayForInvoice = (invoiceId: string, visitDate: string, balanceDue: number, totalAmount: number) => {
    setRazorpayTarget({
      invoiceId,
      patientId: patient.id,
      patientName,
      patientUhid: patient.uhid,
      patientPhone: patient.phone,
      visitDate,
      balanceDue,
      totalAmount,
    });
  };

  const tabs: Array<{ id: PortalTab; label: string; count: number; icon: typeof CalendarCheck }> = [
    { id: 'appointments', label: 'OPD Visits', count: appointments.length, icon: CalendarCheck },
    { id: 'billing', label: 'Bills & Razorpay', count: summaries.length, icon: Receipt },
    { id: 'clinical', label: 'Consultations & Rx', count: consultations.length, icon: Stethoscope },
    { id: 'labs', label: 'Lab Reports', count: labs.length, icon: Flask },
    { id: 'pharmacy', label: 'Medications', count: dispenseOrders.length, icon: Pill },
  ];

  return (
    <div className="space-y-6">
      {/* Patient Identity + Self-Service Quick Actions Hero */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <SpotlightCard
          surface="obsidian"
          className="p-6 lg:col-span-5 flex flex-col justify-between"
        >
          <div>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-teal-400/30 bg-teal-500/15 text-teal-300">
                  <UserCircle className="h-7 w-7" weight="duotone" />
                </div>
                <div>
                  <Badge tone="teal" mono>
                    {patient.uhid}
                  </Badge>
                  <h2 className="mt-1 text-lg font-semibold text-white">{patientName}</h2>
                </div>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3 border-t border-white/10 pt-4 text-xs">
              <div className="flex items-center gap-2 text-zinc-300">
                <IdentificationCard className="h-4 w-4 text-teal-400" />
                <span>
                  {calculateAge(patient.date_of_birth)} yrs ·{' '}
                  <span className="capitalize">{patient.gender || 'Unspecified'}</span>
                </span>
              </div>
              <div className="flex items-center gap-2 text-zinc-300">
                <Drop className="h-4 w-4 text-rose-400" weight="fill" />
                <span>Blood: {patient.blood_group || 'Not on file'}</span>
              </div>
              <div className="col-span-2 flex items-center gap-2 text-zinc-300">
                <Phone className="h-4 w-4 text-teal-400" />
                <span className="font-mono">{patient.phone}</span>
                {patient.email && <span className="text-zinc-400">· {patient.email}</span>}
              </div>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-2 border-t border-white/10 pt-4">
            <MagneticButton
              size="md"
              onClick={() => setBookOpen(true)}
              secondaryLabel="Schedule OPD"
            >
              <CalendarPlus className="h-4 w-4" weight="bold" />
              Book Appointment
            </MagneticButton>

            {payableSummaries.length > 0 && (
              <MagneticButton
                size="md"
                variant="obsidian"
                onClick={() => {
                  const first = payableSummaries[0];
                  openRazorpayForInvoice(
                    first.id,
                    first.visit_date,
                    Number(first.balance_due),
                    Number(first.total)
                  );
                }}
              >
                <CreditCard className="h-4 w-4 text-sky-400" weight="fill" />
                Pay {formatINR(totalBalance)} Online
              </MagneticButton>
            )}
          </div>
        </SpotlightCard>

        {/* Patient Self-Service Bento Metrics */}
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4 lg:col-span-7">
          <SpotlightCard
            interactive
            onClick={() => setTab('appointments')}
            className="p-4 flex flex-col justify-between cursor-pointer"
          >
            <span className="text-xs text-[var(--text-muted)]">OPD Visits</span>
            <p className="mt-2 font-mono fluid-kpi font-semibold tabular-nums">
              {appointments.length}
            </p>
            <span className="text-[11px] font-medium text-[var(--accent)]">
              + Book new visit
            </span>
          </SpotlightCard>

          <SpotlightCard
            interactive
            onClick={() => setTab('labs')}
            className="p-4 flex flex-col justify-between cursor-pointer"
          >
            <span className="text-xs text-[var(--text-muted)]">Lab Reports</span>
            <p className="mt-2 font-mono fluid-kpi font-semibold tabular-nums">{labs.length}</p>
            <span className="text-[11px] text-[var(--text-secondary)]">Diagnostic panels</span>
          </SpotlightCard>

          <SpotlightCard
            interactive
            onClick={() => setTab('clinical')}
            className="p-4 flex flex-col justify-between cursor-pointer"
          >
            <span className="text-xs text-[var(--text-muted)]">Consultations</span>
            <p className="mt-2 font-mono fluid-kpi font-semibold tabular-nums">
              {consultations.length}
            </p>
            <span className="text-[11px] text-[var(--text-secondary)]">Prescriptions & notes</span>
          </SpotlightCard>

          <SpotlightCard
            interactive
            onClick={() => setTab('billing')}
            className="p-4 flex flex-col justify-between cursor-pointer"
          >
            <span className="text-xs text-[var(--text-muted)]">Total Balance Due</span>
            <p
              className={`mt-2 font-mono text-xl font-semibold tabular-nums ${
                totalBalance > 0
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {formatINR(totalBalance)}
            </p>
            <span className="text-[11px] text-[var(--text-secondary)]">
              {payableSummaries.length > 0
                ? `${payableSummaries.length} ready to pay`
                : 'All issued bills settled'}
            </span>
          </SpotlightCard>
        </div>
      </div>

      {/* Category Pill Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5">
          {tabs.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition-all cursor-pointer ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="h-4 w-4" weight={active ? 'fill' : 'regular'} />
                <span>{item.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                    active
                      ? 'bg-white/20 text-white'
                      : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                  }`}
                >
                  {item.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <Button size="sm" onClick={() => setBookOpen(true)}>
            <CalendarPlus className="h-3.5 w-3.5" weight="bold" />
            New Appointment
          </Button>
        </div>
      </div>

      {/* Active Record View */}
      <SpotlightCard className="overflow-hidden">
        {tab === 'appointments' && (
          <div className="divide-y divide-[var(--border-subtle)]">
            {appointments.length === 0 ? (
              <div className="px-6 py-12 text-center space-y-3">
                <p className="text-xs text-[var(--text-muted)]">
                  No OPD appointments scheduled for UHID {patient.uhid}.
                </p>
                <Button size="sm" onClick={() => setBookOpen(true)}>
                  <CalendarPlus className="h-3.5 w-3.5" weight="bold" />
                  Book Your First Visit
                </Button>
              </div>
            ) : (
              appointments.map((apt) => (
                <div
                  key={apt.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-xs transition-colors hover:bg-[var(--bg-hover)]/50"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-[var(--accent-soft)] px-2 py-0.5 font-mono font-bold text-[var(--accent-soft-text)]">
                        Token #{apt.token_number ?? '—'}
                      </span>
                      <span className="font-semibold text-[var(--text-primary)]">
                        {apt.department?.name || 'General OPD'}
                      </span>
                    </div>
                    <p className="mt-1 text-[var(--text-secondary)]">
                      {apt.doctor?.full_name || 'Assigned Duty Physician'} ·{' '}
                      {formatDateTime(apt.scheduled_at)}
                    </p>
                    {apt.notes && (
                      <p className="mt-1 text-[11px] text-[var(--text-muted)]">{apt.notes}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={statusTone(apt.status)}>{formatStatusLabel(apt.status)}</Badge>
                    {(apt.status === 'scheduled' || apt.status === 'checked_in') && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setRescheduleApt(apt);
                          setRescheduleAt(toLocalDateTimeInputValue(new Date(apt.scheduled_at)));
                          setRescheduleDoctorId(apt.doctor_id || '');
                          setRescheduleNotes(apt.notes || '');
                        }}
                      >
                        <ClockCounterClockwise className="h-3.5 w-3.5" weight="bold" />
                        Reschedule
                      </Button>
                    )}
                    {apt.status === 'scheduled' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={cancelAppointmentMutation.isPending}
                        onClick={() => cancelAppointmentMutation.mutate(apt.id)}
                        className="text-rose-600 dark:text-rose-400"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Cancel
                      </Button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'billing' && (
          <div className="divide-y divide-[var(--border-subtle)]">
            {summaries.length === 0 && invoices.length === 0 ? (
              <p className="px-6 py-10 text-center text-xs text-[var(--text-muted)]">
                No billing invoices found for your account.
              </p>
            ) : (
              (invoices.length > 0 ? invoices : summaries.map((s) => ({
                id: s.id,
                patient_id: s.patient_id,
                visit_date: s.visit_date,
                status: s.status,
                discount_amount: s.discount_amount,
                tax_amount: s.tax_amount,
                total_amount: s.total,
                line_items: [],
                payments: [],
              }))).map((inv) => {
                const summary = summaryById.get(inv.id);
                const total = Number(summary?.total ?? inv.total_amount ?? 0);
                const paid = Number(summary?.amount_paid ?? 0);
                const balance = Number(summary?.balance_due ?? Math.max(0, total - paid));
                const canPayOnline =
                  (inv.status === 'issued' || inv.status === 'partially_paid') && balance > 0;

                return (
                  <div key={inv.id} className="px-5 py-4 space-y-3 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-[var(--text-primary)]">
                            Visit Statement · {inv.visit_date}
                          </span>
                          <Badge tone={statusTone(inv.status)}>
                            {formatStatusLabel(inv.status)}
                          </Badge>
                        </div>
                        <p className="mt-1 text-[var(--text-secondary)] tabular-nums">
                          Total <span className="font-mono font-medium">{formatINR(total)}</span> ·
                          Paid <span className="font-mono font-medium">{formatINR(paid)}</span> ·
                          Balance Due{' '}
                          <span
                            className={`font-mono font-semibold ${
                              balance > 0
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {formatINR(balance)}
                          </span>
                        </p>
                      </div>

                      {canPayOnline ? (
                        <Button
                          size="sm"
                          onClick={() =>
                            openRazorpayForInvoice(inv.id, inv.visit_date, balance, total)
                          }
                          className="bg-[#2b84ea] hover:bg-[#1e73d8] text-white"
                        >
                          <CreditCard className="h-3.5 w-3.5" weight="fill" />
                          Pay {formatINR(balance)} via Razorpay
                        </Button>
                      ) : inv.status === 'draft' ? (
                        <span className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] text-amber-700 dark:text-amber-300">
                          Awaiting billing desk finalization
                        </span>
                      ) : null}
                    </div>

                    {inv.line_items && inv.line_items.length > 0 && (
                      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 p-3 space-y-1.5">
                        {inv.line_items.map((item) => (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-2 text-[11px]"
                          >
                            <span className="text-[var(--text-secondary)]">
                              <span className="uppercase font-mono text-[10px] text-[var(--text-muted)] mr-1.5">
                                {item.charge_type || 'charge'}
                              </span>
                              {item.description} × {item.quantity}
                            </span>
                            <span className="font-mono font-medium text-[var(--text-primary)] tabular-nums">
                              {formatINR(item.line_total)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {inv.payments && inv.payments.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {inv.payments.map((pmt) => (
                          <span
                            key={pmt.id}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 font-mono text-[10px] text-emerald-700 dark:text-emerald-300"
                          >
                            Paid {formatINR(pmt.amount)} · {(pmt.method || 'online').toUpperCase()}
                            {pmt.reference_no ? ` · ${pmt.reference_no}` : ''}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {tab === 'clinical' && (
          <div className="divide-y divide-[var(--border-subtle)]">
            {consultations.length === 0 ? (
              <p className="px-6 py-10 text-center text-xs text-[var(--text-muted)]">
                No clinical consultations recorded yet.
              </p>
            ) : (
              consultations.map((c) => (
                <div key={c.id} className="px-5 py-4 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--text-primary)]">
                      {c.diagnosis || c.chief_complaint || 'Clinical Consultation'}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-[var(--text-muted)]">{formatDate(c.created_at)}</span>
                      <Badge tone={statusTone(c.status)}>{formatStatusLabel(c.status)}</Badge>
                    </div>
                  </div>
                  <p className="text-[var(--text-secondary)]">
                    Attending: {c.doctor?.full_name || 'Physician'}
                    {c.follow_up_date ? ` · Follow-up: ${formatDate(c.follow_up_date)}` : ''}
                  </p>
                  {(c.prescriptions || []).length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {c.prescriptions!.map((rx) => (
                        <span
                          key={rx.id}
                          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px]"
                        >
                          {rx.drug_name} {rx.dosage ? `· ${rx.dosage}` : ''}{' '}
                          {rx.frequency ? `(${rx.frequency})` : ''}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'labs' && (
          <div className="divide-y divide-[var(--border-subtle)]">
            {labs.length === 0 ? (
              <p className="px-6 py-10 text-center text-xs text-[var(--text-muted)]">
                No diagnostic laboratory orders found.
              </p>
            ) : (
              labs.map((order) => (
                <div key={order.id} className="px-5 py-4 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[var(--text-primary)]">
                        {(order.items || []).map((i) => i.test_name).filter(Boolean).join(', ') ||
                          'Laboratory Panel'}
                      </p>
                      <p className="text-[var(--text-muted)]">
                        Ordered by {order.doctor?.full_name || 'Doctor'} ·{' '}
                        {formatDateTime(order.created_at)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={statusTone(order.status)}>
                        {formatStatusLabel(order.status)}
                      </Badge>
                      {order.report_path && (
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={downloadMutation.isPending}
                          onClick={() => downloadMutation.mutate(order.id)}
                        >
                          <FilePdf className="h-3.5 w-3.5" weight="bold" />
                          Report PDF
                        </Button>
                      )}
                    </div>
                  </div>

                  {(order.items || []).some((i) => i.result_value) && (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {order.items!.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 px-3 py-2"
                        >
                          <span className="font-medium text-[var(--text-primary)]">
                            {item.test_name}
                          </span>
                          <span
                            className={`font-mono ${
                              item.is_abnormal
                                ? 'font-bold text-rose-600 dark:text-rose-400'
                                : 'text-[var(--text-secondary)]'
                            }`}
                          >
                            {item.result_value || 'Pending'} {item.result_unit || ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'pharmacy' && (
          <div className="divide-y divide-[var(--border-subtle)]">
            {dispenseOrders.length === 0 ? (
              <p className="px-6 py-10 text-center text-xs text-[var(--text-muted)]">
                No pharmacy dispense orders found.
              </p>
            ) : (
              dispenseOrders.map((disp) => (
                <div
                  key={disp.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[var(--text-primary)]">
                      {(disp.items || [])
                        .map((i) => `${i.drug_name || 'Medication'} × ${i.quantity}`)
                        .join(', ') || 'Dispensed Order'}
                    </p>
                    <p className="text-[var(--text-muted)]">
                      Dispensed {formatDateTime(disp.dispensed_at)}
                    </p>
                  </div>
                  <span className="font-mono font-semibold tabular-nums">
                    {formatINR(disp.total_amount)}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </SpotlightCard>

      {/* Self-Service Book Appointment Drawer */}
      <Drawer
        open={bookOpen}
        onClose={() => setBookOpen(false)}
        title="Book Outpatient Appointment"
        subtitle={`Scheduling visit for ${patientName} (${patient.uhid})`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setBookOpen(false)}>
              Cancel
            </Button>
            <Button
              loading={bookAppointmentMutation.isPending}
              onClick={() => bookAppointmentMutation.mutate()}
            >
              Confirm Booking
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Clinical Department" required>
            <Select
              value={deptId}
              onChange={(e) => {
                setDeptId(e.target.value);
                setDoctorId('');
              }}
            >
              {departments.length === 0 ? (
                <option value="">Loading departments…</option>
              ) : (
                departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.code})
                  </option>
                ))
              )}
            </Select>
          </Field>

          <Field
            label="Preferred Physician"
            hint="Leave as first available to be paired automatically at check-in."
          >
            <Select value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
              <option value="">First Available Physician</option>
              {doctors.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.full_name}
                  {doc.specialization ? ` · ${doc.specialization}` : ''}
                  {!doc.is_available ? ' (Currently Unavailable)' : ''}
                </option>
              ))}
            </Select>
          </Field>

          <div>
            <p className="mb-1.5 text-xs font-medium text-[var(--text-secondary)]">
              Quick Slot Presets
            </p>
            <div className="flex flex-wrap gap-1.5">
              {SLOT_TIMES.map((slot) => (
                <button
                  key={slot}
                  type="button"
                  onClick={() => setScheduledLocal(formatDateSlotInput(slot))}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 font-mono text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  {slot}
                </button>
              ))}
            </div>
          </div>

          <Field
            label="Appointment Date & Time"
            required
            hint="An OPD queue token number is automatically assigned upon confirmation."
          >
            <Input
              type="datetime-local"
              value={scheduledLocal}
              onChange={(e) => setScheduledLocal(e.target.value)}
            />
          </Field>

          <Field label="Reason for Visit / Symptoms">
            <Textarea
              rows={3}
              value={visitNotes}
              onChange={(e) => setVisitNotes(e.target.value)}
              placeholder="Briefly describe symptoms, follow-up reason, or consultation notes..."
            />
          </Field>
        </div>
      </Drawer>

      {/* Atomic Reschedule Appointment Drawer */}
      <Drawer
        open={Boolean(rescheduleApt)}
        onClose={() => setRescheduleApt(null)}
        title="Reschedule Outpatient Visit"
        subtitle={
          rescheduleApt
            ? `${rescheduleApt.department?.name || 'OPD'} · Updates your existing appointment atomically`
            : ''
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setRescheduleApt(null)}>
              Cancel
            </Button>
            <Button
              loading={rescheduleMutation.isPending}
              onClick={() => rescheduleMutation.mutate()}
            >
              Confirm Reschedule
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <p className="mb-1.5 text-xs font-medium text-[var(--text-secondary)]">
              Quick Slot Presets
            </p>
            <div className="flex flex-wrap gap-1.5">
              {SLOT_TIMES.map((slot) => (
                <button
                  key={slot}
                  type="button"
                  onClick={() => setRescheduleAt(formatDateSlotInput(slot))}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 font-mono text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  {slot}
                </button>
              ))}
            </div>
          </div>

          <Field
            label="New Date & Time"
            required
            hint="If moved to a different date, a fresh OPD queue token is automatically assigned."
          >
            <Input
              type="datetime-local"
              value={rescheduleAt}
              onChange={(e) => setRescheduleAt(e.target.value)}
            />
          </Field>

          <Field label="Preferred Physician">
            <Select
              value={rescheduleDoctorId}
              onChange={(e) => setRescheduleDoctorId(e.target.value)}
            >
              <option value="">First Available Physician</option>
              {doctors.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.full_name}
                  {doc.specialization ? ` · ${doc.specialization}` : ''}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Visit Notes">
            <Textarea
              rows={3}
              value={rescheduleNotes}
              onChange={(e) => setRescheduleNotes(e.target.value)}
              placeholder="Update reason for visit or notes..."
            />
          </Field>
        </div>
      </Drawer>

      {/* Interactive Razorpay Checkout Gateway */}
      <RazorpayGatewayModal
        open={Boolean(razorpayTarget)}
        target={razorpayTarget}
        onClose={() => setRazorpayTarget(null)}
      />
    </div>
  );
}
