import React, { useEffect, useState, useCallback } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { getBills, issueInvoice, getErrorMessage } from '../api/billApi';
import StatusBadge from '../components/StatusBadge';
import PendingBillingEncounters from '../components/PendingBillingEncounters';
import PaymentModal from '../components/PaymentModal';
import PaymentSuccessOverlay from '../components/common/PaymentSuccessOverlay';
import { PageTransition, TableRowSkeleton } from '../components/common/Animations';
import { useToast } from '../components/common/Toast';
import { useAuth } from '../context/AuthContext';
import { dispatchBillViaWhatsApp } from '../utils/whatsappUtils';
import {
  getPatientName,
  getPatientUhid,
  getInvoiceAmounts,
  formatShortId,
} from '../utils/invoiceHelpers';
import {
  Search,
  PlusCircle,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileSpreadsheet,
  AlertCircle,
  MessageSquare,
  X,
  RefreshCw,
  CreditCard,
} from 'lucide-react';

const STATUS_TABS = [
  { id: '', label: 'All invoices' },
  { id: 'draft', label: 'Draft' },
  { id: 'issued', label: 'Awaiting payment' },
  { id: 'partially_paid', label: 'Payment remaining' },
  { id: 'paid', label: 'Paid in full' },
  { id: 'cancelled', label: 'Cancelled' },
];

function getInitials(name) {
  const parts = String(name || 'P').trim().split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return parts[0].slice(0, 2).toUpperCase();
}

