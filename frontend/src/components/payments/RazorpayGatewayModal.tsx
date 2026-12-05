import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Bank,
  CheckCircle,
  CreditCard,
  DeviceMobile,
  LockKey,
  QrCode,
  ShieldCheck,
  Sparkle,
  Wallet,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { financeService } from '@/services/hims';
import { DEFAULT_STAFF_UUID } from '@/context/RoleContext';
import { useToast } from '@/context/ToastContext';
import { formatINR } from '@/lib/format';
import { PaymentMethod } from '@/types/hims';
import { Button } from '@/components/ui/Button';

export interface RazorpayGatewayTarget {
  invoiceId: string;
  patientId: string;
  patientName: string;
  patientUhid?: string;
  patientPhone?: string;
  visitDate: string;
  balanceDue: number;
  totalAmount: number;
}

interface RazorpayGatewayModalProps {
  open: boolean;
  target: RazorpayGatewayTarget | null;
  onClose: () => void;
  onSuccess?: () => void;
}

type GatewayMethod = 'upi' | 'card' | 'netbanking' | 'wallet';

const BANKS = ['HDFC Bank', 'ICICI Bank', 'State Bank of India', 'Axis Bank'];
const WALLETS = ['PhonePe Wallet', 'Amazon Pay', 'Paytm Postpaid'];

function generateRazorpayRef(prefix: string): string {
  const token = Math.random().toString(36).slice(2, 10).toUpperCase();
  return `pay_RZP_${prefix}_${token}`;
}

