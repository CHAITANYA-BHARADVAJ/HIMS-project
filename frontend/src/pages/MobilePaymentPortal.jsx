import React, { useEffect, useState, useCallback } from 'react';
import { useParams, useSearchParams, useNavigate, useLocation, Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import {
  getInvoiceById,
  getGatewayStatus,
  getErrorMessage,
} from '../api/billApi';
import PaymentSuccessOverlay from '../components/common/PaymentSuccessOverlay';
import { useAuth } from '../context/AuthContext';
import { appendPortalToken, getPortalTokenFromSearch } from '../utils/authSession';
import { launchRazorpayCheckout } from '../utils/razorpayCheckout';
import { CLINICAL_EASE } from '../utils/motionTokens';
import {
  DEFAULT_CASHIER_UUID,
  getPatientName,
  getPatientUhid,
  getInvoiceAmounts,
  formatShortId,
  roundRupees,
  toPaise,
} from '../utils/invoiceHelpers';
import {
  CheckCircle2,
  CreditCard,
  AlertCircle,
  Zap,
  Activity,
  Receipt,
  ChevronDown,
  XCircle,
  Clock,
} from 'lucide-react';

export default function MobilePaymentPortal() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const shouldReduceMotion = useReducedMotion();
  const { isAuthenticated, isPatient, defaultRoute } = useAuth();
  const requestedAmount = parseFloat(searchParams.get('amount')) || 0;
  const portalToken = getPortalTokenFromSearch(location.search);

  const [bill, setBill] = useState(null);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');
  const [showItems, setShowItems] = useState(false);
  const [customPayAmount, setCustomPayAmount] = useState('');
  const [usePartialMode, setUsePartialMode] = useState(false);
  const [gatewayStatus, setGatewayStatus] = useState(null);

  const [showCelebration, setShowCelebration] = useState(false);
  const [lastPaidAmount, setLastPaidAmount] = useState(0);

  const fetchBill = useCallback(async (isInitial = false) => {
    try {
      if (isInitial) setLoading(true);
      setError('');
      const data = await getInvoiceById(id, portalToken);
      setBill(data);

      const { balanceDue } = getInvoiceAmounts(data);
      const initialPay =
        requestedAmount > 0 && requestedAmount < balanceDue
          ? requestedAmount
          : balanceDue;
      setCustomPayAmount(initialPay.toFixed(2));
      setUsePartialMode(requestedAmount > 0 && requestedAmount < balanceDue);
    } catch (err) {
      setError(getErrorMessage(err) || 'Unable to load hospital invoice details. Please verify your payment link.');
    } finally {
      if (isInitial) setLoading(false);
    }
  }, [id, requestedAmount, portalToken]);

  useEffect(() => {
    fetchBill(true);
    getGatewayStatus()
      .then((res) => setGatewayStatus(res.gateway || res.data?.gateway || res.data || null))
      .catch(() => {});
  }, [fetchBill]);

  const invoiceId = bill?.id || bill?._id || id;
  const { totalAmount, paidAmount: amountPaid, balanceDue: currentBalance } = getInvoiceAmounts(bill || {});

  const rawCustom = parseFloat(customPayAmount);
  const payAmount = roundRupees(
    usePartialMode
      ? isNaN(rawCustom) ? 0 : rawCustom
      : requestedAmount > 0 && bill
      ? Math.min(requestedAmount, currentBalance)
      : currentBalance
  );

  const patient = bill?.patient || {};
  const patientName = getPatientName(patient);
  const patientUhid = getPatientUhid(patient);
  const lineItems = bill?.line_items || bill?.items || [];

  const isCancelled = bill?.status === 'cancelled';
  const isDraft = bill?.status === 'draft';
  const isFullyPaid = bill && !isCancelled && !isDraft && (bill.status === 'paid' || currentBalance <= 0.01);
  const paidPct = totalAmount > 0 ? Math.min(100, Math.round((amountPaid / totalAmount) * 100)) : 0;

  const handleRazorpayPay = async () => {
    if (!bill || isCancelled || isDraft || isFullyPaid) return;

    if (!Number.isFinite(payAmount) || payAmount < 1) {
      setError('Razorpay requires a minimum payment amount of ₹1.00.');
      return;
    }
    if (toPaise(payAmount) > toPaise(currentBalance)) {
      setError(`Payment amount cannot exceed the balance due of ₹${currentBalance.toFixed(2)}.`);
      return;
    }

    setProcessing(true);
    setError('');

    try {
      await launchRazorpayCheckout({
        invoiceId,
        amount: payAmount,
        patientName,
        patientPhone: patient.phone,
        patientEmail: patient.email,
        description: `Invoice #${String(invoiceId).slice(0, 8)} Patient Settlement`,
        notes: {
          invoiceId,
          patientUhid,
        },
        collectedBy: DEFAULT_CASHIER_UUID,
        portalToken,
        onSettled: async () => {
          setLastPaidAmount(payAmount);
          setShowCelebration(true);
          await fetchBill(false);
          setProcessing(false);
        },
        onError: (err) => {
          setError(getErrorMessage(err));
          setProcessing(false);
        },
        onDismiss: () => {
          setProcessing(false);
        },
      });
    } catch (err) {
      setError(getErrorMessage(err));
      setProcessing(false);
    }
  };

  if (loading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Loading payment portal"
        className="min-h-screen bg-[var(--surface-canvas)] flex items-center justify-center p-4"
      >
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-teal-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-semibold text-gray-700">Loading HIMS payment portal…</p>
        </div>
      </div>
    );
  }

  if (error && !bill) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div role="alert" className="max-w-md w-full bg-white p-6 rounded-xl text-center border border-slate-200">
          <AlertCircle className="w-12 h-12 text-red-600 mx-auto mb-3" aria-hidden="true" />
          <h1 className="text-lg font-bold text-gray-900">Invoice Unavailable</h1>
          <p className="text-xs text-red-700 mt-2">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--surface-canvas)] flex flex-col justify-between p-4 sm:p-6 max-w-lg mx-auto">
      <main className="space-y-4">
        {/* Hospital Header */}
        <header className="flex items-center justify-between pt-2 pb-1 gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-teal-700 flex items-center justify-center text-white flex-shrink-0">
              <Activity className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm font-semibold text-slate-900 leading-tight truncate">HIMS Healthcare</h1>
              <p className="text-[11px] text-slate-500 truncate">Patient settlement portal</p>
            </div>
          </div>
          <Link
            to={isAuthenticated ? (isPatient ? '/patient' : defaultRoute || '/') : '/'}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex-shrink-0 transition-colors"
          >
            {isAuthenticated && isPatient ? '← Patient Portal' : '← Home'}
          </Link>
        </header>

        {error && (
          <div role="alert" className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 text-red-800 text-xs rounded-xl">
            <AlertCircle className="w-4 h-4 flex-shrink-0 text-red-600" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {/* Patient Invoice Card */}
        <div className="card-surface rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap justify-between items-start gap-3">
            <div className="min-w-0">
              <span className="text-xs font-medium text-slate-600">
                Hospital Invoice
              </span>
              <h2 className="text-lg font-semibold text-slate-950 mt-1 break-words">{patientName}</h2>
              <p className="text-xs text-slate-600 mt-0.5 font-mono">UHID: {patientUhid}</p>
            </div>
            <div className="text-left sm:text-right flex-shrink-0">
              <span className="text-xs font-medium text-slate-600">Balance due</span>
              <p className="text-2xl font-semibold text-slate-950 font-mono tabular-nums mt-0.5">
                ₹{currentBalance.toFixed(2)}
              </p>
              {amountPaid > 0 && (
                <p className="text-[11px] text-emerald-800 font-medium tabular-nums">
                  ₹{amountPaid.toFixed(2)} paid of ₹{totalAmount.toFixed(2)}
                </p>
              )}
            </div>
          </div>

          {amountPaid > 0 && (
            <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
              <motion.div
                className="h-full w-full origin-left bg-teal-700 rounded-full"
                initial={{ scaleX: shouldReduceMotion ? paidPct / 100 : 0 }}
                animate={{ scaleX: paidPct / 100 }}
                transition={{ duration: shouldReduceMotion ? 0.12 : 0.36, ease: CLINICAL_EASE }}
              />
            </div>
          )}

          <div className="pt-3 border-t border-slate-200 flex justify-between items-center text-xs text-slate-600">
            <span>Invoice reference</span>
            <span className="font-mono text-[11px] text-slate-800">#{formatShortId(invoiceId, 16)}</span>
          </div>
        </div>

        {/* Expandable Line Items Preview */}
        {lineItems.length > 0 && (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <button
              type="button"
              aria-expanded={showItems}
              aria-controls="portal-billed-items"
              onClick={() => setShowItems(!showItems)}
              className="w-full p-4 flex items-center justify-between text-left text-xs font-bold text-gray-900 hover:bg-gray-50 transition-colors"
            >
              <span>View Billed Items ({lineItems.length})</span>
              <ChevronDown
                className={`w-4 h-4 text-gray-600 transition-transform duration-200 ${
                  showItems ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            <div
              id="portal-billed-items"
              data-open={showItems}
              aria-hidden={!showItems}
              className="collapsible-grid"
            >
              <div className="collapsible-inner">
                <div className="px-4 pb-4 border-t border-gray-100 divide-y divide-gray-100 text-xs">
                  {lineItems.map((item, idx) => (
                    <div key={item.id || idx} className="py-2.5 flex justify-between items-center gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-gray-900">{item.description}</p>
                        <span className="inline-block mt-0.5 text-[11px] font-medium text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded">
                          {item.charge_type || item.category || 'Service'} × {item.quantity || 1}
                        </span>
                      </div>
                      <span className="font-mono font-bold text-gray-900 flex-shrink-0">
                        ₹{Number(item.line_total ?? item.lineTotal ?? (item.quantity * (item.unit_price ?? 0))).toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Status-Aware Action Card */}
        {isCancelled ? (
          <div className="p-5 bg-red-50 border border-red-200 rounded-xl text-center space-y-2">
            <XCircle className="w-11 h-11 text-red-600 mx-auto" aria-hidden="true" />
            <h3 className="text-base font-bold text-red-900">Invoice Cancelled</h3>
            <p className="text-xs text-red-800">
              This invoice has been cancelled by the billing desk and no payment is required.
            </p>
          </div>
        ) : isDraft ? (
          <div className="p-5 bg-amber-50 border border-amber-200 rounded-xl text-center space-y-2">
            <Clock className="w-11 h-11 text-amber-700 mx-auto" aria-hidden="true" />
            <h3 className="text-base font-bold text-amber-900">Invoice Pending Finalization</h3>
            <p className="text-xs text-amber-800">
              This invoice is still in draft status. Please contact the hospital billing counter to issue it before paying.
            </p>
          </div>
        ) : isFullyPaid ? (
          <div className="p-5 bg-emerald-50 border border-emerald-200 rounded-xl text-center space-y-3">
            <CheckCircle2 className="w-12 h-12 text-emerald-700 mx-auto" aria-hidden="true" />
            <h3 className="text-base font-bold text-emerald-900">Invoice Fully Settled!</h3>
            <p className="text-xs text-emerald-800">Thank you! Your hospital charges have been fully cleared.</p>
            <button
              type="button"
              onClick={() => navigate(appendPortalToken(`/bills/${invoiceId}/receipt`, portalToken))}
              className="mt-2 inline-flex items-center gap-1.5 px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition-colors"
            >
              <Receipt className="w-4 h-4" aria-hidden="true" />
              View Tax Receipt
            </button>
          </div>
        ) : (
          <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-gray-900">Razorpay Online Gateway</h3>
                <p className="text-xs text-gray-600">Pay securely with UPI, Credit/Debit Cards, or NetBanking</p>
              </div>
              <div className="p-2 rounded-xl bg-blue-50 text-blue-700 flex-shrink-0">
                <CreditCard className="w-5 h-5" aria-hidden="true" />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium">
              <span className="px-2 py-0.5 rounded bg-gray-100 text-gray-700">UPI QR &amp; Apps</span>
              <span className="px-2 py-0.5 rounded bg-gray-100 text-gray-700">Visa / Mastercard / RuPay</span>
              <span className="px-2 py-0.5 rounded bg-gray-100 text-gray-700">NetBanking</span>
            </div>

            {/* Amount Selector */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
              <div className="flex items-center justify-between text-xs gap-2">
                <span className="font-bold text-slate-700">Payment Amount</span>
                <button
                  type="button"
                  onClick={() => {
                    const next = !usePartialMode;
                    setUsePartialMode(next);
                    if (!next) setCustomPayAmount(currentBalance.toFixed(2));
                  }}
                  className="min-h-[44px] px-2.5 text-teal-700 font-bold hover:underline inline-flex items-center"
                >
                  {usePartialMode ? 'Pay Full Balance' : 'Pay Custom Amount'}
                </button>
              </div>

              {usePartialMode ? (
                <div className="relative">
                  <label htmlFor="portal-custom-amount" className="sr-only">
                    Payment amount in rupees
                  </label>
                  <span aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-600 font-bold text-sm">₹</span>
                  <input
                    id="portal-custom-amount"
                    type="number"
                    min="1"
                    max={currentBalance}
                    step="0.01"
                    value={customPayAmount}
                    onChange={(e) => setCustomPayAmount(e.target.value)}
                    className="w-full field-control pl-7 pr-3 font-mono font-bold text-slate-900"
                  />
                </div>
              ) : (
                <p className="text-sm font-mono font-bold text-slate-900">
                  Full Balance: ₹{payAmount.toFixed(2)}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={handleRazorpayPay}
              disabled={processing}
              className="w-full min-h-12 py-3.5 bg-teal-700 hover:bg-teal-800 text-white rounded-lg text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {processing ? (
                <span className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <Zap className="w-4 h-4" aria-hidden="true" />
                  <span>Pay ₹{Number(payAmount).toFixed(2)} with Razorpay</span>
                </>
              )}
            </button>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="pt-6 pb-2 text-center text-xs text-gray-600">
        <p className="font-medium">HIMS Hospital Financial Desk</p>
        <p className="text-[11px] mt-0.5">
          {gatewayStatus?.serverVerified
            ? 'Payments verified securely via Razorpay Gateway'
            : 'Razorpay Test Checkout Mode (Sandbox)'}
        </p>
      </footer>

      {/* Celebration Overlay */}
      {showCelebration && (
        <PaymentSuccessOverlay
          isVisible={showCelebration}
          bill={{
            id: invoiceId,
            billNumber: `#${String(invoiceId).slice(0, 8)}`,
            patient: {
              name: patientName,
              patientId: patientUhid,
            },
          }}
          paymentAmount={lastPaidAmount}
          onViewReceipt={() => navigate(appendPortalToken(`/bills/${invoiceId}/receipt`, portalToken))}
          onClose={() => setShowCelebration(false)}
        />
      )}
    </div>
  );
}
