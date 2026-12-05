import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CalendarPlus,
  Copy,
  Flask,
  PencilSimple,
  Pill,
  Receipt,
  Stethoscope,
  Trash,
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
} from '@/lib/format';
import { Badge, formatStatusLabel, statusTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { CardSkeleton, EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/DataState';
import { PatientFormDrawer } from './PatientFormDrawer';

type DetailTab = 'appointments' | 'clinical' | 'labs' | 'pharmacy' | 'billing';

export function PatientDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { permissions } = useRole();
  const { pushToast } = useToast();

  const [tab, setTab] = useState<DetailTab>('appointments');
  const [editOpen, setEditOpen] = useState(false);
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);

  const patientQuery = useQuery({
    queryKey: ['patient', id],
    queryFn: async () => (await patientService.getById(id!)).data,
    enabled: Boolean(id),
  });

  const appointmentsQuery = useQuery({
    queryKey: ['patient-appointments', id],
    queryFn: async () => (await opdService.listAppointments({ patientId: id!, limit: 50 })).data || [],
    enabled: Boolean(id) && tab === 'appointments',
  });

  const clinicalQuery = useQuery({
    queryKey: ['patient-clinical', id],
    queryFn: async () => (await clinicalService.list({ patientId: id!, limit: 50 })).data || [],
    enabled: Boolean(id) && tab === 'clinical' && permissions.canViewClinical,
  });

  const labsQuery = useQuery({
    queryKey: ['patient-labs', id],
    queryFn: async () => (await limsService.listOrders({ patientId: id!, limit: 50 })).data || [],
    enabled: Boolean(id) && tab === 'labs',
  });

  const pharmacyQuery = useQuery({
    queryKey: ['patient-pharmacy', id],
    queryFn: async () => (await pharmacyService.listDispenseOrders({ patientId: id!, limit: 50 })).data || [],
    enabled: Boolean(id) && tab === 'pharmacy',
  });

  const billingSummaryQuery = useQuery({
    queryKey: ['patient-billing-summary', id],
    queryFn: async () => (await financeService.getPatientSummaries(id!)).data || [],
    enabled: Boolean(id) && tab === 'billing' && permissions.canViewBilling,
  });

  const deactivateMutation = useMutation({
    mutationFn: () => patientService.softDelete(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['patients'] });
      queryClient.invalidateQueries({ queryKey: ['patient', id] });
      queryClient.invalidateQueries({ queryKey: ['overview-patients'] });
      pushToast({ type: 'info', title: 'Patient deactivated' });
      navigate('/patients');
    },
    onError: (err) => {
      pushToast({
        type: 'error',
        title: 'Deactivation failed',
        description: err instanceof Error ? err.message : 'Unable to deactivate patient',
      });
    },
  });

  if (patientQuery.isLoading) {
    return (
      <div className="space-y-4">
        <CardSkeleton count={1} />
        <TableSkeleton rows={5} cols={4} />
      </div>
    );
  }

  if (patientQuery.isError || !patientQuery.data) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" size="sm" onClick={() => navigate('/patients')}>
          <ArrowLeft className="h-4 w-4" weight="bold" />
          Back to Patients
        </Button>
        <ErrorBanner
          title="Patient record not found"
          error={patientQuery.error || 'Record unavailable'}
          onRetry={() => patientQuery.refetch()}
        />
      </div>
    );
  }

  const p = patientQuery.data;

  const copyUhid = async () => {
    try {
      await navigator.clipboard.writeText(p.uhid);
      pushToast({ type: 'info', title: `Copied ${p.uhid}` });
    } catch {
      // ignore
    }
  };

  const tabs: Array<{ key: DetailTab; label: string; visible: boolean }> = [
    { key: 'appointments', label: 'OPD Appointments', visible: true },
    { key: 'clinical', label: 'Clinical / EMR', visible: permissions.canViewClinical },
    { key: 'labs', label: 'Lab Orders & Results', visible: true },
    { key: 'pharmacy', label: 'Dispensed Meds', visible: true },
    { key: 'billing', label: 'Billing Ledger', visible: permissions.canViewBilling },
  ];

  const summaries = billingSummaryQuery.data || [];
  const activeSummaries = summaries.filter((r) => r.status !== 'cancelled');
  const totalBilled = activeSummaries.reduce((s, r) => s + Number(r.total || 0), 0);
  const totalPaid = summaries.reduce((s, r) => s + Number(r.amount_paid || 0), 0);
  const totalDue = activeSummaries.reduce((s, r) => s + Number(r.balance_due || 0), 0);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <Button variant="ghost" size="sm" onClick={() => navigate('/patients')}>
          <ArrowLeft className="h-4 w-4" weight="bold" />
          Back to Directory
        </Button>

        <div className="flex flex-wrap items-center gap-2">
          {permissions.canEditPatient && (
            <Button variant="secondary" size="sm" onClick={() => setEditOpen(true)}>
              <PencilSimple className="h-3.5 w-3.5" weight="bold" />
              Edit Profile
            </Button>
          )}
          {permissions.canBookAppointment && (
            <Button size="sm" onClick={() => navigate(`/opd?bookPatientId=${p.id}`)}>
              <CalendarPlus className="h-3.5 w-3.5" weight="bold" />
              Book Appointment
            </Button>
          )}
          {permissions.canOrderLab && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate(`/lims?newOrderPatientId=${p.id}`)}
            >
              <Flask className="h-3.5 w-3.5" weight="bold" />
              Order Lab
            </Button>
          )}
          {permissions.canDispensePharmacy && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate(`/pharmacy?dispensePatientId=${p.id}`)}
            >
              <Pill className="h-3.5 w-3.5" weight="bold" />
              Dispense
            </Button>
          )}
          {permissions.canCreateInvoice && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate(`/finance?newInvoicePatientId=${p.id}`)}
            >
              <Receipt className="h-3.5 w-3.5" weight="bold" />
              Create Invoice
            </Button>
          )}
          {permissions.canDeletePatient && p.is_active && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setConfirmDeactivate(true)}
              className="text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
            >
              <Trash className="h-3.5 w-3.5" weight="regular" />
              Deactivate
            </Button>
          )}
        </div>
      </div>

      {/* Patient Demographics Header Card */}
      <section className="glass-surface rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="fluid-title font-semibold text-[var(--text-primary)]">
                {fullPatientName(p)}
              </h2>
              <button
                type="button"
                onClick={copyUhid}
                className="inline-flex items-center gap-1 rounded-full border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-2.5 py-0.5 font-mono text-xs font-medium text-[var(--accent-soft-text)] hover:opacity-85 cursor-pointer"
                title="Copy UHID"
              >
                {p.uhid}
                <Copy className="h-3 w-3" weight="bold" />
              </button>
              {!p.is_active && <Badge tone="red">Inactive</Badge>}
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Registered on {formatDate(p.created_at)} · DOB {formatDate(p.date_of_birth)} (
              {calculateAge(p.date_of_birth)})
            </p>
          </div>
        </div>

        <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-[var(--border-subtle)] pt-4 text-xs sm:grid-cols-3 lg:grid-cols-6">
          <div>
            <dt className="text-[var(--text-muted)]">Phone</dt>
            <dd className="mt-0.5 font-mono font-medium text-[var(--text-primary)] tabular-nums">
              {p.phone}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--text-muted)]">Gender</dt>
            <dd className="mt-0.5 font-medium capitalize text-[var(--text-primary)]">
              {p.gender || '—'}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--text-muted)]">Blood Group</dt>
            <dd className="mt-0.5 font-mono font-medium text-[var(--text-primary)]">
              {p.blood_group || '—'}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--text-muted)]">Email</dt>
            <dd className="mt-0.5 truncate font-medium text-[var(--text-primary)]">
              {p.email || '—'}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--text-muted)]">Emergency Contact</dt>
            <dd className="mt-0.5 font-medium text-[var(--text-primary)]">
              {p.emergency_contact_name || '—'}
              {p.emergency_contact_phone ? ` (${p.emergency_contact_phone})` : ''}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--text-muted)]">Address</dt>
            <dd className="mt-0.5 font-medium text-[var(--text-primary)]">{p.address || '—'}</dd>
          </div>
        </dl>
      </section>

      {/* Pill Tabs */}
      <div className="inline-flex max-w-full overflow-x-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5">
        <div className="flex gap-1">
          {tabs
            .filter((t) => t.visible)
            .map((t) => (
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

      {/* Tab Content */}
      {tab === 'appointments' && (
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          {appointmentsQuery.isLoading ? (
            <TableSkeleton rows={4} cols={5} />
          ) : appointmentsQuery.isError ? (
            <ErrorBanner error={appointmentsQuery.error} onRetry={() => appointmentsQuery.refetch()} />
          ) : (appointmentsQuery.data || []).length === 0 ? (
            <EmptyState
              title="No OPD appointments recorded"
              description="Book an OPD visit to assign a department token number."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-secondary)]">
                    <th className="px-4 py-2.5">Token</th>
                    <th className="px-4 py-2.5">Department</th>
                    <th className="px-4 py-2.5">Doctor</th>
                    <th className="px-4 py-2.5">Scheduled At</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">EMR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {(appointmentsQuery.data || []).map((apt) => (
                    <tr key={apt.id} className="hover:bg-[var(--bg-hover)]">
                      <td className="px-4 py-3 font-mono text-xs font-semibold tabular-nums">
                        #{apt.token_number ?? '—'}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium">
                        {apt.department?.name || '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                        {apt.doctor?.full_name || 'Unassigned'}
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--text-secondary)] tabular-nums">
                        {formatDateTime(apt.scheduled_at)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={statusTone(apt.status)}>{formatStatusLabel(apt.status)}</Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {permissions.canViewClinical && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => navigate(`/clinical?appointmentId=${apt.id}`)}
                          >
                            <Stethoscope className="h-3.5 w-3.5" weight="regular" />
                            EMR
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'clinical' && (
        <div className="space-y-3">
          {clinicalQuery.isLoading ? (
            <TableSkeleton rows={4} cols={4} />
          ) : clinicalQuery.isError ? (
            <ErrorBanner error={clinicalQuery.error} onRetry={() => clinicalQuery.refetch()} />
          ) : (clinicalQuery.data || []).length === 0 ? (
            <EmptyState
              title="No consultations recorded"
              description="Consultations created during OPD visits appear here with ICD-10 tags and prescriptions."
            />
          ) : (
            (clinicalQuery.data || []).map((c) => (
              <div
                key={c.id}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-[var(--text-primary)]">
                      {c.diagnosis || c.chief_complaint || 'Consultation Note'}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      {c.doctor?.full_name || 'Doctor'} · {formatDateTime(c.created_at)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {(c.icd10_codes || []).map((code) => (
                      <Badge key={code} tone="purple" mono>
                        {code}
                      </Badge>
                    ))}
                    <Badge tone={statusTone(c.status)}>{formatStatusLabel(c.status)}</Badge>
                  </div>
                </div>
                {c.chief_complaint && (
                  <p className="mt-2.5 text-xs text-[var(--text-secondary)]">
                    <strong className="text-[var(--text-primary)]">Chief Complaint:</strong>{' '}
                    {c.chief_complaint}
                  </p>
                )}
                {(c.prescriptions || []).length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {c.prescriptions!.map((rx) => (
                      <Badge key={rx.id} tone={rx.dispensed ? 'green' : 'neutral'}>
                        {rx.drug_name} {rx.dosage ? `(${rx.dosage})` : ''} ·{' '}
                        {rx.dispensed ? 'Dispensed' : 'Pending'}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'labs' && (
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          {labsQuery.isLoading ? (
            <TableSkeleton rows={4} cols={5} />
          ) : labsQuery.isError ? (
            <ErrorBanner error={labsQuery.error} onRetry={() => labsQuery.refetch()} />
          ) : (labsQuery.data || []).length === 0 ? (
            <EmptyState
              title="No laboratory orders"
              description="Ordered lab panels and specimen results for this patient will appear here."
            />
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {(labsQuery.data || []).map((order) => (
                <div key={order.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-[var(--text-primary)]">
                        {(order.items || []).map((i) => i.test_name).filter(Boolean).join(', ') ||
                          'Lab Panel'}
                      </span>
                      <Badge tone={statusTone(order.priority)}>{order.priority.toUpperCase()}</Badge>
                      <Badge tone={statusTone(order.status)}>{formatStatusLabel(order.status)}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">
                      Ordered by {order.doctor?.full_name || 'Doctor'} on{' '}
                      {formatDateTime(order.created_at)}
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => navigate(`/lims?orderId=${order.id}`)}
                  >
                    Open Order
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'pharmacy' && (
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          {pharmacyQuery.isLoading ? (
            <TableSkeleton rows={4} cols={4} />
          ) : pharmacyQuery.isError ? (
            <ErrorBanner error={pharmacyQuery.error} onRetry={() => pharmacyQuery.refetch()} />
          ) : (pharmacyQuery.data || []).length === 0 ? (
            <EmptyState
              title="No pharmacy dispenses"
              description="Medications dispensed to this patient appear here."
            />
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {(pharmacyQuery.data || []).map((d) => (
                <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div>
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      {(d.items || [])
                        .map((i) => `${i.drug_name || 'Medication'} × ${i.quantity}`)
                        .join(', ')}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)] tabular-nums">
                      Dispensed {formatDateTime(d.dispensed_at)}
                    </p>
                  </div>
                  <span className="font-mono text-sm font-semibold tabular-nums">
                    {formatINR(d.total_amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'billing' && (
        <div className="space-y-4">
          {billingSummaryQuery.isLoading ? (
            <CardSkeleton count={3} />
          ) : billingSummaryQuery.isError ? (
            <ErrorBanner
              error={billingSummaryQuery.error}
              onRetry={() => billingSummaryQuery.refetch()}
            />
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
                  <span className="text-xs text-[var(--text-muted)]">Total Billed</span>
                  <p className="mt-1 font-mono text-xl font-semibold tabular-nums">
                    {formatINR(totalBilled)}
                  </p>
                </div>
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
                  <span className="text-xs text-[var(--text-muted)]">Total Paid</span>
                  <p className="mt-1 font-mono text-xl font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {formatINR(totalPaid)}
                  </p>
                </div>
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
                  <span className="text-xs text-[var(--text-muted)]">Balance Due</span>
                  <p
                    className={`mt-1 font-mono text-xl font-semibold tabular-nums ${
                      totalDue > 0
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {formatINR(totalDue)}
                  </p>
                </div>
              </div>

              {summaries.length === 0 ? (
                <EmptyState
                  title="No invoices found for this patient"
                  description="Invoices created in Finance appear in this summary ledger."
                />
              ) : (
                <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-secondary)]">
                        <th className="px-4 py-2.5">Visit Date</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5 text-right">Total</th>
                        <th className="px-4 py-2.5 text-right">Paid</th>
                        <th className="px-4 py-2.5 text-right">Balance</th>
                        <th className="px-4 py-2.5 text-right">Invoice</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {summaries.map((inv) => (
                        <tr key={inv.id} className="hover:bg-[var(--bg-hover)]">
                          <td className="px-4 py-3 text-xs tabular-nums">
                            {formatDate(inv.visit_date)}
                          </td>
                          <td className="px-4 py-3">
                            <Badge tone={statusTone(inv.status)}>
                              {formatStatusLabel(inv.status)}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                            {formatINR(inv.total)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                            {formatINR(inv.amount_paid)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                            {formatINR(inv.balance_due)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => navigate(`/finance?invoiceId=${inv.id}`)}
                            >
                              Open
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      )}

      <PatientFormDrawer open={editOpen} onClose={() => setEditOpen(false)} patient={p} />

      <ConfirmDialog
        open={confirmDeactivate}
        onClose={() => setConfirmDeactivate(false)}
        onConfirm={() => deactivateMutation.mutate()}
        loading={deactivateMutation.isPending}
        danger
        title="Deactivate patient record?"
        description={`${fullPatientName(p)} (${p.uhid}) will be marked inactive (is_active = false).`}
        confirmLabel="Deactivate"
      />
    </div>
  );
}