export function RazorpayGatewayModal({
  open,
  target,
  onClose,
  onSuccess,
}: RazorpayGatewayModalProps) {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const [tab, setTab] = useState<GatewayMethod>('upi');
  const [amountInput, setAmountInput] = useState('');
  const [upiId, setUpiId] = useState('patient@okicici');
  const [cardNumber, setCardNumber] = useState('4111 1111 1111 1111');
  const [cardExpiry, setCardExpiry] = useState('12/29');
  const [cardCvv, setCardCvv] = useState('123');
  const [cardHolder, setCardHolder] = useState('');
  const [selectedBank, setSelectedBank] = useState(BANKS[0]);
  const [selectedWallet, setSelectedWallet] = useState(WALLETS[0]);
  const [simulateDecline, setSimulateDecline] = useState(false);

  const [stage, setStage] = useState<'select' | 'processing' | 'success'>('select');
  const [receiptRef, setReceiptRef] = useState('');
  const [paidAmount, setPaidAmount] = useState(0);
  const [gatewayError, setGatewayError] = useState<string | null>(null);

  useEffect(() => {
    if (open && target) {
      setStage('select');
      setTab('upi');
      setAmountInput(target.balanceDue.toFixed(2));
      setCardHolder(target.patientName);
      setSimulateDecline(false);
      setGatewayError(null);
      setReceiptRef('');
      setPaidAmount(0);
    }
  }, [open, target]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && stage !== 'processing') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, stage, onClose]);

  const paymentMutation = useMutation({
    mutationFn: async () => {
      if (!target) throw new Error('No invoice selected');
      const parsedAmount = Number(amountInput);
      if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
        throw new Error('Enter a valid amount greater than ₹0.');
      }
      if (parsedAmount > target.balanceDue + 0.01) {
        throw new Error(`Amount cannot exceed balance due (${formatINR(target.balanceDue)}).`);
      }

      if (tab === 'upi' && !upiId.includes('@')) {
        throw new Error('Enter a valid UPI ID (e.g. name@okicici).');
      }
      if (tab === 'card' && cardNumber.replace(/\s+/g, '').length < 12) {
        throw new Error('Enter a valid 16-digit test card number.');
      }

      setStage('processing');
      await new Promise((r) => window.setTimeout(r, 950));

      if (simulateDecline) {
        throw new Error('Bank Authorization Declined (Test Simulation). Disable simulate decline to succeed.');
      }

      const methodTag =
        tab === 'card'
          ? 'CARD'
          : tab === 'netbanking'
            ? `NB_${selectedBank.replace(/\s+/g, '').slice(0, 4).toUpperCase()}`
            : tab === 'wallet'
              ? `WLT_${selectedWallet.replace(/\s+/g, '').slice(0, 4).toUpperCase()}`
              : 'UPI';
      const refNo = generateRazorpayRef(methodTag);
      const apiMethod: PaymentMethod = tab === 'card' ? 'card' : 'upi';

      await financeService.addPayment(target.invoiceId, {
        amount: Number(parsedAmount.toFixed(2)),
        method: apiMethod,
        reference_no: refNo,
        collected_by: DEFAULT_STAFF_UUID,
      });

      return { refNo, amount: Number(parsedAmount.toFixed(2)) };
    },
    onSuccess: (res) => {
      setReceiptRef(res.refNo);
      setPaidAmount(res.amount);
      setStage('success');
      if (target) {
        queryClient.invalidateQueries({ queryKey: ['finance-invoice-detail', target.invoiceId] });
        queryClient.invalidateQueries({ queryKey: ['finance-invoice', target.invoiceId] });
        queryClient.invalidateQueries({ queryKey: ['finance-invoices'] });
        queryClient.invalidateQueries({ queryKey: ['overview-invoices'] });
        queryClient.invalidateQueries({ queryKey: ['patient-billing-summary', target.patientId] });
        queryClient.invalidateQueries({ queryKey: ['portal-billing', target.patientId] });
        queryClient.invalidateQueries({ queryKey: ['portal-billing-invoices', target.patientId] });
      }
      pushToast({
        type: 'success',
        title: `Payment of ${formatINR(res.amount)} received`,
        description: `Razorpay Reference: ${res.refNo}`,
      });
      onSuccess?.();
    },
    onError: (err) => {
      setStage('select');
      setGatewayError(err instanceof Error ? err.message : 'Payment authorization failed.');
    },
  });

  if (!open || !target) return null;

  const methods: Array<{ id: GatewayMethod; label: string; icon: typeof QrCode }> = [
    { id: 'upi', label: 'UPI / QR', icon: QrCode },
    { id: 'card', label: 'Card', icon: CreditCard },
    { id: 'netbanking', label: 'Netbanking', icon: Bank },
    { id: 'wallet', label: 'Wallet', icon: Wallet },
  ];

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-xs"
        onClick={stage !== 'processing' ? onClose : undefined}
        aria-hidden="true"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Razorpay Demo Payment Gateway"
        className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-slate-800/30 bg-[var(--bg-surface)] shadow-2xl"
      >
        {/* Razorpay Branded Merchant Banner */}
        <div className="relative bg-gradient-to-br from-[#072654] via-[#0c3572] to-[#134696] px-5 py-4 text-white">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 border border-white/20 text-sky-200 font-bold text-sm">
                R
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-semibold tracking-tight">Klinik Hospital Care</span>
                  <span className="inline-flex items-center gap-0.5 rounded bg-sky-400/20 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-sky-200">
                    Test Gateway
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-sky-100/80">
                  {target.patientName}
                  {target.patientUhid ? ` · ${target.patientUhid}` : ''} · {target.visitDate}
                </p>
              </div>
            </div>

            {stage !== 'processing' && (
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1 text-white/75 hover:bg-white/10 hover:text-white cursor-pointer"
                aria-label="Close payment gateway"
              >
                <X className="h-4 w-4" weight="bold" />
              </button>
            )}
          </div>

          <div className="mt-4 flex items-end justify-between rounded-xl bg-white/10 px-3.5 py-2.5 backdrop-blur-xs">
            <div>
              <p className="text-[10px] uppercase tracking-wider text-sky-100/75">
                Payable Amount (INR)
              </p>
              <p className="font-mono text-xl font-bold tabular-nums text-white">
                {formatINR(Number(amountInput) || target.balanceDue)}
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-[10px] text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" weight="fill" />
              Razorpay Secured
            </span>
          </div>
        </div>

        {/* Gateway Body */}
        {stage === 'processing' ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <div className="h-11 w-11 animate-spin rounded-full border-[3px] border-[#2b84ea]/25 border-t-[#2b84ea]" />
            <p className="mt-4 text-sm font-semibold text-[var(--text-primary)]">
              Authorizing Test Payment…
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Confirming settlement with issuing payment rail
            </p>
          </div>
        ) : stage === 'success' ? (
          <div className="px-6 py-8 text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-500">
              <CheckCircle className="h-8 w-8" weight="fill" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-[var(--text-primary)]">
                Payment Successful
              </h3>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Invoice balance updated immediately.
              </p>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-xs space-y-1.5 text-left">
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">Amount Paid</span>
                <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                  {formatINR(paidAmount)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">Razorpay Ref ID</span>
                <span className="font-mono text-[var(--text-primary)]">{receiptRef}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">Payment Rail</span>
                <span className="capitalize text-[var(--text-primary)]">{tab}</span>
              </div>
            </div>

            <Button className="w-full" onClick={onClose}>
              Done & Return to Portal
            </Button>
          </div>
        ) : (
          <div className="p-5 space-y-4">
            {/* Editable Payable Amount */}
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2">
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                Payment Amount (₹)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min="1"
                  max={target.balanceDue}
                  step="0.01"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="h-7 w-28 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 text-right font-mono text-xs font-semibold text-[var(--text-primary)] focus:border-[#2b84ea] focus:outline-none"
                />
                {Number(amountInput) !== target.balanceDue && (
                  <button
                    type="button"
                    onClick={() => setAmountInput(target.balanceDue.toFixed(2))}
                    className="text-[11px] font-medium text-[#2b84ea] hover:underline cursor-pointer"
                  >
                    Full
                  </button>
                )}
              </div>
            </div>

            {/* Method Selector Pills */}
            <div className="grid grid-cols-4 gap-1.5 rounded-xl bg-[var(--bg-subtle)] p-1">
              {methods.map((m) => {
                const Icon = m.icon;
                const active = tab === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setTab(m.id);
                      setGatewayError(null);
                    }}
                    className={`flex flex-col items-center gap-1 rounded-lg py-2 text-[11px] font-medium transition-all cursor-pointer ${
                      active
                        ? 'bg-[var(--bg-surface)] text-[#2b84ea] shadow-xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon className="h-4 w-4" weight={active ? 'fill' : 'regular'} />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Method Detail Form */}
            {tab === 'upi' && (
              <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 p-3.5">
                <div className="flex items-center gap-3">
                  {/* Stylized crisp vector QR badge for test checkout preview */}
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white p-1.5 text-slate-900">
                    <QrCode className="h-12 w-12" weight="fill" />
                  </div>
                  <div className="space-y-1 text-xs">
                    <p className="font-semibold text-[var(--text-primary)]">
                      Instant UPI / QR Payment
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      Tap a UPI app or verify any test VPA below.
                    </p>
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {['GPay', 'PhonePe', 'Paytm'].map((app) => (
                        <button
                          key={app}
                          type="button"
                          onClick={() => setUpiId(`patient@${app.toLowerCase()}`)}
                          className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-medium hover:border-[#2b84ea] cursor-pointer"
                        >
                          <DeviceMobile className="h-3 w-3 text-[#2b84ea]" />
                          {app}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                    UPI ID / VPA
                  </label>
                  <input
                    type="text"
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    placeholder="success@razorpay"
                    className="h-9 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 font-mono text-xs text-[var(--text-primary)] focus:border-[#2b84ea] focus:outline-none"
                  />
                </div>
              </div>
            )}

            {tab === 'card' && (
              <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Credit / Debit Card
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setCardNumber('4111 1111 1111 1111');
                      setCardExpiry('12/29');
                      setCardCvv('123');
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2b84ea] hover:underline cursor-pointer"
                  >
                    <Sparkle className="h-3 w-3" weight="fill" />
                    Test Visa Card
                  </button>
                </div>

                <input
                  type="text"
                  value={cardNumber}
                  onChange={(e) => setCardNumber(e.target.value)}
                  placeholder="4111 1111 1111 1111"
                  className="h-9 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 font-mono text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={cardExpiry}
                    onChange={(e) => setCardExpiry(e.target.value)}
                    placeholder="MM/YY"
                    className="h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 font-mono text-xs"
                  />
                  <input
                    type="password"
                    value={cardCvv}
                    onChange={(e) => setCardCvv(e.target.value)}
                    placeholder="CVV"
                    className="h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 font-mono text-xs"
                  />
                </div>
                <input
                  type="text"
                  value={cardHolder}
                  onChange={(e) => setCardHolder(e.target.value)}
                  placeholder="Cardholder Name"
                  className="h-9 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs"
                />
              </div>
            )}

            {tab === 'netbanking' && (
              <div className="grid grid-cols-2 gap-2">
                {BANKS.map((bank) => (
                  <button
                    key={bank}
                    type="button"
                    onClick={() => setSelectedBank(bank)}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-medium transition-colors cursor-pointer ${
                      selectedBank === bank
                        ? 'border-[#2b84ea] bg-sky-500/10 text-[#2b84ea]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <Bank className="h-4 w-4 shrink-0" weight="duotone" />
                    <span className="truncate">{bank}</span>
                  </button>
                ))}
              </div>
            )}

            {tab === 'wallet' && (
              <div className="space-y-2">
                {WALLETS.map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setSelectedWallet(w)}
                    className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs font-medium transition-colors cursor-pointer ${
                      selectedWallet === w
                        ? 'border-[#2b84ea] bg-sky-500/10 text-[#2b84ea]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <span>{w}</span>
                    <Wallet className="h-4 w-4" weight="duotone" />
                  </button>
                ))}
              </div>
            )}

            {/* QA Failure Simulation Option */}
            <label className="flex items-center justify-between rounded-lg border border-dashed border-[var(--border-subtle)] px-3 py-2 text-[11px] text-[var(--text-muted)] cursor-pointer">
              <span>Simulate bank failure (QA check)</span>
              <input
                type="checkbox"
                checked={simulateDecline}
                onChange={(e) => setSimulateDecline(e.target.checked)}
                className="rounded accent-[#2b84ea]"
              />
            </label>

            {gatewayError && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                <WarningCircle className="mt-0.5 h-4 w-4 shrink-0" weight="fill" />
                <span>{gatewayError}</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => paymentMutation.mutate()}
              disabled={paymentMutation.isPending}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#2b84ea] text-sm font-semibold text-white shadow-lg shadow-sky-600/25 transition-all hover:bg-[#1e73d8] active:scale-[0.98] disabled:opacity-50 cursor-pointer"
            >
              <LockKey className="h-4 w-4" weight="fill" />
              <span>Pay {formatINR(Number(amountInput) || target.balanceDue)}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
