import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import Modal from './Modal';
import { CLINICAL_EASE, CLINICAL_EXIT_EASE } from '../utils/motionTokens';
import { useToast } from './common/Toast';
import { useAuth } from '../context/AuthContext';
import {
  recordPayment,
  getGatewayStatus,
  getErrorMessage,
} from '../api/billApi';
import {
  DEFAULT_CASHIER_UUID,
  getPatientName,
  getPatientUhid,
  getInvoiceAmounts,
  isValidUuid,
  roundRupees,
  toPaise,
} from '../utils/invoiceHelpers';
import { launchRazorpayCheckout } from '../utils/razorpayCheckout';
import {
  CreditCard,
  Banknote,
  Smartphone,
  ShieldCheck,
  FileCheck,
  AlertCircle,
  User,
  Lock,
  Zap,
  Printer,
} from 'lucide-react';

const HIMS_PAYMENT_METHODS = [
  { id: 'razorpay', label: 'Razorpay Online', icon: Zap, desc: 'Cards, UPI, NetBanking' },
  { id: 'cash', label: 'Cash', icon: Banknote, desc: 'Counter Cash' },
  { id: 'upi', label: 'UPI (Counter)', icon: Smartphone, desc: 'Direct VPA / QR' },
  { id: 'card', label: 'POS Card', icon: CreditCard, desc: 'Swipe / Chip Terminal' },
  { id: 'insurance', label: 'Insurance / TPA', icon: ShieldCheck, desc: 'TPA Claim' },
  { id: 'waiver', label: 'Hospital Waiver', icon: FileCheck, desc: 'Approved Concession' },
];

