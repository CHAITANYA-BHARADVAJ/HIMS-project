import React, { useEffect, useId, useRef } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { Receipt, ArrowRight, Check } from 'lucide-react';
import { getPatientName, getPatientUhid } from '../../utils/invoiceHelpers';
import {
  getOverlayBackdropVariants,
  getOverlayPanelVariants,
} from '../../utils/motionTokens';

export default function PaymentSuccessOverlay({
  isVisible,
  bill,
  paymentAmount,
  onViewReceipt,
  onClose,
}) {
  const shouldReduceMotion = useReducedMotion();
  const titleId = useId();
  const primaryBtnRef = useRef(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!isVisible) return;
    const focusTimer = setTimeout(() => {
      primaryBtnRef.current?.focus();
    }, 50);

    const onKeyDown = (e) => {
      if (e.key === 'Escape' && onCloseRef.current) {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isVisible]);

  if (!isVisible) return null;

  const numAmount =
    typeof paymentAmount === 'number'
      ? paymentAmount
      : parseFloat(paymentAmount) || bill?.grandTotal || 0;

  const invoiceRef = bill?.billNumber || (bill?.id ? `#${String(bill.id).slice(0, 8)}` : null);
  const patientName = bill?.patient ? getPatientName(bill.patient, '') : '';
  const patientUhid = bill?.patient ? getPatientUhid(bill.patient, '') : '';

  const backdropVariants = getOverlayBackdropVariants(shouldReduceMotion);
  const panelVariants = getOverlayPanelVariants(shouldReduceMotion);

  return (
    <AnimatePresence>
      {isVisible && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center p-4 overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
        >
          {/* Backdrop */}
          <motion.div
            className="fixed inset-0 bg-slate-950/50"
            variants={backdropVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={onClose}
            aria-hidden="true"
          />

          {/* Central Clinical Confirmation Card */}
          <motion.div
            className="relative z-10 w-full max-w-md bg-white rounded-xl p-6 sm:p-7 text-center overflow-hidden border border-slate-200 shadow-xl"
            variants={panelVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
          >
            <div className="w-12 h-12 mx-auto mb-4 rounded-full bg-emerald-50 text-emerald-800 flex items-center justify-center" aria-hidden="true">
              <Check className="w-6 h-6" />
            </div>

            {/* Headlines */}
            <div>
              <h2 id={titleId} className="text-xl font-semibold text-slate-900">
                Payment recorded
              </h2>
              <p className="text-sm text-slate-600 mt-1 max-w-xs mx-auto">
                The invoice balance has been updated.
              </p>
            </div>

            {/* Payment Summary Ledger */}
            <motion.div
              className="my-5 p-4 bg-slate-50 rounded-lg border border-slate-200 text-left space-y-2.5"
              initial={{ opacity: shouldReduceMotion ? 1 : 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: shouldReduceMotion ? 0 : 0.16, duration: 0.22 }}
            >
              <div className="flex justify-between items-baseline border-b border-slate-200/80 pb-2.5">
                <span className="text-sm font-medium text-slate-600">Amount settled</span>
                <span className="text-2xl font-semibold text-emerald-700 font-mono tabular-nums">
                  ₹{numAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>

              {bill && (
                <div className="space-y-1.5 pt-0.5 text-xs">
                  {invoiceRef && (
                    <div className="flex justify-between gap-2">
                  <span className="text-slate-600">Invoice number</span>
                      <span className="font-mono font-bold text-slate-900">{invoiceRef}</span>
                    </div>
                  )}
                  {patientName && (
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-600">Patient name</span>
                      <span className="font-bold text-slate-900">{patientName}</span>
                    </div>
                  )}
                  {patientUhid && (
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-600">UHID:</span>
                      <span className="font-mono font-semibold text-slate-800">{patientUhid}</span>
                    </div>
                  )}
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600">Payment status</span>
                    <span className="font-bold text-emerald-700 flex items-center gap-1">
                      <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                      Recorded
                    </span>
                  </div>
                </div>
              )}
            </motion.div>

            {/* Action Buttons */}
            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              {onViewReceipt && (
                <button
                  ref={primaryBtnRef}
                  type="button"
                  onClick={onViewReceipt}
                  className="flex-1 min-h-11 py-2.5 px-4 bg-teal-700 hover:bg-teal-800 text-white rounded-lg text-sm font-semibold flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                >
                  <Receipt className="w-4 h-4" aria-hidden="true" />
                  <span>View receipt</span>
                </button>
              )}

              <button
                ref={!onViewReceipt ? primaryBtnRef : undefined}
                type="button"
                onClick={onClose}
                className="flex-1 min-h-11 py-2.5 px-4 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 rounded-lg text-sm font-medium flex items-center justify-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
              >
                <span>Continue</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