export default function BillList() {
  const toast = useToast();
  const navigate = useNavigate();
  const { canMutateBilling } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialStatus = STATUS_TABS.some((t) => t.id === (searchParams.get('status') || ''))
    ? searchParams.get('status') || ''
    : '';
  const initialSearch = (searchParams.get('search') || '').trim();

  const [bills, setBills] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters State
  const [search, setSearch] = useState(initialSearch);
  const [appliedSearch, setAppliedSearch] = useState(initialSearch);
  const [status, setStatus] = useState(initialStatus);
  const [page, setPage] = useState(1);

  // Quick Collect Payment Modal State
  const [activePayBill, setActivePayBill] = useState(null);
  const [issuingBillId, setIssuingBillId] = useState('');
  const [celebrationData, setCelebrationData] = useState(null);

  // Sync URL status/search params when clicking deep links from Dashboard or clinical portals
  useEffect(() => {
    const paramStatus = searchParams.get('status') || '';
    const paramSearch = (searchParams.get('search') || '').trim();
    if (STATUS_TABS.some((t) => t.id === paramStatus) && paramStatus !== status) {
      setStatus(paramStatus);
      setPage(1);
    }
    if (paramSearch !== appliedSearch) {
      setSearch(paramSearch);
      setAppliedSearch(paramSearch);
      setPage(1);
    }
  }, [searchParams]);

  const fetchBills = useCallback(async (overrides = {}) => {
    const activePage = overrides.page ?? page;
    const activeStatus = overrides.status !== undefined ? overrides.status : status;
    const activeSearch = overrides.search !== undefined ? overrides.search : appliedSearch;

    try {
      setLoading(true);
      setError('');
      const params = {
        page: activePage,
        limit: 10,
        status: activeStatus || undefined,
        search: activeSearch.trim() || undefined,
      };

      const res = await getBills(params);
      setBills(res.bills || []);
      setTotal(res.total || 0);
      setTotalPages(res.totalPages || 1);
    } catch (err) {
      setError(
        err?.response?.status === 401 || err?.response?.status === 403
          ? 'Your HIMS session is missing or expired. Sign in to HIMS, then reload the billing desk.'
          : getErrorMessage(err) || 'Could not fetch invoices. Check the API connection and try again.'
      );
    } finally {
      setLoading(false);
    }
  }, [page, status, appliedSearch]);

  useEffect(() => {
    fetchBills();
  }, [fetchBills]);

  const selectStatusTab = (nextStatus) => {
    setStatus(nextStatus);
    setPage(1);
    const nextParams = {};
    if (nextStatus) nextParams.status = nextStatus;
    if (appliedSearch) nextParams.search = appliedSearch;
    setSearchParams(nextParams, { replace: true });
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    const trimmed = search.trim();
    setPage(1);
    setAppliedSearch(trimmed);
    const nextParams = {};
    if (status) nextParams.status = status;
    if (trimmed) nextParams.search = trimmed;
    setSearchParams(nextParams, { replace: true });
  };

  const resetFilters = () => {
    setSearch('');
    setAppliedSearch('');
    setStatus('');
    setPage(1);
    setSearchParams({}, { replace: true });
    if (status === '' && page === 1 && appliedSearch === '') {
      fetchBills({ page: 1, status: '', search: '' });
    }
  };

  const handleWhatsAppDispatch = (invoice) => {
    const patientName = getPatientName(invoice.patient);
    const result = dispatchBillViaWhatsApp(invoice, true);
    if (!result.success) {
      toast.warning(
        `No phone number is saved for ${patientName}. Update patient contact details first.`,
        'Phone Missing'
      );
      return;
    }
    if (!result.popupOpened) {
      toast.info(
        'Pop-up was blocked by the browser. Open the invoice details page to copy or open the link.',
        'Allow Pop-ups'
      );
      return;
    }
    toast.success(`Opening WhatsApp for ${patientName} (+${result.phone}).`, 'WhatsApp Ready');
  };

  const handleIssueAndPay = async (billRow) => {
    const billId = billRow.id || billRow._id;
    try {
      setIssuingBillId(billId);
      const issued = await issueInvoice(billId);
      await fetchBills();
      setActivePayBill({
        ...billRow,
        ...(issued && typeof issued === 'object' ? issued : {}),
        id: billId,
        status: issued?.status || 'issued',
      });
    } catch (err) {
      toast.error(getErrorMessage(err) || 'Could not issue draft invoice.');
    } finally {
      setIssuingBillId('');
    }
  };

  const handleQuickPaySuccess = async (paidAmt) => {
    const settledBill = activePayBill;
    setActivePayBill(null);
    setCelebrationData({
      bill: {
        id: settledBill.id,
        billNumber: settledBill.billNumber || `#${String(settledBill.id).slice(0, 8)}`,
        patient: settledBill.patient,
      },
      amount: paidAmt,
    });
    await fetchBills();
  };

  return (
    <PageTransition className="max-w-7xl mx-auto space-y-5 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-950 tracking-tight">
            Invoices
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Showing <span className="font-mono font-semibold text-slate-900">{total}</span> matching{' '}
            {total === 1 ? 'invoice' : 'invoices'}
            {status ? ` in ${STATUS_TABS.find((t) => t.id === status)?.label || status}` : ''}
          </p>
        </div>
        {canMutateBilling && (
          <Link
            to="/bills/new"
            className="inline-flex min-h-[40px] items-center gap-2 px-4 bg-teal-700 hover:bg-teal-800 text-white rounded-lg text-sm font-medium transition-colors"
          >
            <PlusCircle className="w-4 h-4" aria-hidden="true" />
            New invoice
          </Link>
        )}
      </div>

      <PendingBillingEncounters
        onInvoiceCreated={fetchBills}
        onCollectPayment={(issued) => setActivePayBill(issued)}
      />

      {/* Filter Tabs + Search Row */}
      <div className="card-surface p-4 rounded-xl space-y-3.5">
        <div
          role="tablist"
          aria-label="Filter invoices by status"
          className="segmented-bar"
        >
          {STATUS_TABS.map((tab) => {
            const isActive = status === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => selectStatusTab(tab.id)}
                className={`segmented-tab ${isActive ? 'active' : ''}`}
              >
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <label htmlFor="invoice-directory-search" className="sr-only">
              Search invoices by UHID, patient name, or invoice ID
            </label>
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              id="invoice-directory-search"
              type="text"
              placeholder="Search by UHID (e.g. HIMS-2026-00001), patient name, or invoice ID…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="field-control w-full pl-9 pr-9 py-2"
            />
            {search && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  if (appliedSearch) {
                    setAppliedSearch('');
                    setPage(1);
                    setSearchParams(status ? { status } : {}, { replace: true });
                  }
                }}
                aria-label="Clear search query"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex gap-2">
            <button
              type="submit"
              className="min-h-[42px] px-4 py-2 bg-slate-900 text-white rounded-lg text-xs font-medium hover:bg-slate-800 transition-colors"
            >
              Search
            </button>
            <button
              type="button"
              onClick={resetFilters}
              className="min-h-[42px] px-4 py-2 border border-slate-300 text-slate-700 rounded-lg text-xs font-medium hover:bg-slate-50 transition-colors"
            >
              Reset
            </button>
          </div>
        </form>
      </div>

      {error && (
        <div
          role="alert"
          className="p-4 bg-red-50 border border-red-200 text-red-900 text-xs rounded-xl flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0 text-red-600" aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchBills()}
            className="inline-flex items-center gap-1 px-3 py-1.5 bg-red-700 text-white rounded-lg font-medium hover:bg-red-800"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Retry
          </button>
        </div>
      )}

      {/* Invoices Table */}
      <div className="card-surface rounded-xl overflow-hidden">
        {loading ? (
          <div role="status" aria-busy="true" aria-label="Loading billing registry" className="overflow-x-auto">
            <table className="w-full">
              <tbody>
                <TableRowSkeleton cols={7} />
                <TableRowSkeleton cols={7} />
                <TableRowSkeleton cols={7} />
                <TableRowSkeleton cols={7} />
                <TableRowSkeleton cols={7} />
              </tbody>
            </table>
          </div>
        ) : bills.length === 0 ? (
          <div className="p-14 text-center text-slate-600">
            <FileSpreadsheet className="w-10 h-10 mx-auto mb-2.5 text-slate-400" aria-hidden="true" />
            <p className="text-sm font-semibold text-slate-900">No matching invoices found</p>
            <p className="text-xs text-slate-500 mt-1">
              {appliedSearch || status
                ? 'Try clearing search terms or switching the status filter.'
                : 'Create your first hospital invoice to get started.'}
            </p>
            {(appliedSearch || status) && (
              <button
                type="button"
                onClick={resetFilters}
                className="mt-4 px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-lg text-xs font-medium transition-colors"
              >
                Reset all filters
              </button>
            )}
          </div>
        ) : (
          <>
          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-700 min-w-[780px]">
              <caption className="sr-only">Hospital invoices directory</caption>
              <thead className="bg-slate-50 text-xs font-semibold text-slate-700 border-b border-slate-200">
                <tr>
                  <th scope="col" className="px-6 py-3.5">Invoice ID</th>
                  <th scope="col" className="px-6 py-3.5">Patient &amp; UHID</th>
                  <th scope="col" className="px-6 py-3.5">Visit Date</th>
                  <th scope="col" className="px-6 py-3.5">Status</th>
                  <th scope="col" className="px-6 py-3.5 text-right font-bold text-slate-800">Total (₹)</th>
                  <th scope="col" className="px-6 py-3.5 text-right font-bold text-slate-800">Paid (₹)</th>
                  <th scope="col" className="px-6 py-3.5 text-right font-bold text-slate-800">Balance Due (₹)</th>
                  <th scope="col" className="px-6 py-3.5 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bills.map((b) => {
                  const billId = b.id || b._id;
                  const patientName = getPatientName(b.patient);
                  const uhid = getPatientUhid(b.patient);
                  const { totalAmount, paidAmount, balanceDue } = getInvoiceAmounts(b);
                  const visitDateStr =
                    b.visit_date || (b.created_at || b.createdAt ? String(b.created_at || b.createdAt).slice(0, 10) : '—');
                  const isCancelled = b.status === 'cancelled';
                  const canQuickPay =
                    canMutateBilling &&
                    (b.status === 'issued' || b.status === 'finalized' || b.status === 'partially_paid') &&
                    balanceDue > 0.01;
                  const paidPct = totalAmount > 0 ? Math.min(100, Math.round((paidAmount / totalAmount) * 100)) : 0;

                  return (
                    <tr key={billId} className="hover:bg-teal-50/35 transition-colors">
                      <td className="px-6 py-4 font-mono font-bold text-slate-900">
                        <Link to={`/bills/${billId}`} className="hover:text-teal-700">
                          {b.billNumber || `#${formatShortId(billId)}`}
                        </Link>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2.5">
                          <span
                            aria-hidden="true"
                            className="w-7 h-7 rounded-lg bg-teal-50 border border-teal-200/80 text-teal-800 font-bold text-[11px] flex items-center justify-center flex-shrink-0"
                          >
                            {getInitials(patientName)}
                          </span>
                          <div>
                            <div className="font-bold text-slate-900">{patientName}</div>
                            <div className="text-[11px] text-teal-700 font-mono">UHID: {uhid}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 font-mono tabular-nums text-slate-600">{visitDateStr}</td>
                      <td className="px-6 py-4">
                        <div className="space-y-1">
                          <StatusBadge status={b.status} />
                          {b.status === 'partially_paid' && (
                            <div className="w-24 h-1 bg-amber-100 rounded-full overflow-hidden">
                              <div className="h-full bg-amber-600 rounded-full" style={{ width: `${paidPct}%` }} />
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4 text-right font-mono tabular-nums font-bold text-slate-900">
                        ₹{totalAmount.toFixed(2)}
                      </td>
                      <td className="px-6 py-4 text-right font-mono tabular-nums font-bold text-emerald-700">
                        ₹{paidAmount.toFixed(2)}
                      </td>
                      <td className="px-6 py-4 text-right font-mono tabular-nums font-bold">
                        {isCancelled ? (
                          <span className="text-slate-500 font-medium">—</span>
                        ) : balanceDue > 0.01 ? (
                          <span className="text-red-700">₹{balanceDue.toFixed(2)}</span>
                        ) : (
                          <span className="text-emerald-700">Settled</span>
                        )}
                      </td>
                      <td className="px-6 py-4 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          {canQuickPay && (
                            <button
                              type="button"
                              onClick={() => setActivePayBill({ ...b, id: billId })}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-teal-700 hover:bg-teal-800 text-white rounded-lg text-xs font-bold transition-colors"
                              title="Collect counter or Razorpay payment"
                            >
                              <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
                              Pay
                            </button>
                          )}
                          {canMutateBilling && b.status === 'draft' && (
                            <button
                              type="button"
                              disabled={issuingBillId === billId}
                              onClick={() => handleIssueAndPay(b)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-teal-700 hover:bg-teal-800 text-white rounded-lg text-xs font-bold transition-colors disabled:opacity-50"
                              title="Issue draft bill and open payment in one click"
                            >
                              <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
                              {issuingBillId === billId ? 'Issuing…' : 'Issue & Pay'}
                            </button>
                          )}
                          <Link
                            to={`/bills/${billId}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-bold transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                            View
                          </Link>
                          <button
                            type="button"
                            onClick={() => handleWhatsAppDispatch(b)}
                            aria-label={`Send invoice for ${patientName} via WhatsApp`}
                            className="p-2 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 transition-colors"
                            title="Send invoice & payment link via WhatsApp"
                          >
                            <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="divide-y divide-slate-100 lg:hidden">
            {bills.map((b) => {
              const billId = b.id || b._id;
              const patientName = getPatientName(b.patient);
              const { totalAmount, paidAmount, balanceDue } = getInvoiceAmounts(b);
              const visitDateStr =
                b.visit_date || (b.created_at || b.createdAt ? String(b.created_at || b.createdAt).slice(0, 10) : '—');
              const canQuickPay =
                canMutateBilling &&
                ['issued', 'finalized', 'partially_paid'].includes(b.status) &&
                balanceDue > 0.01;
              return (
                <article key={billId} className="p-4 space-y-3">
                  <div className="flex justify-between items-start gap-2">
                    <div className="min-w-0">
                      <Link to={`/bills/${billId}`} className="font-bold text-base text-slate-900">
                        {patientName}
                      </Link>
                      <p className="text-xs text-slate-600 truncate font-mono">
                        {getPatientUhid(b.patient)} · {b.billNumber || `#${formatShortId(billId)}`} · {visitDateStr}
                      </p>
                    </div>
                    <StatusBadge status={b.status} />
                  </div>
                  <div className="flex justify-between text-xs sm:text-sm">
                    <span className="text-slate-600">
                      Total <strong className="font-mono text-slate-900">₹{totalAmount.toFixed(2)}</strong>
                      {paidAmount > 0 ? ` · Paid ₹${paidAmount.toFixed(2)}` : ''}
                    </span>
                    <span className={balanceDue > 0.01 ? 'font-bold text-amber-800 font-mono' : 'font-semibold text-emerald-700'}>
                      {balanceDue > 0.01 ? `Due ₹${balanceDue.toFixed(2)}` : 'Paid in full'}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    {canQuickPay && (
                      <button
                        type="button"
                        onClick={() => setActivePayBill({ ...b, id: billId })}
                        className="min-h-[44px] flex-1 rounded-xl bg-teal-700 text-white text-xs font-bold"
                      >
                        Collect payment
                      </button>
                    )}
                    {canMutateBilling && b.status === 'draft' && (
                      <button
                        type="button"
                        disabled={issuingBillId === billId}
                        onClick={() => handleIssueAndPay(b)}
                        className="min-h-[44px] flex-1 rounded-xl bg-teal-700 text-white text-xs font-bold disabled:opacity-50"
                      >
                        {issuingBillId === billId ? 'Issuing…' : 'Issue & Pay'}
                      </button>
                    )}
                    <Link
                      to={`/bills/${billId}`}
                      className="min-h-[44px] flex-1 rounded-xl border border-slate-300 flex items-center justify-center text-xs font-bold text-slate-800"
                    >
                      View invoice
                    </Link>
                    {canMutateBilling && (
                      <button
                        type="button"
                        onClick={() => handleWhatsAppDispatch(b)}
                        aria-label={`Send WhatsApp to ${patientName}`}
                        className="min-h-[44px] min-w-[44px] rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 flex items-center justify-center"
                      >
                        <MessageSquare className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          </>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100">
            <span className="text-xs text-slate-600 font-medium">
              Page {page} of {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                aria-label="Previous page"
                className="p-2 border border-slate-300 rounded-xl hover:bg-slate-50 disabled:opacity-40 text-slate-700"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                aria-label="Next page"
                className="p-2 border border-slate-300 rounded-xl hover:bg-slate-50 disabled:opacity-40 text-slate-700"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Quick Settlement Modal directly from Directory */}
      {activePayBill && (
        <PaymentModal
          isOpen={Boolean(activePayBill)}
          onClose={() => setActivePayBill(null)}
          bill={activePayBill}
          onPaymentSuccess={handleQuickPaySuccess}
          onPrintReceipt={() => navigate(`/bills/${activePayBill.id}/receipt`)}
        />
      )}

      {celebrationData && (
        <PaymentSuccessOverlay
          isVisible={Boolean(celebrationData)}
          bill={celebrationData.bill}
          paymentAmount={celebrationData.amount}
          onViewReceipt={() => navigate(`/bills/${celebrationData.bill.id}/receipt`)}
          onClose={() => setCelebrationData(null)}
        />
      )}
    </PageTransition>
  );
}
