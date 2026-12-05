import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Receipt, Trash } from '@phosphor-icons/react';
import { financeService } from '@/services/hims';
import { fetchUnbilledPatientCharges } from '@/lib/unbilledCharges';
import { useRole } from '@/context/RoleContext';
import { useToast } from '@/context/ToastContext';
import { ChargeType, InvoiceStatus, Patient } from '@/types/hims';
import { formatDate, formatINR, fullPatientName, todayYYYYMMDD } from '@/lib/format';
import { Badge, formatStatusLabel, statusTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Drawer } from '@/components/ui/Drawer';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/DataState';
import { Field, Input, Select } from '@/components/ui/FormControls';
import { Pagination } from '@/components/ui/Pagination';
import { PatientSelect } from '@/components/ui/PatientSelect';
import { ModuleHeader } from '@/components/layout/ModuleHeader';
import { SpotlightCard } from '@/components/ui/SpotlightCard';
import { InvoiceDetailDrawer } from './InvoiceDetailDrawer';

const INVOICE_STATUSES: InvoiceStatus[] = [
  'draft',
  'issued',
  'partially_paid',
  'paid',
  'cancelled',
];

interface DraftLineItem {
  charge_type: ChargeType;
  description: string;
  source_id?: string | null;
  quantity: number;
  unit_price: number;
}