export default function PaymentModal({ isOpen, onClose, bill, onPaymentSuccess, onPrintReceipt, portalToken = '' }) {
  const toast = useToast();
  const shouldReduceMotion = useReducedMotion();
  const { user, isPatient } = useAuth();
  const defaultCollectorId = !isPatient && user?.id ? user.id : DEFAULT_CASHIER_UUID;

  const [amount, setAmount] = useState('');
  const [selectedMethod, setSelectedMethod] = useState(isPatient ? 'razorpay' : 'cash');
  const [referenceNo, setReferenceNo] = useState('');
  const [cashierId, setCashierId] = useState(defaultCollectorId);
  const [isFullPay, setIsFullPay] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [gatewayStatus, setGatewayStatus] = useState(null);

  const amountInputRef = useRef(null);
  const prevOpenRef = useRef(false);

  const { balanceDue } = getInvoiceAmounts(bill || {});

  useEffect(() => {
    if (isOpen && !prevOpenRef.current && bill) {
      const { balanceDue: due } = getInvoiceAmounts(bill);
      setAmount(due.toFixed(2));
      setIsFullPay(true);
      setError('');
      setSelectedMethod(isPatient ? 'razorpay' : 'cash');
      setCashierId(defaultCollectorId);
      setReferenceNo(`REF-${Date.now().toString().slice(-6)}`);

      setTimeout(() => {
        amountInputRef.current?.focus();
        amountInputRef.current?.select();
      }, 100);

      getGatewayStatus()
        .then((res) => setGatewayStatus(res.gateway || res.data?.gateway || res.data || null))
        .catch(() => {});
    }
    prevOpenRef.current = isOpen;
  }, [isOpen, bill, defaultCollectorId]);

  if (!bill) return null;

  const numAmount = roundRupees(parseFloat(amount) || 0);
  const invoiceId = bill.id || bill._id;
  const patientName = getPatientName(bill.patient);
  const patientUhid = getPatientUhid(bill.patient);
  const isLiveGateway = Boolean(gatewayStatus?.isLive);
  const isServerVerified = Boolean(gatewayStatus?.serverVerified);

  const handlePayFull = () => {
    setAmount(balanceDue.toFixed(2));
    setIsFullPay(true);
    setError('');
    amountInputRef.current?.focus();
  };

  const handleCustomAmountChange = (val) => {
    setAmount(val);
    const parsed = parseFloat(val);
    setIsFullPay(!isNaN(parsed) && Math.abs(toPaise(parsed) - toPaise(balanceDue)) <= 1);
    setError('');
  };

  const handleRecordPayment = async (e) => {
    e?.preventDefault();
    if (!Number.isFinite(numAmount) || toPaise(numAmount) <= 0) {
      setError('Please enter a valid payment amount greater than ₹0.');
      return;
    }
    if (toPaise(numAmount) > toPaise(balanceDue)) {
      setError(`Payment amount cannot exceed the balance due of ₹${balanceDue.toFixed(2)}.`);
      return;
    }

    const effectiveCashierId = cashierId.trim() || defaultCollectorId;
    if (!isValidUuid(effectiveCashierId)) {
      setError('Cashier Staff ID must be a valid UUID.');
      return;
    }

    if (selectedMethod === 'razorpay' && numAmount < 1) {
      setError('Razorpay requires a minimum payment amount of ₹1.00.');
      return;
    }

    setLoading(true);
    setError('');

    if (selectedMethod === 'razorpay') {
      try {
        await launchRazorpayCheckout({
          invoiceId,
          amount: numAmount,
          patientName,
          patientPhone: bill.patient?.phone,
          patientEmail: bill.patient?.email,
          description: `Settlement for Invoice #${String(invoiceId).slice(0, 8)}`,
          notes: {
            invoiceId,
            patientUhid,
          },
          collectedBy: effectiveCashierId,
          portalToken,
          onSettled: async ({ paymentId }) => {
            toast.success(
              `Razorpay Payment of ₹${numAmount.toFixed(2)} recorded (Ref: ${paymentId}).`,
              isServerVerified ? 'Payment Verified' : 'Test Payment Recorded'
            );
            if (onPaymentSuccess) {
              await onPaymentSuccess(numAmount);
            }
            setLoading(false);
            onClose();
          },
          onError: (err) => {
            setError(getErrorMessage(err));
            setLoading(false);
          },
          onDismiss: () => {
            setLoading(false);
          },
        });
        return;
      } catch (rErr) {
        setError(getErrorMessage(rErr));
        setLoading(false);
        return;
      }
    }

    // Standard Cashier settlement (cash, upi, card, insurance, waiver)
    try {
      const payload = {
        amount: numAmount,
        method: selectedMethod,
        reference_no: referenceNo.trim() || undefined,
        collected_by: effectiveCashierId,
      };

      await recordPayment(invoiceId, payload, portalToken);
      toast.success(
        `Payment of ₹${numAmount.toFixed(2)} recorded via ${selectedMethod.toUpperCase()}.`,
        'Payment Successful'
      );

      if (onPaymentSuccess) {
        await onPaymentSuccess(numAmount);
      }
      onClose();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      closeDisabled={loading}
      title="Record Invoice Settlement (Cashier Desk)"
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleRecordPayment} className="space-y-4">
        {error && (
          <div
            role="alert"
            className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 text-red-800 text-xs rounded-xl"
          >
            <AlertCircle className="w-4 h-4 flex-shrink-0 text-red-600" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {/* Invoice Summary Card */}
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex justify-between items-start gap-3">
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-slate-950 flex items-center gap-2 truncate">
                <User className="w-4 h-4 text-slate-500 flex-shrink-0" aria-hidden="true" />
                <span className="truncate">{patientName}</span>
              </h3>
              <p className="text-xs text-slate-600 font-mono">UHID: {patientUhid}</p>
            </div>

            <div className="text-right flex-shrink-0">
              <p className="text-xs font-medium text-slate-600">Balance due</p>
              <p className="text-xl font-semibold text-slate-950 mt-0.5 font-mono">
                ₹{Number(balanceDue).toFixed(2)}
              </p>
            </div>
          </div>
        </div>

        {/* Payment Methods Grid (6 equal cards in 2x3 / 3x2) */}
        <fieldset>
          <legend className="block text-sm font-semibold text-slate-800 mb-2">
            Payment method
          </legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {(isPatient
              ? HIMS_PAYMENT_METHODS.filter((m) => m.id === 'razorpay')
              : HIMS_PAYMENT_METHODS
            ).map((m) => {
              const Icon = m.icon;
              const isSelected = selectedMethod === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedMethod(m.id)}
                  className={`min-h-12 rounded-lg border px-3 py-2 text-left transition-colors flex items-center gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
                    isSelected
                      ? 'bg-teal-50 text-teal-950 border-teal-700 ring-1 ring-teal-700'
                      : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Icon
                    aria-hidden="true"
                    className="w-4 h-4 text-slate-500 flex-shrink-0"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium leading-tight">{m.label}</span>
                    <span className="mt-0.5 block text-xs leading-tight text-slate-600">{m.desc}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>

        {/* Dynamic Razorpay Status Banner */}
        {selectedMethod === 'razorpay' && (
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs text-slate-800">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-slate-600 flex-shrink-0" aria-hidden="true" />
              <div>
                <p className="font-bold">
                  {isLiveGateway
                    ? 'Razorpay Live Gateway'
                    : isServerVerified
                    ? 'Razorpay Verified Sandbox'
                    : 'Razorpay Test Checkout (Demo Mode)'}
                </p>
                <p className="text-[11px] text-slate-600">
                  Transaction ID is captured automatically on completion
                </p>
              </div>
            </div>
            <span className="text-xs font-medium px-2 py-0.5 bg-white border border-slate-200 text-slate-700 rounded">
              Cards • UPI • NetBanking
            </span>
          </div>
        )}

        {/* Amount Input */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap justify-between items-center gap-2 text-xs">
            <label htmlFor="settlement-amount-input" className="text-sm font-semibold text-slate-800">
              Amount to Settle (₹)
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handlePayFull}
                className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                  isFullPay
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-200 text-slate-800 hover:bg-slate-300'
                }`}
              >
                Full Balance
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsFullPay(false);
                  amountInputRef.current?.focus();
                }}
                className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                  !isFullPay
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-200 text-slate-800 hover:bg-slate-300'
                }`}
              >
                Custom Amount
              </button>
            </div>
          </div>

          <div className="relative">
            <span aria-hidden="true" className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-600 font-bold text-base">₹</span>
            <input
              id="settlement-amount-input"
              ref={amountInputRef}
              type="number"
              step="0.01"
              min="0.01"
              max={balanceDue}
              value={amount}
              onChange={(e) => handleCustomAmountChange(e.target.value)}
              className="field-control w-full pl-8 pr-4 py-2.5 text-lg font-semibold font-mono tabular-nums"
              required
            />
          </div>

          <div className="flex justify-between items-center text-[11px] text-slate-600 pt-0.5">
            <span>Remaining balance after settlement:</span>
            <span className="font-mono tabular-nums font-bold text-slate-900">
              ₹{Math.max(0, balanceDue - numAmount).toFixed(2)}
            </span>
          </div>
        </div>

        {/* Transaction Reference & Cashier Desk */}
        <AnimatePresence mode="wait">
          {selectedMethod !== 'razorpay' ? (
            <motion.div
              key="offline-settlement"
              initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={
                shouldReduceMotion
                  ? { opacity: 0, transition: { duration: 0.08 } }
                  : { opacity: 0, y: -4, transition: { duration: 0.1, ease: CLINICAL_EXIT_EASE } }
              }
              transition={{ duration: shouldReduceMotion ? 0.1 : 0.15, ease: CLINICAL_EASE }}
              className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs"
            >
              <div>
                <label htmlFor="payment-ref-input" className="block text-xs font-medium text-slate-800 mb-1">
                  Reference / UTR / Receipt No.
                </label>
                <input
                  id="payment-ref-input"
                  type="text"
                  placeholder="e.g. UPI-TXN-102988"
                  value={referenceNo}
                  onChange={(e) => setReferenceNo(e.target.value)}
                  className="field-control w-full px-3 font-mono text-sm"
                />
              </div>
              <div>
                <label htmlFor="cashier-staff-input" className="block text-xs font-medium text-slate-800 mb-1">
                  Cashier Staff ID
                </label>
                <input
                  id="cashier-staff-input"
                  type="text"
                  value={cashierId}
                  onChange={(e) => setCashierId(e.target.value)}
                  className="field-control w-full px-3 font-mono text-sm"
                />
              </div>
            </motion.div>
          ) : (
            <motion.p
              key="razorpay-note"
              initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={
                shouldReduceMotion
                  ? { opacity: 0, transition: { duration: 0.08 } }
                  : { opacity: 0, y: -4, transition: { duration: 0.1, ease: CLINICAL_EXIT_EASE } }
              }
              transition={{ duration: shouldReduceMotion ? 0.1 : 0.15, ease: CLINICAL_EASE }}
              className="text-[11px] text-gray-600 text-center"
            >
              Payment reference and verification will be recorded immediately upon gateway confirmation.
            </motion.p>
          )}
        </AnimatePresence>

        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-sm space-y-1" aria-live="polite">
          <div className="flex justify-between"><span className="text-slate-600">Payment today</span><strong>₹{numAmount.toFixed(2)}</strong></div>
          <div className="flex justify-between"><span className="text-slate-600">Balance after payment</span><strong>₹{Math.max(0, balanceDue - numAmount).toFixed(2)}</strong></div>
        </div>

        {/* Action Buttons */}
        <div className="pt-2 flex flex-col sm:flex-row gap-2">
          {onPrintReceipt && (
            <button
              type="button"
              disabled={loading}
              onClick={onPrintReceipt}
              className="min-h-11 py-2.5 px-4 border border-slate-300 text-slate-800 hover:bg-slate-50 rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-1.5"
            >
              <Printer className="w-4 h-4" aria-hidden="true" />
              Receipt
            </button>
          )}

          <button
            type="submit"
            disabled={loading}
            className={`flex-1 min-h-11 py-2.5 px-4 text-white rounded-lg text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-50 ${
              selectedMethod === 'razorpay'
                ? 'bg-teal-700 hover:bg-teal-800'
                : 'bg-teal-700 hover:bg-teal-800'
            }`}
          >
            {loading ? (
              <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
            ) : selectedMethod === 'razorpay' ? (
              <>
                <Zap className="w-4 h-4" aria-hidden="true" />
                <span>Pay ₹{Number(numAmount).toFixed(2)} with Razorpay</span>
              </>
            ) : (
              <>
                <Lock className="w-4 h-4" aria-hidden="true" />
                <span>Record Payment of ₹{Number(numAmount).toFixed(2)}</span>
              </>
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
}
