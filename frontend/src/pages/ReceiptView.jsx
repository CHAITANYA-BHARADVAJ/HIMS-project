import React, { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { getErrorMessage, getReceipt } from '../api/billApi';
import StatusBadge from '../components/StatusBadge';
import { PageTransition } from '../components/common/Animations';
import { useToast } from '../components/common/Toast';
import { useAuth } from '../context/AuthContext';
import { dispatchBillViaWhatsApp } from '../utils/whatsappUtils';
import { appendPortalToken, getPortalTokenFromSearch, getPublicAppOrigin } from '../utils/authSession';
import {
  getPatientName,
  getPatientUhid,
  getInvoiceAmounts,
  formatShortId,
} from '../utils/invoiceHelpers';
import { ArrowLeft, Printer, MessageSquare, AlertCircle } from 'lucide-react';
import { BrandLogo } from '../components/common/PortalLayout';

export default function ReceiptView({ standalone = false }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const { isPatient } = useAuth();
  const portalToken = getPortalTokenFromSearch(location.search);

  const [receiptData, setReceiptData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchReceipt = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const res = await getReceipt(id, portalToken);
      setReceiptData(res?.data?.bill || res?.data || res);
    } catch (err) {
      setError(getErrorMessage(err) || 'Unable to load official tax invoice receipt.');
    } finally {
      setLoading(false);
    }
  }, [id, portalToken]);

  useEffect(() => {
    fetchReceipt();
  }, [fetchReceipt]);

  const handlePrint = () => {
    window.print();
  };

  if (loading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Loading receipt"
        className="flex items-center justify-center min-h-[50vh]"
      >
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-teal-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-semibold text-gray-600">Preparing official tax receipt…</p>
        </div>
      </div>
    );
  }

  if (error || !receiptData) {
    return (
      <div role="alert" className="p-8 text-center max-w-md mx-auto space-y-3 bg-red-50 border border-red-200 rounded-xl">
        <AlertCircle className="w-10 h-10 text-red-600 mx-auto" aria-hidden="true" />
        <p className="font-semibold text-sm text-red-900">{error || 'Receipt not found'}</p>
        {portalToken ? (
          <button
            type="button"
            onClick={() => navigate(appendPortalToken(`/pay/${id}`, portalToken))}
            className="px-5 py-2.5 bg-gray-900 text-white rounded-xl text-xs font-semibold hover:bg-gray-800 transition-colors"
          >
            Return to Payment Portal
          </button>
        ) : (
          <button
            type="button"
            onClick={() => navigate(isPatient ? `/bills/${id}` : '/bills')}
            className="px-5 py-2.5 bg-gray-900 text-white rounded-xl text-xs font-semibold hover:bg-gray-800 transition-colors"
          >
            {isPatient ? 'Back to Invoice Details' : 'Return to Billing Directory'}
          </button>
        )}
      </div>
    );
  }

  const b = receiptData;
  const invoiceId = b.id || b._id || id;
  const patient = b.patient || {};
  const patientName = getPatientName(patient);
  const patientUhid = getPatientUhid(patient);
  const patientPhone = patient.phone || 'Not recorded';

  const lineItems = b.line_items || b.items || [];
  const payments = b.payments || [];

  const { subtotal, discountAmount, taxAmount, totalAmount, paidAmount, balanceDue } =
    getInvoiceAmounts(b);

  const visitDateStr = b.visit_date
    ? b.visit_date
    : b.created_at
    ? new Date(b.created_at).toLocaleDateString('en-IN')
    : new Date().toLocaleDateString('en-IN');

  const isUnpaid = b.status !== 'paid' && b.status !== 'cancelled' && balanceDue > 0.01;
  const activeToken = portalToken || b.portal_token || b.portalToken || '';
  const rawQrPath = isUnpaid ? `/pay/${invoiceId}` : `/bills/${invoiceId}/receipt`;
  const appOrigin = getPublicAppOrigin();
  const qrTargetUrl = appendPortalToken(
    appOrigin ? `${appOrigin}${rawQrPath}` : rawQrPath,
    activeToken
  );

  const handleWhatsApp = () => {
    const res = dispatchBillViaWhatsApp(b, true);
    if (!res.success) {
      toast.warning(`No phone number is saved for ${patientName}.`, 'Phone Missing');
      return;
    }
    if (!res.popupOpened) {
      toast.info('Pop-up was blocked by browser. Allow pop-ups to open WhatsApp.');
      return;
    }
    toast.success(`Opening WhatsApp for ${patientName} (+${res.phone}).`, 'WhatsApp Ready');
  };

  const Wrapper = standalone ? 'main' : React.Fragment;

  return (
    <Wrapper>
    <PageTransition className={`max-w-3xl mx-auto pb-12 print:max-w-none print:pb-0 ${standalone ? 'px-4 pt-6' : ''}`}>
      {/* Non-printable Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6 no-print">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              navigate(
                standalone && portalToken
                  ? appendPortalToken(`/pay/${id}`, portalToken)
                  : isPatient
                  ? '/patient'
                  : appendPortalToken(`/bills/${id}`, portalToken)
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-gray-300 bg-white text-gray-800 text-xs font-bold rounded-xl hover:bg-gray-50 transition-colors shadow-sm"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            {standalone && portalToken
              ? 'Back to Payment Portal'
              : isPatient
              ? 'Back to Patient Portal'
              : 'Back to Invoice Details'}
          </button>
          {standalone && portalToken && isPatient && (
            <button
              type="button"
              onClick={() => navigate('/patient')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-teal-200 bg-teal-50 text-teal-900 text-xs font-bold rounded-xl hover:bg-teal-100 transition-colors shadow-sm"
            >
              Patient Portal
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!standalone && !isPatient && (
            <button
              type="button"
              onClick={handleWhatsApp}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 rounded-xl text-xs font-bold transition-colors shadow-sm"
            >
              <MessageSquare className="w-4 h-4 text-emerald-700" aria-hidden="true" />
              Send via WhatsApp
            </button>
          )}

          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-2 px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-lg text-xs font-semibold transition-colors"
          >
            <Printer className="w-4 h-4" aria-hidden="true" />
            Print / Save PDF Receipt
          </button>
        </div>
      </div>

      {/* Printable Receipt Container */}
      <div className="card-surface p-5 sm:p-8 md:p-10 rounded-xl print:border-none print:shadow-none print:p-0 print:m-0 text-slate-800 text-xs relative overflow-hidden print-overflow-visible">
        <div aria-hidden="true" className="hidden sm:block print:block absolute inset-x-0 top-0 h-1 bg-teal-700" />
        {/* Hospital Header */}
        <div className="border-b-2 border-teal-700 pb-5 mb-6 flex flex-col sm:flex-row print:flex-row justify-between items-start gap-4">
          <div className="flex items-center gap-3.5">
            <BrandLogo className="h-12 w-auto flex-shrink-0" alt="HIMS Logo" />
            <div>
              <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
                HIMS HEALTHCARE &amp; HOSPITAL
              </h1>
              <p className="text-xs text-slate-700 font-medium mt-0.5">
                Hospital Billing &amp; Financial Services
              </p>
              <p className="text-[11px] text-slate-600 mt-0.5">
                Sector 12, Institutional Area, New Delhi - 110001 • Tel: +91 11 2345 6789
              </p>
            </div>
          </div>
          <div className="sm:text-right print:text-right space-y-1.5">
            <span className="inline-block px-3 py-1 bg-teal-50 border border-teal-200 text-teal-900 font-bold text-xs uppercase rounded-lg">
              Official Tax Invoice
            </span>
            {balanceDue <= 0.01 && b.status !== 'cancelled' && (
              <div>
                <span className="inline-block px-2.5 py-0.5 bg-emerald-50 border border-emerald-300 text-emerald-800 font-semibold text-[11px] rounded">
                  Paid in full
                </span>
              </div>
            )}
            <p className="text-[11px] text-slate-600 font-mono">GSTIN: 07AAAAA0000A1Z5</p>
          </div>
        </div>

        {/* Patient & Invoice Meta Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-4 sm:gap-6 mb-6 bg-slate-50 p-4 sm:p-5 rounded-xl border border-slate-200/80">
          <div>
            <p className="text-[10px] uppercase font-bold text-gray-600">Patient Details</p>
            <p className="text-base font-bold text-gray-900 mt-0.5">{patientName}</p>
            <p className="text-xs text-gray-700 mt-0.5">
              UHID: <span className="font-semibold font-mono text-teal-900">{patientUhid}</span>
            </p>
            <p className="text-xs text-gray-700">
              Phone: <span className="font-semibold text-gray-900">{patientPhone}</span>
            </p>
          </div>

          <div className="sm:text-right print:text-right">
            <p className="text-[10px] uppercase font-bold text-gray-600">Invoice Details</p>
            <p className="text-sm font-bold text-teal-900 font-mono mt-0.5">
              #{formatShortId(invoiceId, 16)}
            </p>
            <p className="text-xs text-gray-700 mt-0.5">
              Visit Date: <span className="font-semibold text-gray-900">{visitDateStr}</span>
            </p>
            <div className="text-xs text-gray-700 mt-1 flex sm:justify-end print:justify-end items-center gap-1.5">
              <span>Status:</span>
              <StatusBadge status={b.status || 'issued'} />
            </div>
          </div>
        </div>

        {/* Items Table */}
        <div className="overflow-x-auto print-overflow-visible mb-6">
          <table className="w-full text-left text-xs min-w-[540px] print-table-auto">
            <caption className="sr-only">Itemized receipt charges</caption>
            <thead>
              <tr className="border-b-2 border-gray-200 bg-gray-100 text-gray-800">
                <th scope="col" className="py-2.5 px-3 w-8 text-center">#</th>
                <th scope="col" className="py-2.5 px-3 font-bold uppercase">Item Description / Service</th>
                <th scope="col" className="py-2.5 px-3 w-28 font-bold uppercase">Charge Type</th>
                <th scope="col" className="py-2.5 px-3 text-center w-16 font-bold uppercase">Qty</th>
                <th scope="col" className="py-2.5 px-3 text-right w-24 font-bold uppercase">Rate (₹)</th>
                <th scope="col" className="py-2.5 px-3 text-right w-28 font-bold uppercase">Amount (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {lineItems.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-4 text-center text-gray-600 italic">
                    No line items attached to this invoice.
                  </td>
                </tr>
              ) : (
                lineItems.map((item, idx) => {
                  const qty = item.quantity || 1;
                  const unitPrice = parseFloat(item.unit_price ?? item.unitPrice) || 0;
                  const rawLineTotal = item.line_total ?? item.lineTotal;
                  const lineTotal =
                    rawLineTotal !== undefined && rawLineTotal !== null && Number.isFinite(Number(rawLineTotal))
                      ? Number(rawLineTotal)
                      : qty * unitPrice;
                  const type = item.charge_type || item.category || 'misc';

                  return (
                    <tr key={item.id || idx}>
                      <td className="py-2.5 px-3 text-center text-gray-600 font-semibold">{idx + 1}</td>
                      <td className="py-2.5 px-3 font-bold text-gray-900">
                        {item.description}
                        {item.source_id && (
                          <span className="block text-[10px] font-mono text-gray-600">
                            Ref: {formatShortId(item.source_id, 14)}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-gray-100 text-gray-800 font-mono">
                          {type}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-center font-semibold text-gray-900">{qty}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{unitPrice.toFixed(2)}</td>
                      <td className="py-2.5 px-3 text-right font-bold text-gray-900 font-mono">
                        {lineTotal.toFixed(2)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Totals & Settlement History */}
        <div className="flex flex-col md:flex-row print:flex-row justify-between items-start gap-6 pt-3 border-t border-gray-200 mb-8 print-break-inside-avoid">
          <div className="w-full md:w-1/2 print:w-1/2 md:pr-4">
            <h2 className="text-[11px] font-bold uppercase text-gray-700 mb-2">Settlement Receipts</h2>
            {payments.length === 0 ? (
              <p className="text-xs text-gray-600 italic">No payment receipts registered yet.</p>
            ) : (
              <div className="space-y-2">
                {payments.map((p, i) => (
                  <div
                    key={p.id || i}
                    className="text-[11px] bg-gray-50 p-2.5 rounded-xl border border-gray-200 space-y-1"
                  >
                    <div className="flex justify-between items-center">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold uppercase text-gray-900">{p.method}</span>
                        <span className="text-[9px] bg-emerald-100 text-emerald-900 font-bold px-1.5 py-0.5 rounded">
                          RECORDED
                        </span>
                      </div>
                      <span className="font-semibold text-gray-900 font-mono">
                        ₹{Number(p.amount).toFixed(2)}
                      </span>
                    </div>

                    <div className="text-[10px] text-gray-600 flex flex-wrap gap-x-3 gap-y-0.5">
                      {p.reference_no && (
                        <span>
                          Txn Ref: <code className="font-mono text-gray-800">{p.reference_no}</code>
                        </span>
                      )}
                      {p.collected_by && (
                        <span>
                          Cashier: <code className="font-mono text-gray-700">{formatShortId(p.collected_by, 12)}</code>
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="w-full md:w-72 print:w-72 space-y-1.5 text-xs">
            <div className="flex justify-between text-gray-700">
              <span>Gross Subtotal:</span>
              <span className="font-semibold text-gray-900 font-mono">₹{subtotal.toFixed(2)}</span>
            </div>
            {discountAmount > 0 && (
              <div className="flex justify-between text-emerald-800">
                <span>Discounts:</span>
                <span className="font-semibold font-mono">-₹{discountAmount.toFixed(2)}</span>
              </div>
            )}
            {taxAmount > 0 && (
              <div className="flex justify-between text-gray-700">
                <span>Taxes &amp; GST:</span>
                <span className="font-semibold font-mono">+₹{taxAmount.toFixed(2)}</span>
              </div>
            )}
            <div className="pt-2 border-t border-gray-300 flex justify-between font-bold text-sm text-gray-900">
              <span>Total Invoiced:</span>
              <span className="text-teal-900 font-mono">₹{totalAmount.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-xs font-semibold text-emerald-800">
              <span>Total Settled:</span>
              <span className="font-mono">₹{paidAmount.toFixed(2)}</span>
            </div>
            <div className="pt-1 border-t border-gray-200 flex justify-between font-bold text-sm">
              <span>Balance Due:</span>
              <span className={`font-mono ${balanceDue > 0.01 ? 'text-amber-800' : 'text-emerald-800'}`}>
                ₹{balanceDue.toFixed(2)}
              </span>
            </div>
          </div>
        </div>

        {/* Verification QR & Authorization */}
        <div className="pt-6 border-t border-gray-200 flex flex-col sm:flex-row print:flex-row justify-between items-start sm:items-end print:items-end gap-6 text-xs text-gray-600 print-break-inside-avoid">
          <div className="flex items-center gap-4">
            <div className="p-1.5 bg-white border border-gray-200 rounded-lg flex-shrink-0">
              <QRCodeSVG value={qrTargetUrl} size={64} level="L" />
            </div>
            <div>
              <p className="font-bold text-gray-900">
                {isUnpaid ? 'Scan QR to Pay Balance Online' : 'Electronically Validated Tax Invoice'}
              </p>
              <p className="text-[11px] text-gray-600 mt-0.5">
                {isUnpaid
                  ? 'Opens HIMS Patient Payment Portal for instant UPI or card checkout.'
                  : 'Computer-generated official hospital tax receipt.'}
              </p>
            </div>
          </div>

          <div className="text-left sm:text-center print:text-center">
            <div className="w-40 border-b border-gray-400 mb-1" />
            <p className="text-[11px] font-bold text-gray-900">Authorized Signatory</p>
            <p className="text-[10px] text-gray-600">Cashier / Finance Desk</p>
          </div>
        </div>
      </div>
    </PageTransition>
    </Wrapper>
  );
}