export function FinancePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { permissions } = useRole();
  const { pushToast } = useToast();

  const [filterPatientId, setFilterPatientId] = useState('');
  const [filterPatient, setFilterPatient] = useState<Patient | null>(null);
  const [filterStatus, setFilterStatus] = useState<InvoiceStatus | ''>('');
  const [page, setPage] = useState(1);

  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  // Create invoice state
  const [invPatientId, setInvPatientId] = useState('');
  const [invPatient, setInvPatient] = useState<Patient | null>(null);
  const [visitDate, setVisitDate] = useState(() => todayYYYYMMDD());
  const [discountAmount, setDiscountAmount] = useState('0');
  const [taxAmount, setTaxAmount] = useState('0');
  const [lineItems, setLineItems] = useState<DraftLineItem[]>([
    { charge_type: 'consultation', description: 'OPD Consultation', quantity: 1, unit_price: 500 },
  ]);

  useEffect(() => {
    const invId = searchParams.get('invoiceId');
    const newPid = searchParams.get('newInvoicePatientId');
    const filterPid = searchParams.get('patientId');
    if (invId) {
      setSelectedInvoiceId(invId);
      searchParams.delete('invoiceId');
      setSearchParams(searchParams, { replace: true });
    } else if (newPid && permissions.canCreateInvoice) {
      setInvPatientId(newPid);
      setInvPatient(null);
      setVisitDate(todayYYYYMMDD());
      setDiscountAmount('0');
      setTaxAmount('0');
      setLineItems([]);
      setCreateOpen(true);
      searchParams.delete('newInvoicePatientId');
      setSearchParams(searchParams, { replace: true });
    } else if (filterPid) {
      setFilterPatientId(filterPid);
      setFilterPatient(null);
      setPage(1);
      searchParams.delete('patientId');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams, permissions.canCreateInvoice]);

  const invoicesQuery = useQuery({
    queryKey: ['finance-invoices', { filterPatientId, filterStatus, page }],
    queryFn: () =>
      financeService.listInvoices({
        patientId: filterPatientId || undefined,
        status: filterStatus || undefined,
        page,
        limit: 20,
      }),
  });

  const patientSummaryQuery = useQuery({
    queryKey: ['patient-billing-summary', filterPatientId],
    queryFn: async () => (await financeService.getPatientSummaries(filterPatientId)).data || [],
    enabled: Boolean(filterPatientId),
  });

  const unbilledForCreateQuery = useQuery({
    queryKey: ['finance-unbilled-create', invPatientId],
    queryFn: () => fetchUnbilledPatientCharges(invPatientId),
    enabled: createOpen && Boolean(invPatientId),
  });

  const subtotalDraft = lineItems.reduce((s, li) => s + li.quantity * li.unit_price, 0);
  const discNum = Number(discountAmount) || 0;
  const taxNum = Number(taxAmount) || 0;
  const netDraft = subtotalDraft - discNum + taxNum;

  const createInvoiceMutation = useMutation({
    mutationFn: async () => {
      if (!invPatientId) throw new Error('Select a patient');
      if (!visitDate) throw new Error('Visit date is required');
      if (discNum < 0 || taxNum < 0) throw new Error('Discount and tax cannot be negative');
      if (netDraft < 0) {
        throw new Error('Discount cannot exceed subtotal plus tax (total would be negative).');
      }
      for (const li of lineItems) {
        if (!li.description.trim()) throw new Error('Every line item needs a description.');
        if (li.quantity < 1 || li.unit_price < 0) throw new Error('Invalid item quantity or price.');
      }

      return (
        await financeService.createInvoice({
          patient_id: invPatientId,
          visit_date: visitDate,
          discount_amount: discNum,
          tax_amount: taxNum,
          line_items:
            lineItems.length > 0
              ? lineItems.map((li) => ({
                  charge_type: li.charge_type,
                  description: li.description.trim(),
                  source_id: li.source_id || null,
                  quantity: Math.floor(li.quantity),
                  unit_price: Number(li.unit_price),
                }))
              : undefined,
        })
      ).data;
    },
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['finance-invoices'] });
      queryClient.invalidateQueries({ queryKey: ['overview-invoices'] });
      queryClient.invalidateQueries({ queryKey: ['patient-billing-summary', created.patient_id] });
      pushToast({
        type: 'success',
        title: 'Draft invoice created',
        description: `Total: ${formatINR(created.total_amount)}`,
      });
      setCreateOpen(false);
      setSelectedInvoiceId(created.id);
    },
    onError: (err) => {
      pushToast({
        type: 'error',
        title: 'Failed to create invoice',
        description: err instanceof Error ? err.message : 'Validation failed',
      });
    },
  });

  const invoices = invoicesQuery.data?.data || [];
  const patientSummaries = patientSummaryQuery.data || [];
  const activePatientSummaries = patientSummaries.filter((r) => r.status !== 'cancelled');

  return (
    <div className="space-y-5">
      <ModuleHeader
        badge="Revenue & Ledger"
        title="Billing & Finance"
        description="Aggregate consultation, diagnostic, and pharmacy charges, issue invoices, and settle payments online or over the counter."
        icon={Receipt}
        stats={[
          { label: 'Invoices Loaded', value: invoices.length, tone: 'accent' },
          {
            label: 'Unsettled',
            value: invoices.filter((i) => ['draft', 'issued', 'partially_paid'].includes(i.status)).length,
          },
        ]}
        actions={
          permissions.canCreateInvoice && (
            <Button
              onClick={() => {
                setInvPatientId('');
                setInvPatient(null);
                setVisitDate(todayYYYYMMDD());
                setDiscountAmount('0');
                setTaxAmount('0');
                setLineItems([
                  {
                    charge_type: 'consultation',
                    description: 'OPD Consultation',
                    quantity: 1,
                    unit_price: 500,
                  },
                ]);
                setCreateOpen(true);
              }}
            >
              <Plus className="h-4 w-4" weight="bold" />
              Create Invoice
            </Button>
          )
        }
      />

      {/* Filters */}
      <SpotlightCard surface="glass" className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
        <Field label="Patient (also loads billing summary)">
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
        <Field label="Invoice Status">
          <Select
            value={filterStatus}
            onChange={(e) => {
              setFilterStatus(e.target.value as InvoiceStatus | '');
              setPage(1);
            }}
          >
            <option value="">All Statuses</option>
            {INVOICE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {formatStatusLabel(s)}
              </option>
            ))}
          </Select>
        </Field>
      </SpotlightCard>

      {/* Patient Billing Summary Banner */}
      {filterPatientId && patientSummaries.length > 0 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <SpotlightCard interactive className="p-4">
            <span className="text-xs text-[var(--text-muted)]">Patient Total Billed</span>
            <p className="mt-1 font-mono fluid-kpi font-semibold tabular-nums">
              {formatINR(activePatientSummaries.reduce((s, r) => s + Number(r.total || 0), 0))}
            </p>
          </SpotlightCard>
          <SpotlightCard interactive className="p-4">
            <span className="text-xs text-[var(--text-muted)]">Total Collected</span>
            <p className="mt-1 font-mono fluid-kpi font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
              {formatINR(patientSummaries.reduce((s, r) => s + Number(r.amount_paid || 0), 0))}
            </p>
          </SpotlightCard>
          <SpotlightCard interactive className="p-4">
            <span className="text-xs text-[var(--text-muted)]">Outstanding Balance</span>
            <p className="mt-1 font-mono fluid-kpi font-semibold text-rose-700 dark:text-rose-400 tabular-nums">
              {formatINR(activePatientSummaries.reduce((s, r) => s + Number(r.balance_due || 0), 0))}
            </p>
          </SpotlightCard>
        </div>
      )}

      {/* Invoices Table */}
      {invoicesQuery.isLoading ? (
        <TableSkeleton rows={6} cols={6} />
      ) : invoicesQuery.isError ? (
        <ErrorBanner error={invoicesQuery.error} onRetry={() => invoicesQuery.refetch()} />
      ) : invoices.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title="No invoices found"
          description="Create an invoice to bill consultations, lab panels, and dispensed medications."
        />
      ) : (
        <SpotlightCard className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/75 text-xs font-medium text-[var(--text-secondary)]">
                  <th className="px-4 py-2.5">Patient</th>
                  <th className="px-4 py-2.5">Visit Date</th>
                  <th className="px-4 py-2.5">Items</th>
                  <th className="px-4 py-2.5 text-right">Total</th>
                  <th className="px-4 py-2.5 text-right">Paid</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {invoices.map((inv) => {
                  const paid = (inv.payments || []).reduce((s, p) => s + Number(p.amount || 0), 0);
                  const total =
                    inv.total_amount ??
                    (inv.line_items || []).reduce((s, li) => s + Number(li.line_total || 0), 0) -
                      Number(inv.discount_amount || 0) +
                      Number(inv.tax_amount || 0);
                  return (
                    <tr key={inv.id} className="hover:bg-[var(--bg-hover)]">
                      <td className="px-4 py-3">
                        <div className="font-medium text-[var(--text-primary)]">
                          {fullPatientName(inv.patient)}
                        </div>
                        <div className="font-mono text-xs text-[var(--text-muted)]">
                          {inv.patient?.uhid}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--text-secondary)] tabular-nums">
                        {formatDate(inv.visit_date)}
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--text-secondary)] tabular-nums">
                        {(inv.line_items || []).length} line(s)
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                        {formatINR(total)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {formatINR(paid)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={statusTone(inv.status)}>
                          {formatStatusLabel(inv.status)}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setSelectedInvoiceId(inv.id)}
                        >
                          Manage
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination pagination={invoicesQuery.data?.pagination} onPageChange={setPage} />
        </SpotlightCard>
      )}

      {/* Create Invoice Drawer */}
      <Drawer
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        widthClass="max-w-2xl"
        title="Create Draft Invoice"
        subtitle="Add initial charges or pull unbilled consultations, labs, and dispenses."
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            <span className="font-mono text-sm font-semibold tabular-nums">
              Net Total: {formatINR(netDraft)}
            </span>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button
                disabled={netDraft < 0 || !invPatientId}
                loading={createInvoiceMutation.isPending}
                onClick={() => createInvoiceMutation.mutate()}
              >
                Create Draft Invoice
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-5">
          <Field label="Patient" required>
            <PatientSelect
              value={invPatientId}
              selectedPatient={invPatient}
              onChange={(id, p) => {
                setInvPatientId(id);
                setInvPatient(p);
              }}
            />
          </Field>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="Visit Date" required>
              <Input
                type="date"
                value={visitDate}
                onChange={(e) => setVisitDate(e.target.value)}
              />
            </Field>
            <Field label="Discount (INR)">
              <Input
                type="number"
                min={0}
                step="0.01"
                value={discountAmount}
                onChange={(e) => setDiscountAmount(e.target.value)}
                className="font-mono"
              />
            </Field>
            <Field label="Tax (INR)">
              <Input
                type="number"
                min={0}
                step="0.01"
                value={taxAmount}
                onChange={(e) => setTaxAmount(e.target.value)}
                className="font-mono"
              />
            </Field>
          </div>

          {invPatientId && (unbilledForCreateQuery.data || []).length > 0 && (
            <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
              <p className="mb-2 text-xs font-semibold text-[var(--text-secondary)]">
                Import Unbilled Services for Patient
              </p>
              <div className="space-y-1.5">
                {unbilledForCreateQuery.data!.map((cand) => {
                  const alreadyAdded = lineItems.some((li) => li.source_id === cand.source_id);
                  return (
                    <div
                      key={cand.source_id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
                    >
                      <span>
                        <strong className="capitalize">[{cand.charge_type}]</strong>{' '}
                        {cand.description}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold tabular-nums">
                          {formatINR(cand.unit_price)}
                        </span>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={alreadyAdded}
                          onClick={() => setLineItems((prev) => [...prev, cand])}
                        >
                          {alreadyAdded ? 'Added' : '+ Include'}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                Initial Line Items ({lineItems.length})
              </span>
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  setLineItems((prev) => [
                    ...prev,
                    { charge_type: 'misc', description: '', quantity: 1, unit_price: 0 },
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" weight="bold" />
                Add Line
              </Button>
            </div>

            {lineItems.map((li, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 sm:grid-cols-12 sm:items-center"
              >
                <div className="sm:col-span-3">
                  <Select
                    value={li.charge_type}
                    onChange={(e) =>
                      setLineItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, charge_type: e.target.value as ChargeType } : row
                        )
                      )
                    }
                  >
                    <option value="consultation">Consultation</option>
                    <option value="lab">Lab</option>
                    <option value="pharmacy">Pharmacy</option>
                    <option value="procedure">Procedure</option>
                    <option value="misc">Misc</option>
                  </Select>
                </div>
                <div className="sm:col-span-4">
                  <Input
                    value={li.description}
                    onChange={(e) =>
                      setLineItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, description: e.target.value } : row
                        )
                      )
                    }
                    placeholder="Description"
                  />
                </div>
                <div className="sm:col-span-2">
                  <Input
                    type="number"
                    min={1}
                    value={li.quantity}
                    onChange={(e) =>
                      setLineItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, quantity: Math.max(1, Number(e.target.value) || 1) } : row
                        )
                      )
                    }
                    className="font-mono text-xs"
                  />
                </div>
                <div className="flex items-center gap-1.5 sm:col-span-3">
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    value={li.unit_price}
                    onChange={(e) =>
                      setLineItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, unit_price: Number(e.target.value) || 0 } : row
                        )
                      )
                    }
                    className="font-mono text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setLineItems((prev) => prev.filter((_, i) => i !== idx))}
                    className="rounded p-1 text-rose-600 hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash className="h-3.5 w-3.5" weight="regular" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {netDraft < 0 && (
            <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
              Discount cannot exceed subtotal plus tax.
            </div>
          )}
        </div>
      </Drawer>

      <InvoiceDetailDrawer
        open={Boolean(selectedInvoiceId)}
        onClose={() => setSelectedInvoiceId(null)}
        invoiceId={selectedInvoiceId}
      />
    </div>
  );
}
