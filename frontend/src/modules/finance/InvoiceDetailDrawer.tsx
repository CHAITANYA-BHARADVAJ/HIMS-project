import React, { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle,
  CreditCard,
  Plus,
  Printer,
  XCircle,
} from '@phosphor-icons/react';
import { financeService } from '@/services/hims';
import { fetchUnbilledPatientCharges } from '@/lib/unbilledCharges';
import { useRole } from '@/context/RoleContext';
import { useToast } from '@/context/ToastContext';
import { ChargeType, PaymentMethod } from '@/types/hims';
import {
  formatDate,
  formatDateTime,
  formatINR,
  fullPatientName,
  isUuid,
} from '@/lib/format';
import { Badge, formatStatusLabel, statusTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ErrorBanner } from '@/components/ui/DataState';
import { Drawer } from '@/components/ui/Drawer';
import { Field, Input, Select } from '@/components/ui/FormControls';
import { RazorpayGatewayModal } from '@/components/payments/RazorpayGatewayModal';

const CHARGE_TYPES: ChargeType[] = ['consultation', 'lab', 'pharmacy', 'procedure', 'misc'];
const PAYMENT_METHODS: PaymentMethod[] = ['cash', 'card', 'upi', 'insurance', 'waiver'];

export function InvoiceDetailDrawer({
  open,
  onClose,
  invoiceId,
}: {
  open: boolean;
  onClose: () => void;
  invoiceId: string | null;
}) {
  const queryClient = useQueryClient();
  const { permissions, staffUserId } = useRole();
  const { pushToast } = useToast();
  const [razorpayOpen, setRazorpayOpen] = useState(false);

  const invoiceQuery = useQuery({
    queryKey: ['finance-invoice-detail', invoiceId],
    queryFn: async () => (await financeService.getInvoiceById(invoiceId!)).data,
    enabled: open && Boolean(invoiceId),
  });

  const invoice = invoiceQuery.data;
  const patientId = invoice?.patient_id;

  // Cross-module unbilled suggestions for this patient
  const unbilledDataQuery = useQuery({
    queryKey: ['finance-unbilled-sources', patientId],
    queryFn: () => fetchUnbilledPatientCharges(patientId!),
    enabled:
      open &&
      Boolean(patientId) &&
      Boolean(invoice && (invoice.status === 'draft' || invoice.status === 'issued')),
  });

  const [newItem, setNewItem] = useState({
    charge_type: 'consultation' as ChargeType,
    description: '',
    quantity: '1',
    unit_price: '',
  });
  const [paymentForm, setPaymentForm] = useState({
    amount: '',
    method: 'upi' as PaymentMethod,
    reference_no: '',
    collected_by: staffUserId,
  });
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [printMode, setPrintMode] = useState(false);
  const initializedInvoiceIdRef = useRef<string | null>(null);

  const summary = invoice?.summary;
  const computedSubtotal = (invoice?.line_items || []).reduce(
    (s, it) => s + Number(it.line_total || it.quantity * it.unit_price),
    0
  );
  const netTotal =
    summary?.total ??
    computedSubtotal - Number(invoice?.discount_amount || 0) + Number(invoice?.tax_amount || 0);
  const amountPaid =
    summary?.amount_paid ??
    (invoice?.payments || []).reduce((s, p) => s + Number(p.amount || 0), 0);
  const balanceDue =
    invoice?.status === 'cancelled' ? 0 : summary?.balance_due ?? netTotal - amountPaid;

  useEffect(() => {
    if (!open) {
      initializedInvoiceIdRef.current = null;
      return;
    }
    if (invoice && initializedInvoiceIdRef.current !== invoice.id) {
      initializedInvoiceIdRef.current = invoice.id;
      setPaymentForm((prev) => ({
        ...prev,
        amount: balanceDue > 0 ? balanceDue.toFixed(2) : '',
        collected_by: staffUserId,
      }));
      setPrintMode(false);
    }
  }, [open, invoice, balanceDue, staffUserId]);

  useEffect(() => {
    setPaymentForm((prev) => ({ ...prev, collected_by: staffUserId }));
  }, [staffUserId]);

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['finance-invoice-detail', invoiceId] });
    queryClient.invalidateQueries({ queryKey: ['finance-invoices'] });
    queryClient.invalidateQueries({ queryKey: ['overview-invoices'] });
    queryClient.invalidateQueries({ queryKey: ['finance-unbilled-sources', patientId] });
    queryClient.invalidateQueries({ queryKey: ['patient-billing-summary', patientId] });
  };

  const addItemMutation = useMutation({
    mutationFn: (items: Array<{
      charge_type: ChargeType;
      description: string;
      source_id?: string | null;
      quantity: number;
      unit_price: number;
    }>) => financeService.addLineItems(invoice!.id, items),
    onSuccess: () => {
      invalidateAll();
      setNewItem({ charge_type: 'consultation', description: '', quantity: '1', unit_price: '' });
      pushToast({ type: 'success', title: 'Line item(s) added & total recalculated' });
    },
    onError: (err) => {
      pushToast({
        type: 'error',
        title: 'Could not add line item',
        description: err instanceof Error ? err.message : 'Validation failed',
      });
    },
  });

  const issueMutation = useMutation({
    mutationFn: () => financeService.issueInvoice(invoice!.id),
    onSuccess: () => {
      invalidateAll();
      pushToast({ type: 'success', title: 'Invoice issued' });
    },
    onError: (err) => {
      pushToast({
        type: 'error',
        title: 'Failed to issue invoice',
        description: err instanceof Error ? err.message : 'Request failed',
      });
    },
  });

  const cancelMutation = useMutation({
    mutationFn: () => financeService.cancelInvoice(invoice!.id),
    onSuccess: () => {
      invalidateAll();
      setConfirmCancel(false);
      pushToast({ type: 'info', title: 'Invoice cancelled' });
    },
    onError: (err) => {
      pushToast({
        type: 'error',
        title: 'Failed to cancel invoice',
        description: err instanceof Error ? err.message : 'Request failed',
      });
    },
  });

  const paymentMutation = useMutation({
    mutationFn: async () => {
      const amount = Number(paymentForm.amount);
      if (Number.isNaN(amount) || amount < 0.01) {
        throw new Error('Payment amount must be at least ₹0.01');
      }
      if (!isUuid(paymentForm.collected_by)) {
        throw new Error('Collected By must be a valid staff UUID');
      }
      return financeService.addPayment(invoice!.id, {
        amount,
        method: paymentForm.method,
        reference_no: paymentForm.reference_no.trim() || null,
        collected_by: paymentForm.collected_by.trim(),
      });
    },
    onSuccess: (res) => {
      const paidNow = Number(res.data?.amount || paymentForm.amount || 0);
      const nextRemaining = Math.max(0, balanceDue - paidNow);
      invalidateAll();
      setPaymentForm((prev) => ({
        ...prev,
        amount: nextRemaining > 0 ? nextRemaining.toFixed(2) : '',
        reference_no: '',
      }));
      pushToast({
        type: 'success',
        title: 'Payment recorded',
        description: 'Invoice balance and status updated.',
      });
    },
    onError: (err) => {
      pushToast({
        type: 'error',
        title: 'Payment failed',
        description: err instanceof Error ? err.message : 'Validation failed',
      });
    },
  });

  const isLocked = invoice?.status === 'cancelled' || invoice?.status === 'paid';
  const canModifyItems =
    permissions.canCreateInvoice &&
    Boolean(invoice && (invoice.status === 'draft' || invoice.status === 'issued'));
  const canTakePayment =
    permissions.canRecordPayment &&
    Boolean(invoice && (invoice.status === 'issued' || invoice.status === 'partially_paid'));

  const handleManualAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Number(newItem.quantity);
    const price = Number(newItem.unit_price);
    if (!newItem.description.trim()) {
      pushToast({ type: 'error', title: 'Item description is required' });
      return;
    }
    if (!Number.isInteger(qty) || qty < 1) {
      pushToast({ type: 'error', title: 'Quantity must be >= 1' });
      return;
    }
    if (Number.isNaN(price) || price < 0) {
      pushToast({ type: 'error', title: 'Unit price must be >= 0' });
      return;
    }
    addItemMutation.mutate([
      {
        charge_type: newItem.charge_type,
        description: newItem.description.trim(),
        quantity: qty,
        unit_price: price,
      },
    ]);
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      widthClass="max-w-3xl"
      printable={printMode}
      title={invoice ? `Invoice · ${fullPatientName(invoice.patient)}` : 'Invoice Details'}
      subtitle={
        invoice
          ? `${invoice.patient?.uhid || ''} · Visit Date ${formatDate(invoice.visit_date)}`
          : undefined
      }
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={!invoice}
              onClick={() => setPrintMode((v) => !v)}
            >
              <Printer className="h-3.5 w-3.5" weight="bold" />
              {printMode ? 'Back to Billing Desk' : 'Printable Invoice / Receipt'}
            </Button>
            {invoice &&
              permissions.canCreateInvoice &&
              invoice.status === 'draft' && (
                <Button
                  size="sm"
                  loading={issueMutation.isPending}
                  onClick={() => issueMutation.mutate()}
                >
                  <CheckCircle className="h-3.5 w-3.5" weight="bold" />
                  Issue Invoice
                </Button>
              )}
            {invoice &&
              permissions.canCreateInvoice &&
              !isLocked && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmCancel(true)}
                  className="text-rose-600 dark:text-rose-400"
                >
                  <XCircle className="h-3.5 w-3.5" weight="bold" />
                  Cancel Invoice
                </Button>
              )}
          </div>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>
      }
    >
      {invoiceQuery.isLoading ? (
        <div className="space-y-3">
          <div className="h-20 animate-pulse rounded bg-[var(--bg-subtle)]" />
          <div className="h-44 animate-pulse rounded bg-[var(--bg-subtle)]" />
        </div>
      ) : invoiceQuery.isError || !invoice ? (
        <ErrorBanner
          title="Unable to load invoice"
          error={invoiceQuery.error || 'Invoice not found'}
          onRetry={() => invoiceQuery.refetch()}
        />
      ) : printMode ? (
        <div className="print-sheet space-y-5 rounded-lg border border-[var(--border-subtle)] bg-white p-6 text-zinc-900">
          <div className="flex items-start justify-between border-b border-zinc-200 pb-4">
            <div>
              <h2 className="text-lg font-bold tracking-tight">HIMS Hospital Bill & Receipt</h2>
              <p className="font-mono text-xs text-zinc-500">Invoice #{invoice.id.slice(0, 12)}</p>
            </div>
            <Button size="sm" className="no-print" onClick={() => window.print()}>
              <Printer className="h-3.5 w-3.5" weight="bold" />
              Print / Save PDF
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-3 rounded-md bg-zinc-50 p-3 text-xs">
            <div>
              <span className="text-zinc-500">Patient:</span>{' '}
              <strong>{fullPatientName(invoice.patient)}</strong>
            </div>
            <div>
              <span className="text-zinc-500">UHID:</span>{' '}
              <strong className="font-mono">{invoice.patient?.uhid}</strong>
            </div>
            <div>
              <span className="text-zinc-500">Visit Date:</span>{' '}
              <strong>{formatDate(invoice.visit_date)}</strong>
            </div>
            <div>
              <span className="text-zinc-500">Status:</span>{' '}
              <strong>{formatStatusLabel(invoice.status)}</strong>
            </div>
          </div>

          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-300 text-zinc-600">
                <th className="py-2 pr-3">Category</th>
                <th className="py-2 pr-3">Description</th>
                <th className="py-2 pr-3 text-right">Qty</th>
                <th className="py-2 pr-3 text-right">Unit Price</th>
                <th className="py-2 text-right">Line Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {(invoice.line_items || []).map((li) => (
                <tr key={li.id}>
                  <td className="py-2 pr-3 capitalize">{li.charge_type || 'misc'}</td>
                  <td className="py-2 pr-3 font-medium">{li.description}</td>
                  <td className="py-2 pr-3 text-right font-mono tabular-nums">{li.quantity}</td>
                  <td className="py-2 pr-3 text-right font-mono tabular-nums">
                    {formatINR(li.unit_price)}
                  </td>
                  <td className="py-2 text-right font-mono font-semibold tabular-nums">
                    {formatINR(li.line_total)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="ml-auto max-w-xs space-y-1.5 border-t border-zinc-200 pt-3 text-xs">
            <div className="flex justify-between">
              <span className="text-zinc-600">Subtotal</span>
              <span className="font-mono tabular-nums">{formatINR(computedSubtotal)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-600">Discount</span>
              <span className="font-mono tabular-nums">-{formatINR(invoice.discount_amount)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-600">Tax</span>
              <span className="font-mono tabular-nums">+{formatINR(invoice.tax_amount)}</span>
            </div>
            <div className="flex justify-between border-t border-zinc-200 pt-1.5 text-sm font-bold">
              <span>Total</span>
              <span className="font-mono tabular-nums">{formatINR(netTotal)}</span>
            </div>
            <div className="flex justify-between text-emerald-700">
              <span>Amount Paid</span>
              <span className="font-mono tabular-nums">{formatINR(amountPaid)}</span>
            </div>
            <div className="flex justify-between font-bold">
              <span>Balance Due</span>
              <span className="font-mono tabular-nums">{formatINR(balanceDue)}</span>
            </div>
          </div>

          {(invoice.payments || []).length > 0 && (
            <div className="border-t border-zinc-200 pt-3">
              <h4 className="mb-2 text-xs font-semibold text-zinc-700">Payment Transactions</h4>
              <div className="space-y-1 text-xs">
                {invoice.payments!.map((py) => (
                  <div key={py.id} className="flex justify-between font-mono">
                    <span>
                      {formatDateTime(py.paid_at)} · {py.method?.toUpperCase()}{' '}
                      {py.reference_no ? `(${py.reference_no})` : ''}
                    </span>
                    <span>{formatINR(py.amount)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Status Summary Strip */}
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
            <div className="mb-3 flex items-center justify-between">
              <Badge tone={statusTone(invoice.status)}>{formatStatusLabel(invoice.status)}</Badge>
              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                ID: {invoice.id.slice(0, 12)}...
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-5">
              <div>
                <span className="text-[var(--text-muted)]">Subtotal</span>
                <p className="mt-0.5 font-mono font-semibold tabular-nums">
                  {formatINR(computedSubtotal)}
                </p>
              </div>
              <div>
                <span className="text-[var(--text-muted)]">Discount / Tax</span>
                <p className="mt-0.5 font-mono tabular-nums">
                  -{formatINR(invoice.discount_amount)} / +{formatINR(invoice.tax_amount)}
                </p>
              </div>
              <div>
                <span className="text-[var(--text-muted)]">Net Total</span>
                <p className="mt-0.5 font-mono font-semibold tabular-nums">{formatINR(netTotal)}</p>
              </div>
              <div>
                <span className="text-[var(--text-muted)]">Paid</span>
                <p className="mt-0.5 font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {formatINR(amountPaid)}
                </p>
              </div>
              <div>
                <span className="text-[var(--text-muted)]">Balance Due</span>
                <p
                  className={`mt-0.5 font-mono font-bold tabular-nums ${
                    balanceDue > 0 ? 'text-rose-700 dark:text-rose-400' : ''
                  }`}
                >
                  {formatINR(balanceDue)}
                </p>
              </div>
            </div>
          </div>

          {/* Line Items */}
          <section className="space-y-3">
            <h3 className="text-sm font-semibold">Line Items ({(invoice.line_items || []).length})</h3>

            {(invoice.line_items || []).length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                No charges attached yet. Add a line item or import unbilled services below.
              </p>
            ) : (
              <div className="overflow-hidden rounded-md border border-[var(--border-subtle)]">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2">Description</th>
                      <th className="px-3 py-2 text-right">Qty</th>
                      <th className="px-3 py-2 text-right">Unit Price</th>
                      <th className="px-3 py-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {invoice.line_items!.map((li) => (
                      <tr key={li.id}>
                        <td className="px-3 py-2.5 capitalize">{li.charge_type || 'misc'}</td>
                        <td className="px-3 py-2.5 font-medium text-[var(--text-primary)]">
                          {li.description}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {li.quantity}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {formatINR(li.unit_price)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums">
                          {formatINR(li.line_total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Import unbilled cross-module charges */}
            {canModifyItems && (unbilledDataQuery.data || []).length > 0 && (
              <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                <p className="mb-2 text-xs font-semibold text-[var(--text-secondary)]">
                  Unbilled Patient Services Detected ({unbilledDataQuery.data!.length})
                </p>
                <div className="space-y-1.5">
                  {unbilledDataQuery.data!.map((cand) => (
                    <div
                      key={cand.source_id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-medium capitalize">[{cand.charge_type}]</span>{' '}
                        {cand.description}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold tabular-nums">
                          {formatINR(cand.unit_price)}
                        </span>
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={addItemMutation.isPending}
                          onClick={() => addItemMutation.mutate([cand])}
                        >
                          <Plus className="h-3 w-3" weight="bold" />
                          Attach
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Manual Add Line Item */}
            {canModifyItems && (
              <form
                onSubmit={handleManualAddItem}
                className="grid grid-cols-1 gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 sm:grid-cols-12 sm:items-end"
              >
                <Field label="Type" className="sm:col-span-3">
                  <Select
                    value={newItem.charge_type}
                    onChange={(e) =>
                      setNewItem({ ...newItem, charge_type: e.target.value as ChargeType })
                    }
                  >
                    {CHARGE_TYPES.map((ct) => (
                      <option key={ct} value={ct}>
                        {formatStatusLabel(ct)}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Description" className="sm:col-span-4">
                  <Input
                    value={newItem.description}
                    onChange={(e) => setNewItem({ ...newItem, description: e.target.value })}
                    placeholder="Charge description"
                  />
                </Field>
                <Field label="Qty" className="sm:col-span-2">
                  <Input
                    type="number"
                    min={1}
                    value={newItem.quantity}
                    onChange={(e) => setNewItem({ ...newItem, quantity: e.target.value })}
                    className="font-mono"
                  />
                </Field>
                <Field label="Unit Price" className="sm:col-span-2">
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    value={newItem.unit_price}
                    onChange={(e) => setNewItem({ ...newItem, unit_price: e.target.value })}
                    placeholder="500"
                    className="font-mono"
                  />
                </Field>
                <div className="sm:col-span-1">
                  <Button
                    type="submit"
                    size="sm"
                    variant="secondary"
                    loading={addItemMutation.isPending}
                    className="w-full"
                  >
                    Add
                  </Button>
                </div>
              </form>
            )}
          </section>

          {/* Payments History & Record Payment */}
          <section className="space-y-3 border-t border-[var(--border-subtle)] pt-5">
            <h3 className="text-sm font-semibold">
              Payments ({(invoice.payments || []).length})
            </h3>

            {(invoice.payments || []).length > 0 && (
              <div className="divide-y divide-[var(--border-subtle)] rounded-md border border-[var(--border-subtle)]">
                {invoice.payments!.map((py) => (
                  <div
                    key={py.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs"
                  >
                    <div>
                      <span className="font-semibold uppercase text-[var(--text-primary)]">
                        {py.method || 'payment'}
                      </span>
                      {py.reference_no && (
                        <span className="ml-2 font-mono text-[var(--text-secondary)]">
                          Ref: {py.reference_no}
                        </span>
                      )}
                      <span className="ml-2 text-[var(--text-muted)] tabular-nums">
                        {formatDateTime(py.paid_at)}
                      </span>
                    </div>
                    <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {formatINR(py.amount)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {invoice.status === 'draft' && permissions.canRecordPayment && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                <span>Draft invoices must be issued before recording payments.</span>
                {permissions.canCreateInvoice && (
                  <Button
                    size="sm"
                    loading={issueMutation.isPending}
                    onClick={() => issueMutation.mutate()}
                  >
                    <CheckCircle className="h-3.5 w-3.5" weight="bold" />
                    Issue Invoice Now
                  </Button>
                )}
              </div>
            )}

            {canTakePayment && balanceDue > 0 && (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                    <CreditCard className="h-3.5 w-3.5 text-[var(--accent)]" weight="bold" />
                    Record Payment
                  </p>
                  <button
                    type="button"
                    onClick={() => setRazorpayOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2b84ea] px-3 py-1.5 text-xs font-medium text-white shadow-xs transition-colors hover:bg-[#1e73d8] cursor-pointer"
                  >
                    <CreditCard className="h-3.5 w-3.5" weight="fill" />
                    Pay via Razorpay Demo
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field label="Amount (INR)" required>
                    <Input
                      type="number"
                      min={0.01}
                      step="0.01"
                      value={paymentForm.amount}
                      onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                      className="font-mono"
                    />
                  </Field>
                  <Field label="Method" required>
                    <Select
                      value={paymentForm.method}
                      onChange={(e) =>
                        setPaymentForm({ ...paymentForm, method: e.target.value as PaymentMethod })
                      }
                    >
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m} value={m}>
                          {m.toUpperCase()}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Reference No. (UPI / Card / Claim)">
                    <Input
                      value={paymentForm.reference_no}
                      onChange={(e) =>
                        setPaymentForm({ ...paymentForm, reference_no: e.target.value })
                      }
                      placeholder="UPI-TXN-2026..."
                      className="font-mono text-xs"
                    />
                  </Field>
                  <Field label="Collector Staff Reference" required>
                    <Input
                      value={paymentForm.collected_by}
                      onChange={(e) =>
                        setPaymentForm({ ...paymentForm, collected_by: e.target.value })
                      }
                      className="font-mono text-xs"
                    />
                  </Field>
                </div>

                {Number(paymentForm.amount) > balanceDue && (
                  <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">
                    Note: Entered amount exceeds current balance due ({formatINR(balanceDue)}).
                  </p>
                )}

                <div className="mt-3 flex justify-end">
                  <Button
                    size="sm"
                    loading={paymentMutation.isPending}
                    onClick={() => paymentMutation.mutate()}
                  >
                    Record Payment
                  </Button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      <ConfirmDialog
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        onConfirm={() => cancelMutation.mutate()}
        loading={cancelMutation.isPending}
        danger
        title="Cancel this invoice?"
        description="Cancelled invoices become read-only and cannot accept new line items or payments."
        confirmLabel="Cancel Invoice"
      />

      {invoice && (
        <RazorpayGatewayModal
          open={razorpayOpen}
          target={{
            invoiceId: invoice.id,
            patientId: invoice.patient_id,
            patientName: fullPatientName(invoice.patient),
            patientUhid: invoice.patient?.uhid,
            patientPhone: invoice.patient?.phone,
            visitDate: invoice.visit_date,
            balanceDue,
            totalAmount: netTotal,
          }}
          onClose={() => setRazorpayOpen(false)}
        />
      )}
    </Drawer>
  );
}
