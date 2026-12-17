import React, { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { QRCodeSVG } from 'qrcode.react';
import { CLINICAL_EASE } from '../utils/motionTokens';
import {
  getInvoiceById,
  issueInvoice,
  cancelInvoice,
  addInvoiceItems,
  getPatientBillSummary,
  getErrorMessage,
} from '../api/billApi';
import StatusBadge from '../components/StatusBadge';
import Modal, { ConfirmModal } from '../components/Modal';
import PaymentModal from '../components/PaymentModal';
import PaymentSuccessOverlay from '../components/common/PaymentSuccessOverlay';
import CatalogAutocomplete from '../components/CatalogAutocomplete';
import { dispatchBillViaWhatsApp } from '../utils/whatsappUtils';
import { useToast } from '../components/common/Toast';
import { PageTransition } from '../components/common/Animations';
import { useAuth } from '../context/AuthContext';
import UnbilledChargesPanel from '../components/UnbilledChargesPanel';
import {
  appendPortalToken,
  getPortalTokenFromSearch,
  getPublicAppOrigin,
  isLoopbackOrigin,
  isPrivateNetworkOrigin,
} from '../utils/authSession';
import {
  aggregatePatientAccountSummary,
  canAddLineItemsToInvoice,
  canCancelInvoice,
  getPatientName,
  getPatientUhid,
  getInvoiceAmounts,
  formatShortId,
  isValidUuid,
} from '../utils/invoiceHelpers';
import {
  ArrowLeft,
  Printer,
  CheckCircle2,
  XCircle,
  CreditCard,
  User,
  AlertCircle,
  QrCode,
  ExternalLink,
  Plus,
  Tag,
  Check,
  Copy,
  Receipt,
  Layers,
  MessageSquare,
} from 'lucide-react';

const CHARGE_TYPES = [
  { value: 'consultation', label: 'Consultation' },
  { value: 'lab', label: 'Lab Test' },
  { value: 'pharmacy', label: 'Pharmacy' },
  { value: 'procedure', label: 'Procedure' },
  { value: 'misc', label: 'Miscellaneous' },
];

const CHARGE_BADGE_COLORS = {
  pharmacy: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  lab: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  consultation: 'bg-teal-50 text-teal-800 border-teal-200',
  procedure: 'bg-amber-50 text-amber-800 border-amber-200',
  misc: 'bg-slate-100 text-slate-800 border-slate-200',
};

export default function BillDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const shouldReduceMotion = useReducedMotion();
  const { isAuthenticated, isPatient, canMutateBilling } = useAuth();
  const portalToken = getPortalTokenFromSearch(location.search);

  const [invoice, setInvoice] = useState(null);
  const [patientSummary, setPatientSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState('');
  const [isPayModalOpen, setIsPayModalOpen] = useState(false);
  const [copiedType, setCopiedType] = useState('');

  const [confirmAction, setConfirmAction] = useState(null);

  const [showCelebration, setShowCelebration] = useState(false);
  const [lastPaidAmount, setLastPaidAmount] = useState(0);

  const [isAddItemOpen, setIsAddItemOpen] = useState(false);
  const [addItemError, setAddItemError] = useState('');
  const [newItem, setNewItem] = useState({
    charge_type: 'lab',
    description: '',
    quantity: 1,
    unit_price: 100,
    source_id: '',
  });

  const fetchInvoice = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const data = await getInvoiceById(id, portalToken);
      setInvoice(data);

      if (data.patient_id && isAuthenticated) {
        getPatientBillSummary(data.patient_id)
          .then((summary) => setPatientSummary(aggregatePatientAccountSummary(summary)))
          .catch(() => {});
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id, portalToken, isAuthenticated]);

  useEffect(() => {
    fetchInvoice();
  }, [fetchInvoice]);

  useEffect(() => {
    if (!invoice || !new URLSearchParams(location.search).has('collect')) return;

    const canCollect = ['issued', 'finalized', 'partially_paid'].includes(invoice.status);
    if (canCollect) setIsPayModalOpen(true);
    navigate(`/bills/${id}`, { replace: true });
  }, [id, invoice, location.search, navigate]);

  const handleIssueInvoiceDirect = async (openPaymentAfter = true) => {
    setActionLoading(true);
    try {
      await issueInvoice(id);
      await fetchInvoice();
      if (openPaymentAfter) {
        toast.success('Invoice issued — ready to collect payment.', 'Ready for Payment');
        setIsPayModalOpen(true);
      } else {
        toast.success('Invoice issued — patient can pay now from Patient Portal or WhatsApp.', 'Invoice Issued');
      }
    } catch (err) {
      toast.error(getErrorMessage(err), 'Issue Failed');
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!confirmAction) return;
    setActionLoading(true);
    try {
      if (confirmAction === 'issue') {
        await issueInvoice(id);
        toast.success('Invoice issued successfully! Ready for cashier payment settlement.', 'Invoice Issued');
      } else if (confirmAction === 'cancel') {
        await cancelInvoice(id);
        toast.success('Invoice marked as cancelled.', 'Invoice Cancelled');
      }
      setConfirmAction(null);
      await fetchInvoice();
    } catch (err) {
      toast.error(getErrorMessage(err), confirmAction === 'issue' ? 'Issue Failed' : 'Cancellation Failed');
    } finally {
      setActionLoading(false);
    }
  };

  const handleAttachItem = async (e) => {
    e.preventDefault();
    setAddItemError('');

    if (!newItem.description.trim()) {
      setAddItemError('Please enter a charge description.');
      return;
    }
    const qty = Number(newItem.quantity);
    if (!Number.isInteger(qty) || qty < 1) {
      setAddItemError('Quantity must be a whole number of at least 1.');
      return;
    }
    const price = parseFloat(newItem.unit_price);
    if (isNaN(price) || price < 0) {
      setAddItemError('Unit price cannot be negative.');
      return;
    }
    const cleanSourceId = newItem.source_id?.trim() || '';
    if (cleanSourceId && !isValidUuid(cleanSourceId)) {
      setAddItemError('Reference code must be a valid UUID or left blank.');
      return;
    }

    setActionLoading(true);
    try {
      await addInvoiceItems(id, [
        {
          charge_type: newItem.charge_type,
          description: newItem.description.trim(),
          quantity: qty,
          unit_price: price,
          ...(cleanSourceId ? { source_id: cleanSourceId } : {}),
        },
      ]);
      toast.success('Line item added and invoice total updated.', 'Item Added');
      setIsAddItemOpen(false);
      setNewItem({
        charge_type: 'lab',
        description: '',
        quantity: 1,
        unit_price: 100,
        source_id: '',
      });
      await fetchInvoice();
    } catch (err) {
      const msg = getErrorMessage(err);
      setAddItemError(msg);
      toast.error(msg, 'Failed to Add Item');
    } finally {
      setActionLoading(false);
    }
  };

  const handlePaymentSuccess = async (paidAmt) => {
    setIsPayModalOpen(false);
    setLastPaidAmount(paidAmt);
    setShowCelebration(true);
    await fetchInvoice();
  };

  const handleImportSuggestedCharges = async (suggestionsList) => {
    const itemsList = Array.isArray(suggestionsList) ? suggestionsList : [suggestionsList];
    if (itemsList.length === 0) return;
    setActionLoading(true);
    try {
      await addInvoiceItems(
        id,
        itemsList.map((item) => ({
          charge_type: item.charge_type,
          description: item.description,
          quantity: item.quantity || 1,
          unit_price: item.unit_price ?? 0,
          ...(item.source_id ? { source_id: item.source_id } : {}),
        }))
      );
      toast.success(
        `Added ${itemsList.length} unbilled encounter charge(s) to invoice.`,
        'Charges Imported'
      );
      await fetchInvoice();
    } catch (err) {
      toast.error(getErrorMessage(err), 'Import Failed');
    } finally {
      setActionLoading(false);
    }
  };

  const copyToClipboard = async (text, type, label) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      setTimeout(() => setCopiedType(''), 2000);
      toast.info(`Copied ${label} to clipboard.`);
    } catch {
      toast.warning(`Could not access clipboard. ${label}: ${text}`);
    }
  };

  const handleWhatsAppSend = () => {
    const patientName = getPatientName(invoice?.patient);
    const result = dispatchBillViaWhatsApp(invoice, true);
    if (!result.success) {
      toast.warning(
        `No phone number is saved for ${patientName}. Update patient contact details before sending via WhatsApp.`,
        'Phone Missing'
      );
      return;
    }
    if (!result.popupOpened) {
      toast.info('Pop-up blocked by browser. Share the Patient Self-Checkout link below instead.');
      return;
    }
    toast.success(`Opening WhatsApp for ${patientName} (+${result.phone}).`, 'WhatsApp Ready');
  };

  if (loading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Loading invoice details"
        className="flex items-center justify-center min-h-[60vh]"
      >
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-teal-700 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-semibold text-slate-600">Loading invoice record…</p>
        </div>
      </div>
    );
  }

  if (error || !invoice) {
    return (
      <div role="alert" className="max-w-2xl mx-auto p-8 bg-red-50 border border-red-200 rounded-2xl text-center space-y-4">
        <AlertCircle className="w-12 h-12 text-red-600 mx-auto" aria-hidden="true" />
        <h1 className="text-lg font-bold text-red-900">Invoice Unavailable</h1>
        <p className="text-sm text-red-700">{error || 'Invoice record not found'}</p>
        <button
          type="button"
          onClick={() => navigate('/bills')}
          className="px-5 py-2.5 bg-red-700 hover:bg-red-800 text-white rounded-xl text-xs font-bold transition-colors"
        >
          Return to Invoices
        </button>
      </div>
    );
  }

  const isDraft = invoice.status === 'draft';
  const isIssued = invoice.status === 'issued' || invoice.status === 'finalized';
  const isPartial = invoice.status === 'partially_paid';
  const isPaid = invoice.status === 'paid';
  const isCancelled = invoice.status === 'cancelled';

  const { subtotal, discountAmount, taxAmount, totalAmount, paidAmount, balanceDue } =
    getInvoiceAmounts(invoice);
  const canManageInvoice = canMutateBilling;
  const canAddItems = canManageInvoice && canAddLineItemsToInvoice(invoice);
  const canCollectPayment =
    (canMutateBilling || isPatient) && (isIssued || isPartial) && balanceDue > 0.01;
  const canCancel = canManageInvoice && canCancelInvoice(invoice);
  const paidPct = totalAmount > 0 ? Math.min(100, Math.round((paidAmount / totalAmount) * 100)) : 0;

  const patient = invoice.patient || {};
  const patientFullName = getPatientName(patient);
  const patientUhid = getPatientUhid(patient);

  const lineItems = invoice.line_items || invoice.items || [];
  const payments = invoice.payments || [];
  const appOrigin = getPublicAppOrigin();
  const rawPortalUrl = appOrigin ? `${appOrigin}/pay/${invoice.id}` : `/pay/${invoice.id}`;
  const portalUrl = appendPortalToken(rawPortalUrl, portalToken || invoice.portal_token || invoice.portalToken);
  const portalHostLabel = (() => {
    try {
      return new URL(portalUrl).host;
    } catch {
      return '';
    }
  })();
  const isLocalOnlyLink = isLoopbackOrigin(portalUrl);
  const isLanOnlyLink = !isLocalOnlyLink && isPrivateNetworkOrigin(portalUrl);

  const stages = [
    { key: 'draft', label: 'Draft Created', complete: !isDraft, active: isDraft },
    { key: 'issued', label: 'Issued for Payment', complete: isPartial || isPaid, active: isIssued || isPartial },
    { key: 'paid', label: 'Fully Settled', complete: isPaid, active: isPaid },
  ];

  return (
    <PageTransition className="max-w-6xl mx-auto space-y-5 pb-12">
      {/* Top Header & Actions */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 border-b border-slate-200 pb-4">
        <div className="flex items-center gap-3 min-w-0">
          {!isPatient ? (
            <button
              type="button"
              onClick={() => navigate('/bills')}
              aria-label="Back to invoices directory"
              className="p-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 transition-colors flex-shrink-0"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            </button>
          ) : (
            <Link
              to="/patient"
              aria-label="Return to Patient Portal"
              className="p-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 transition-colors flex-shrink-0"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            </Link>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-mono font-semibold text-slate-900 text-base sm:text-lg">
                Invoice #{formatShortId(invoice.id)}
              </h1>
              <button
                type="button"
                onClick={() => copyToClipboard(invoice.id, 'id', 'Invoice ID')}
                aria-label="Copy full invoice ID"
                className="p-1.5 rounded-lg text-slate-500 hover:text-teal-700 hover:bg-slate-100 transition-colors"
                title="Copy Full Invoice ID"
              >
                {copiedType === 'id' ? (
                  <Check className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                ) : (
                  <Copy className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
              <StatusBadge status={invoice.status} />
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              Visit Date: <span className="font-mono font-semibold">{invoice.visit_date || 'Not recorded'}</span>
            </p>
          </div>
        </div>

        {/* Header Actions */}
        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
          <Link
            to={appendPortalToken(`/bills/${invoice.id}/receipt`, portalToken)}
            className="inline-flex items-center gap-1.5 px-4 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 rounded-xl text-xs font-bold transition-colors"
          >
            <Printer className="w-4 h-4 text-slate-600" aria-hidden="true" />
            Print Receipt
          </Link>

          {!isPatient && (
            <button
              type="button"
              onClick={handleWhatsAppSend}
              className="inline-flex items-center gap-1.5 px-4 py-2 border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 rounded-xl text-xs font-bold transition-colors"
            >
              <MessageSquare className="w-4 h-4 text-emerald-700" aria-hidden="true" />
              Send via WhatsApp
            </button>
          )}

          {canAddItems && (
            <button
              type="button"
              onClick={() => {
                setAddItemError('');
                setIsAddItemOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 border border-teal-600 text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-xl text-xs font-bold transition-colors"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Add Item
            </button>
          )}

          {isDraft && canManageInvoice && (
            <>
              <button
                type="button"
                disabled={actionLoading}
                onClick={() => handleIssueInvoiceDirect(true)}
                className="inline-flex items-center gap-1.5 px-5 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-bold shadow-sm transition-colors disabled:opacity-50"
              >
                <CreditCard className="w-4 h-4" aria-hidden="true" />
                {actionLoading ? 'Issuing…' : 'Issue & Collect Payment'}
              </button>
              <button
                type="button"
                disabled={actionLoading}
                onClick={() => handleIssueInvoiceDirect(false)}
                className="inline-flex items-center gap-1.5 px-4 py-2 border border-teal-600 text-teal-800 bg-white hover:bg-teal-50 rounded-xl text-xs font-bold transition-colors disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                Issue Only
              </button>
            </>
          )}

          {canCollectPayment && (
            <button
              type="button"
              onClick={() => setIsPayModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-5 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-bold shadow-sm transition-colors"
            >
              <CreditCard className="w-4 h-4" aria-hidden="true" />
              {isPatient ? 'Pay Now' : 'Collect Payment'}
            </button>
          )}

          {canCancel && (
            <button
              type="button"
              disabled={actionLoading}
              onClick={() => setConfirmAction('cancel')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-red-200 text-red-700 hover:bg-red-50 rounded-xl text-xs font-bold transition-colors disabled:opacity-50"
            >
              <XCircle className="w-4 h-4 text-red-600" aria-hidden="true" />
              Cancel
            </button>
          )}
        </div>
      </div>

      {/* Lifecycle Stepper or Cancelled Banner */}
      {isCancelled ? (
        <div
          role="status"
          className="p-4 bg-red-50 border border-red-200 text-red-900 rounded-xl flex items-center gap-3 text-xs"
        >
          <XCircle className="w-5 h-5 text-red-600 flex-shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">This invoice has been cancelled.</p>
            <p className="text-red-800">Payments and modifications are disabled for cancelled invoices.</p>
          </div>
        </div>
      ) : (
        <div className="card-surface px-5 py-3.5 rounded-xl">
          <ol className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs">
            {stages.map((st, i) => (
              <li key={st.key} className="flex items-center gap-2.5 sm:flex-1">
                <span
                  aria-hidden="true"
                  className={`w-6 h-6 rounded-full flex items-center justify-center font-mono text-[11px] font-semibold flex-shrink-0 transition-colors duration-200 ${
                    st.complete
                      ? 'bg-emerald-600 text-white'
                      : st.active
                      ? 'bg-teal-700 text-white ring-2 ring-teal-100'
                      : 'bg-slate-100 text-slate-500 border border-slate-200'
                  }`}
                >
                  {st.complete ? <Check className="w-3.5 h-3.5" /> : i + 1}
                </span>
                <span
                  className={`font-medium whitespace-nowrap ${
                    st.complete ? 'text-emerald-800' : st.active ? 'text-teal-900 font-semibold' : 'text-slate-500'
                  }`}
                >
                  {st.label}
                </span>
                {i < stages.length - 1 && (
                  <span aria-hidden="true" className="hidden sm:block flex-1 h-px bg-slate-200 ml-2" />
                )}
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Patient & Financial Summary Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="card-surface p-5 rounded-xl lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-slate-100">
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <User className="w-4 h-4 text-slate-500" aria-hidden="true" />
              Patient profile
            </h2>
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-xs font-semibold text-teal-900 bg-teal-50 px-2.5 py-0.5 rounded-md border border-teal-200">
                UHID: {patientUhid}
              </span>
              <button
                type="button"
                onClick={() => copyToClipboard(patientUhid, 'uhid', 'Patient UHID')}
                aria-label="Copy patient UHID"
                className="p-1.5 rounded-lg text-slate-500 hover:text-teal-700 hover:bg-slate-100 transition-colors"
                title="Copy UHID"
              >
                {copiedType === 'uhid' ? (
                  <Check className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                ) : (
                  <Copy className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div>
              <p className="text-xs font-medium text-slate-500">Patient name</p>
              <p className="text-sm font-semibold text-slate-900 mt-0.5">{patientFullName}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Phone number</p>
              <p className="text-sm font-mono font-medium text-slate-800 mt-0.5">{patient.phone || 'Not recorded'}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Gender / date of birth</p>
              <p className="text-xs text-slate-700 mt-0.5 capitalize">
                {patient.gender || 'Not recorded'}
                {patient.date_of_birth ? ` · ${patient.date_of_birth}` : ''}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Blood group</p>
              <p className="text-xs font-semibold text-slate-800 mt-0.5">{patient.blood_group || 'Not recorded'}</p>
            </div>
            <div className="sm:col-span-2">
              <p className="text-xs font-medium text-slate-500">Address</p>
              <p className="text-xs text-slate-700 mt-0.5">{patient.address || 'Not recorded'}</p>
            </div>
          </div>
        </section>

        {/* Payment summary and patient checkout */}
        <section className="card-surface rounded-xl p-5 lg:col-span-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-slate-800">Payment summary</h2>
              <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-700 tabular-nums">{paidPct}% paid</span>
            </div>
            <p className="mt-4 text-sm text-slate-600">Balance due</p>
            <p className="mt-1 text-3xl font-semibold text-slate-950 font-mono tabular-nums">&#8377;{balanceDue.toFixed(2)}</p>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
              <motion.div
                className="h-full w-full origin-left rounded-full bg-teal-700"
                initial={{ scaleX: shouldReduceMotion ? paidPct / 100 : 0 }}
                animate={{ scaleX: paidPct / 100 }}
                transition={{ duration: shouldReduceMotion ? 0.12 : 0.36, ease: CLINICAL_EASE }}
              />
            </div>
            <dl className="mt-4 space-y-2 border-t border-slate-200 pt-3 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-slate-600">Total invoiced</dt><dd className="font-mono font-medium tabular-nums text-slate-900">&#8377;{totalAmount.toFixed(2)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-slate-600">Amount paid</dt><dd className="font-mono font-medium tabular-nums text-slate-900">&#8377;{paidAmount.toFixed(2)}</dd></div>
            </dl>
          </div>

          {canCollectPayment && !isPatient && (
            <div className="flex items-center gap-3 border-t border-slate-200 pt-4">
              <div className="shrink-0 rounded-lg border border-slate-200 bg-white p-1.5">
                <QRCodeSVG value={portalUrl} size={56} level="L" />
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="flex items-center gap-1 text-xs font-semibold text-slate-800">
                  <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                  Patient payment link
                </p>
                {portalHostLabel && (
                  <p className="truncate text-[11px] text-slate-600" title={portalUrl}>
                    {isLocalOnlyLink ? 'Set VITE_PUBLIC_APP_URL for mobile access' : isLanOnlyLink ? portalHostLabel + ' (Same Wi-Fi only)' : portalHostLabel}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => copyToClipboard(portalUrl, 'portal', 'Patient Payment Link')}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50"
                  >
                    {copiedType === 'portal' ? <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                    Copy link
                  </button>
                  <Link
                    to={appendPortalToken('/pay/' + invoice.id, portalToken || invoice.portal_token || invoice.portalToken)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-teal-700 px-2.5 text-xs font-medium text-white transition-colors hover:bg-teal-800"
                  >
                    Open
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
      {/* Patient Lifetime Account Overview */}
      {patientSummary && (
        <section className="card-surface rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Layers className="w-5 h-5 text-teal-800 flex-shrink-0" aria-hidden="true" />
            <div>
              <h2 className="text-xs font-bold text-teal-950">
                Patient Account Summary (All Visits)
              </h2>
              <p className="text-[11px] text-teal-800">
                Across {patientSummary.totalVisits} recorded hospital visit(s)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
            <div>
              <span className="text-slate-700">Total Billed:</span>
              <span className="ml-1.5 font-bold font-mono tabular-nums text-slate-900">
                ₹{Number(patientSummary.totalInvoiced || 0).toFixed(2)}
              </span>
            </div>
            <div>
              <span className="text-slate-700">Total Settled:</span>
              <span className="ml-1.5 font-bold font-mono tabular-nums text-emerald-800">
                ₹{Number(patientSummary.totalPaid || 0).toFixed(2)}
              </span>
            </div>
            <div>
              <span className="text-slate-700">Net Due:</span>
              <span className="ml-1.5 font-semibold font-mono tabular-nums text-red-700">
                ₹{Number(patientSummary.totalBalanceDue || 0).toFixed(2)}
              </span>
            </div>
          </div>
        </section>
      )}

      {canAddItems && invoice.patient_id && (
        <UnbilledChargesPanel
          patientId={invoice.patient_id}
          alreadyAddedSourceIds={lineItems.map((it) => it.source_id).filter(Boolean)}
          onAddCharge={(item) => handleImportSuggestedCharges([item])}
          onAddAll={handleImportSuggestedCharges}
          disabled={actionLoading}
          title="Import Pending Clinical, Lab & Pharmacy Charges to This Invoice"
        />
      )}

      {/* Line Items Table */}
      <section className="card-surface rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <Tag className="w-4 h-4 text-teal-700" aria-hidden="true" />
            Itemized Charges ({lineItems.length})
          </h2>
          {canAddItems && (
            <span className="text-xs text-teal-800 font-medium">
              {isDraft
                ? 'Draft mode: add charges before issuing invoice'
                : 'Issued invoice: additional unbilled charges can still be appended'}
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[620px]">
            <caption className="sr-only">Invoice line items</caption>
            <thead>
              <tr className="border-b border-slate-200 text-slate-700 font-semibold text-xs">
                <th scope="col" className="py-3 px-3">Type</th>
                <th scope="col" className="py-3 px-3">Description</th>
                <th scope="col" className="py-3 px-3">Reference</th>
                <th scope="col" className="py-3 px-3 text-center">Qty</th>
                <th scope="col" className="py-3 px-3 text-right">Unit Price (₹)</th>
                <th scope="col" className="py-3 px-3 text-right">Line Total (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lineItems.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-600 italic">
                    No line items attached yet.
                  </td>
                </tr>
              ) : (
                lineItems.map((item, idx) => {
                  const typeKey = item.charge_type || item.category || 'misc';
                  const typeStyle = CHARGE_BADGE_COLORS[typeKey] || CHARGE_BADGE_COLORS.misc;
                  return (
                    <tr key={item.id || idx} className="hover:bg-slate-50/70">
                      <td className="py-3 px-3">
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider border font-mono ${typeStyle}`}>
                          {typeKey}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-semibold text-slate-900">{item.description}</td>
                      <td className="py-3 px-3 font-mono text-[11px] text-slate-600">
                        {item.source_id ? (
                          <span className="truncate max-w-xs inline-block" title={item.source_id}>
                            {formatShortId(item.source_id, 12)}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center font-mono tabular-nums">{item.quantity}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        ₹{Number(item.unit_price ?? item.unitPrice ?? 0).toFixed(2)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                        ₹{Number(item.line_total ?? item.total ?? (item.quantity * (item.unit_price ?? 0))).toFixed(2)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="pt-4 border-t border-slate-100 flex justify-end">
          <div className="w-full sm:w-72 space-y-2 text-xs">
            <div className="flex justify-between text-slate-700">
              <span>Subtotal:</span>
              <span className="font-mono tabular-nums font-bold text-slate-900">₹{subtotal.toFixed(2)}</span>
            </div>
            {discountAmount > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Discount:</span>
                <span className="font-mono tabular-nums font-bold">-₹{discountAmount.toFixed(2)}</span>
              </div>
            )}
            {taxAmount > 0 && (
              <div className="flex justify-between text-slate-700">
                <span>Tax:</span>
                <span className="font-mono tabular-nums font-bold">+₹{taxAmount.toFixed(2)}</span>
              </div>
            )}
            <div className="pt-2 border-t border-slate-200 flex justify-between text-sm font-semibold text-slate-900">
              <span>Total invoiced:</span>
              <span className="font-mono tabular-nums text-teal-800">₹{totalAmount.toFixed(2)}</span>
            </div>
          </div>
        </div>
      </section>

      {/* Payment History Table */}
      <section className="card-surface rounded-xl p-5 sm:p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
          <Receipt className="w-4 h-4 text-teal-700" aria-hidden="true" />
          Payment History ({payments.length})
        </h2>

        {payments.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-600 border border-dashed border-slate-300 rounded-xl">
            No payments recorded yet for this invoice.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[620px]">
              <caption className="sr-only">Recorded payments for this invoice</caption>
              <thead>
                <tr className="border-b border-slate-200 text-slate-700 font-semibold text-xs">
                  <th scope="col" className="py-2.5 px-3">Date &amp; Time</th>
                  <th scope="col" className="py-2.5 px-3">Method</th>
                  <th scope="col" className="py-2.5 px-3">Reference / Txn ID</th>
                  <th scope="col" className="py-2.5 px-3">Staff ID</th>
                  <th scope="col" className="py-2.5 px-3 text-right">Amount (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.map((p, idx) => (
                  <tr key={p.id || idx} className="hover:bg-slate-50/70">
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-700">
                      {p.paid_at ? new Date(p.paid_at).toLocaleString('en-IN') : 'Recent'}
                    </td>
                    <td className="py-3 px-3">
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-teal-50 text-teal-900 border border-teal-200 font-mono">
                        {p.method}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-800">{p.reference_no || 'N/A'}</td>
                    <td className="py-3 px-3 font-mono text-[11px] text-slate-600">
                      {p.collected_by ? formatShortId(p.collected_by, 12) : 'Desk #1'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-emerald-700">
                      ₹{Number(p.amount).toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Add Line Item Accessible Modal */}
      <Modal
        isOpen={isAddItemOpen}
        onClose={() => setIsAddItemOpen(false)}
        closeDisabled={actionLoading}
        title="Add Line Item to Invoice"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleAttachItem} className="space-y-4">
          {addItemError && (
            <div
              role="alert"
              className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 text-red-800 text-xs rounded-xl"
            >
              <AlertCircle className="w-4 h-4 flex-shrink-0 text-red-600" aria-hidden="true" />
              <span>{addItemError}</span>
            </div>
          )}

          <div>
            <label htmlFor="draft-charge-type" className="block text-sm font-medium text-slate-800 mb-1">
              Charge Type
            </label>
            <select
              id="draft-charge-type"
              value={newItem.charge_type}
              onChange={(e) => setNewItem({ ...newItem, charge_type: e.target.value })}
              className="w-full p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/30"
            >
              {CHARGE_TYPES.map((ct) => (
                <option key={ct.value} value={ct.value}>
                  {ct.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="draft-item-desc" className="block text-sm font-medium text-slate-800 mb-1">
              Description / Medication / Test
            </label>
            <CatalogAutocomplete
              id="draft-item-desc"
              value={newItem.description}
              chargeType={newItem.charge_type}
              onChange={(val) => setNewItem((prev) => ({ ...prev, description: val }))}
              onSelect={(cat) => {
                setNewItem((prev) => ({
                  ...prev,
                  description: cat.name,
                  charge_type: cat.charge_type || prev.charge_type,
                  unit_price: cat.unit_price !== undefined ? cat.unit_price : prev.unit_price,
                  source_id: cat.source_id || cat.id || prev.source_id,
                }));
              }}
              placeholder="Search medicine, test, or consult..."
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="draft-item-qty" className="block text-sm font-medium text-slate-800 mb-1">
                Quantity
              </label>
              <input
                id="draft-item-qty"
                type="number"
                min="1"
                step="1"
                value={newItem.quantity}
                onChange={(e) => setNewItem({ ...newItem, quantity: e.target.value })}
                className="w-full p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/30"
              />
            </div>
            <div>
              <label htmlFor="draft-item-price" className="block text-sm font-medium text-slate-800 mb-1">
                Unit Price (₹)
              </label>
              <input
                id="draft-item-price"
                type="number"
                min="0"
                step="0.5"
                value={newItem.unit_price}
                onChange={(e) => setNewItem({ ...newItem, unit_price: e.target.value })}
                className="w-full p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/30"
              />
            </div>
          </div>

          <div>
            <label htmlFor="draft-item-ref" className="block text-sm font-medium text-slate-800 mb-1">
              Reference Code (Optional)
            </label>
            <input
              id="draft-item-ref"
              type="text"
              placeholder="e.g. Lab order ID or Consultation ID"
              value={newItem.source_id}
              onChange={(e) => setNewItem({ ...newItem, source_id: e.target.value })}
              className="w-full p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/30"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              disabled={actionLoading}
              onClick={() => setIsAddItemOpen(false)}
              className="px-4 py-2.5 border border-slate-300 text-slate-700 rounded-xl text-xs font-semibold hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={actionLoading}
              className="px-5 py-2.5 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-bold disabled:opacity-50"
            >
              {actionLoading ? 'Adding…' : 'Attach Charge'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        isOpen={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        onConfirm={handleConfirmAction}
        loading={actionLoading}
        variant={confirmAction === 'cancel' ? 'danger' : 'primary'}
        title={confirmAction === 'issue' ? 'Issue Hospital Invoice?' : 'Cancel Hospital Invoice?'}
        message={
          confirmAction === 'issue'
            ? 'Once issued, line items will be locked and counter or online payments can be collected for this invoice.'
            : 'Are you sure you want to cancel this invoice? Cancelled invoices cannot be issued or collected.'
        }
        confirmLabel={confirmAction === 'issue' ? 'Issue Invoice' : 'Yes, Cancel Invoice'}
      />

      {isPayModalOpen && (
        <PaymentModal
          isOpen={isPayModalOpen}
          onClose={() => setIsPayModalOpen(false)}
          portalToken={isAuthenticated ? '' : portalToken}
          bill={{
            _id: invoice.id,
            id: invoice.id,
            billNumber: `#${String(invoice.id).slice(0, 8)}`,
            balanceDue,
            amountPaid: paidAmount,
            total_amount: totalAmount,
            patient: {
              name: patientFullName,
              patientId: patientUhid,
              phone: patient.phone,
              email: patient.email,
            },
          }}
          onPaymentSuccess={handlePaymentSuccess}
          onPrintReceipt={() => navigate(`/bills/${invoice.id}/receipt`)}
        />
      )}

      {showCelebration && (
        <PaymentSuccessOverlay
          isVisible={showCelebration}
          bill={{
            id: invoice.id,
            billNumber: `#${String(invoice.id).slice(0, 8)}`,
            patient: {
              name: patientFullName,
              patientId: patientUhid,
            },
          }}
          paymentAmount={lastPaidAmount}
          onViewReceipt={() => navigate(`/bills/${invoice.id}/receipt`)}
          onClose={() => setShowCelebration(false)}
        />
      )}
    </PageTransition>
  );
}
