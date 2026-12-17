import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getStats, getBills, issueInvoice, getErrorMessage } from '../api/billApi';
import StatusBadge from '../components/StatusBadge';
import PendingBillingEncounters from '../components/PendingBillingEncounters';
import PaymentModal from '../components/PaymentModal';
import PaymentSuccessOverlay from '../components/common/PaymentSuccessOverlay';
import { useToast } from '../components/common/Toast';
import { PageTransition, StatCardSkeleton, TableRowSkeleton } from '../components/common/Animations';
import { useAuth } from '../context/AuthContext';
import {
  getPatientName,
  getPatientUhid,
  getInvoiceAmounts,
  formatShortId,
} from '../utils/invoiceHelpers';
import {
  Receipt,
  ArrowRight,
  PlusCircle,
  AlertTriangle,
  RefreshCw,
  Printer,
  ArrowUpRight,
  CreditCard,
} from 'lucide-react';

function getInitials(name) {
  const parts = String(name || 'P').trim().split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return parts[0].slice(0, 2).toUpperCase();
}

export default function Dashboard() {
  const { canMutateBilling } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [stats, setStats] = useState(null);
  const [recentBills, setRecentBills] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activePayBill, setActivePayBill] = useState(null);
  const [issuingBillId, setIssuingBillId] = useState('');
  const [celebrationData, setCelebrationData] = useState(null);

  const fetchDashboardData = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const [statsRes, billsRes] = await Promise.all([
        getStats(),
        getBills({ limit: 6, page: 1 }),
      ]);
      setStats(statsRes.data);
      setRecentBills(billsRes.bills || []);
    } catch (err) {
      if (err?.response?.status === 401) {
        setError('Your HIMS session is missing or expired. Sign in to HIMS, then reload the billing desk.');
      } else if (err?.response?.status === 403) {
        setError('Your current role does not have permission to view hospital billing statistics.');
      } else {
        setError(getErrorMessage(err) || 'Could not load billing data. Check the API connection and try again.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  const handleIssueAndPay = async (billRow) => {
    const billId = billRow.id || billRow._id;
    try {
      setIssuingBillId(billId);
      const issued = await issueInvoice(billId);
      await fetchDashboardData();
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

  const handlePaySuccess = async (paidAmt) => {
    const settled = activePayBill;
    setActivePayBill(null);
    if (settled) {
      setCelebrationData({
        bill: {
          id: settled.id || settled._id,
          billNumber: settled.billNumber || `#${String(settled.id || settled._id).slice(0, 8)}`,
          patient: settled.patient,
        },
        amount: paidAmt,
      });
    }
    await fetchDashboardData();
  };

  const todayRevenue = stats?.today?.revenue || 0;
  const todayCount = stats?.today?.count || 0;
  const overallRevenue = stats?.overall?.totalRevenue || 0;
  const totalInvoiced = stats?.overall?.totalInvoiced || 0;
  const totalPendingDue = stats?.overall?.totalPendingDue || 0;
  const totalBills = stats?.overall?.totalBills || 0;

  const paidCount = stats?.byStatus?.paid?.count || 0;
  const finalizedCount = stats?.byStatus?.finalized?.count || 0;
  const partialCount = stats?.byStatus?.partially_paid?.count || 0;
  const draftCount = stats?.byStatus?.draft?.count || 0;
  const cancelledCount = stats?.byStatus?.cancelled?.count || 0;

  const collectionRate = totalInvoiced > 0 ? Math.min(100, Math.round((overallRevenue / totalInvoiced) * 100)) : 0;

  const statusBreakdown = [
    { id: 'paid', label: 'Paid in full', count: paidCount, bar: 'bg-emerald-700', text: 'text-emerald-800' },
    { id: 'partially_paid', label: 'Payment remaining', count: partialCount, bar: 'bg-amber-600', text: 'text-amber-800' },
    { id: 'issued', label: 'Awaiting payment', count: finalizedCount, bar: 'bg-blue-700', text: 'text-blue-800' },
    { id: 'draft', label: 'Draft', count: draftCount, bar: 'bg-slate-400', text: 'text-slate-700' },
    { id: 'cancelled', label: 'Cancelled', count: cancelledCount, bar: 'bg-red-400', text: 'text-red-800' },
  ];

  return (
    <PageTransition className="max-w-7xl mx-auto space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-950 tracking-tight">Billing overview</h1>
          <p className="mt-0.5 text-xs text-slate-500">Review collections and follow up on outstanding invoices.</p>
        </div>
        {canMutateBilling && (
          <Link
            to="/bills/new"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-800 focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
          >
            <PlusCircle className="h-4 w-4" aria-hidden="true" />
            New invoice
          </Link>
        )}
      </div>

      {/* Loading Skeletons */}
      {loading ? (
        <div role="status" aria-busy="true" aria-label="Loading dashboard metrics" className="space-y-6">
          <div className="card-surface grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 rounded-xl">
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
          </div>
          <div className="card-surface rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100">
              <div className="h-4 w-36 animate-shimmer rounded" />
            </div>
              <table className="w-full">
                <tbody>
                  <TableRowSkeleton cols={6} />
                  <TableRowSkeleton cols={6} />
                  <TableRowSkeleton cols={6} />
                </tbody>
              </table>
          </div>
        </div>
      ) : error ? (
        <div
          role="alert"
          className="p-5 bg-red-50 border border-red-200 text-red-900 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-semibold">Dashboard unavailable</h2>
              <p className="text-xs text-red-800 mt-0.5">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={fetchDashboardData}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-red-700 hover:bg-red-800 text-white rounded-lg text-xs font-semibold transition-colors flex-shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Retry
          </button>
        </div>
      ) : (
        <>
          {/* At-a-glance billing totals */}
          <section className="card-surface grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 rounded-xl" aria-label="Billing totals">
            <div className="min-w-0 p-4 sm:p-5">
              <p className="text-sm font-medium text-slate-600">Collected today</p>
              <p className="mt-2 text-xl font-semibold text-slate-950 font-mono tabular-nums">&#8377;{todayRevenue.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
              <p className="mt-1 text-xs text-slate-600">{todayCount} {todayCount === 1 ? 'payment' : 'payments'}</p>
            </div>
            <div className="min-w-0 p-4 sm:p-5">
              <p className="text-sm font-medium text-slate-600">Outstanding balance</p>
              <p className="mt-2 text-xl font-semibold text-slate-950 font-mono tabular-nums">&#8377;{totalPendingDue.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
              <Link
                to={finalizedCount === 0 && partialCount > 0 ? '/bills?status=partially_paid' : '/bills?status=issued'}
                className="mt-1 inline-block text-xs font-medium text-teal-800 hover:underline"
              >
                {finalizedCount + partialCount} invoices to follow up
              </Link>
            </div>
            <div className="min-w-0 p-4 sm:p-5">
              <p className="text-sm font-medium text-slate-600">Revenue collected</p>
              <p className="mt-2 text-xl font-semibold text-slate-950 font-mono tabular-nums">&#8377;{overallRevenue.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
              <p className="mt-1 text-xs text-slate-600">Of &#8377;{totalInvoiced.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} invoiced</p>
            </div>
            <div className="min-w-0 p-4 sm:p-5">
              <p className="text-sm font-medium text-slate-600">Invoices settled</p>
              <p className="mt-2 text-xl font-semibold text-slate-950 font-mono tabular-nums">{paidCount.toLocaleString('en-IN')}</p>
              <p className="mt-1 text-xs text-slate-600">{totalBills.toLocaleString('en-IN')} invoices recorded</p>
            </div>
          </section>
          <PendingBillingEncounters
            maxItems={4}
            onInvoiceCreated={fetchDashboardData}
            onCollectPayment={(issued) => setActivePayBill(issued)}
          />
          {/* Asymmetric 8/4 Workbench Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left (8 cols): Recent Invoices Ledger */}
            <section className="lg:col-span-8 card-surface rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-[15px] font-semibold text-slate-900 tracking-tight">Recent invoices</h2>
                  <p className="text-xs text-slate-500 mt-0.5">Latest billing records across hospital counters</p>
                </div>
                <Link
                  to="/bills"
                  className="text-xs font-medium text-teal-700 hover:text-teal-900 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg hover:bg-teal-50 transition-colors"
                >
                  <span>View all bills</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
              </div>

              {recentBills.length === 0 ? (
                <div className="p-12 text-center text-slate-600">
                  <Receipt className="w-10 h-10 mx-auto mb-2 text-slate-400" aria-hidden="true" />
                  <p className="text-sm font-bold text-slate-800">No invoices generated yet.</p>
                  {canMutateBilling && (
                    <Link
                      to="/bills/new"
                      className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 bg-teal-700 text-white rounded-xl text-xs font-bold hover:bg-teal-800"
                    >
                      <PlusCircle className="w-4 h-4" aria-hidden="true" />
                      Generate First Invoice
                    </Link>
                  )}
                </div>
              ) : (
                <>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs text-slate-700 min-w-[500px]">
                    <caption className="sr-only">Recent hospital invoices</caption>
                    <thead className="bg-slate-50 text-xs font-semibold text-slate-700 border-b border-slate-200">
                      <tr>
                        <th scope="col" className="px-4 py-3">Patient &amp; Invoice</th>
                        <th scope="col" className="px-4 py-3 whitespace-nowrap">Visit Date</th>
                        <th scope="col" className="px-4 py-3">Status</th>
                        <th scope="col" className="px-4 py-3 text-right">Total</th>
                        <th scope="col" className="px-4 py-3 text-right">Balance</th>
                        <th scope="col" className="px-4 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {recentBills.map((b) => {
                        const billId = b.id || b._id;
                        const patientName = getPatientName(b.patient);
                        const uhid = getPatientUhid(b.patient);
                        const { totalAmount, balanceDue } = getInvoiceAmounts(b);
                        const visitDateStr =
                          b.visit_date || (b.created_at || b.createdAt ? String(b.created_at || b.createdAt).slice(0, 10) : '—');
                        const isCancelled = b.status === 'cancelled';
                        const isDraft = b.status === 'draft';
                        const canQuickPay =
                          canMutateBilling &&
                          ['issued', 'finalized', 'partially_paid'].includes(b.status) &&
                          balanceDue > 0.01;
                        const canQuickIssuePay = canMutateBilling && isDraft;

                        return (
                          <tr key={billId} className="hover:bg-teal-50/35 transition-colors group">
                            <td className="px-4 py-3.5">
                              <div className="flex items-center gap-2.5">
                                <span
                                  aria-hidden="true"
                                  className="w-8 h-8 rounded-lg bg-teal-50 border border-teal-200/80 text-teal-800 font-bold text-[11px] flex items-center justify-center flex-shrink-0"
                                >
                                  {getInitials(patientName)}
                                </span>
                                <div className="min-w-0">
                                  <Link
                                    to={`/bills/${billId}`}
                                    className="font-bold text-slate-900 hover:text-teal-700 block truncate"
                                  >
                                    {patientName}
                                  </Link>
                                  <div className="text-[11px] text-slate-600 font-mono whitespace-nowrap">
                                    <span className="text-teal-700 font-semibold">{uhid}</span>
                                    <span className="text-slate-400 mx-1">•</span>
                                    <span>{b.billNumber || `#${formatShortId(billId)}`}</span>
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3.5 font-mono tabular-nums text-slate-600 whitespace-nowrap">{visitDateStr}</td>
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <StatusBadge status={b.status} />
                            </td>
                            <td className="px-4 py-3.5 text-right font-bold text-slate-900 font-mono tabular-nums whitespace-nowrap">
                              ₹{totalAmount.toFixed(2)}
                            </td>
                            <td className="px-4 py-3.5 text-right font-mono tabular-nums whitespace-nowrap">
                              {isCancelled ? (
                                <span className="text-[11px] font-medium text-slate-500">—</span>
                              ) : balanceDue > 0.01 ? (
                                <span className="font-bold text-amber-800">₹{balanceDue.toFixed(2)}</span>
                              ) : (
                                <span className="text-[11px] font-bold text-emerald-700">Settled</span>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                {canQuickPay && (
                                  <button
                                    type="button"
                                    onClick={() => setActivePayBill({ ...b, id: billId })}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-bold transition-colors"
                                  >
                                    <CreditCard className="w-3 h-3" aria-hidden="true" />
                                    <span>Pay</span>
                                  </button>
                                )}
                                {canQuickIssuePay && (
                                  <button
                                    type="button"
                                    disabled={issuingBillId === billId}
                                    onClick={() => handleIssueAndPay(b)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-bold transition-colors disabled:opacity-50"
                                  >
                                    <CreditCard className="w-3 h-3" aria-hidden="true" />
                                    <span>{issuingBillId === billId ? 'Issuing…' : 'Issue & Pay'}</span>
                                  </button>
                                )}
                                <Link
                                  to={`/bills/${billId}/receipt`}
                                  aria-label={`Print receipt for ${patientName}`}
                                  title="Print Receipt"
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                                >
                                  <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                                </Link>
                                <Link
                                  to={`/bills/${billId}`}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 group-hover:bg-slate-200 text-slate-800 text-[11px] font-bold transition-colors"
                                >
                                  <span>Open</span>
                                  <ArrowRight className="w-3 h-3" aria-hidden="true" />
                                </Link>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="divide-y divide-slate-100 md:hidden">
                  {recentBills.map((b) => {
                    const billId = b.id || b._id;
                    const patientName = getPatientName(b.patient);
                    const { totalAmount, balanceDue } = getInvoiceAmounts(b);
                    const canQuickPay =
                      canMutateBilling &&
                      ['issued', 'finalized', 'partially_paid'].includes(b.status) &&
                      balanceDue > 0.01;
                    const canQuickIssuePay = canMutateBilling && b.status === 'draft';
                    return (
                      <div key={billId} className="p-4 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <Link to={`/bills/${billId}`} className="font-bold text-sm text-slate-900 truncate block">
                              {patientName}
                            </Link>
                            <p className="text-[11px] text-slate-600 font-mono">
                              {getPatientUhid(b.patient)} • {b.billNumber || `#${formatShortId(billId)}`}
                            </p>
                          </div>
                          <StatusBadge status={b.status} />
                        </div>
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono font-bold text-slate-900">Total ₹{totalAmount.toFixed(2)}</span>
                          <span className={balanceDue > 0.01 ? 'font-mono font-bold text-amber-800' : 'font-bold text-emerald-700'}>
                            {balanceDue > 0.01 ? `Due ₹${balanceDue.toFixed(2)}` : 'Settled'}
                          </span>
                        </div>
                        <div className="flex gap-2">
                          {canQuickPay && (
                            <button
                              type="button"
                              onClick={() => setActivePayBill({ ...b, id: billId })}
                              className="min-h-[40px] flex-1 rounded-xl bg-teal-700 text-white text-xs font-bold flex items-center justify-center gap-1"
                            >
                              <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
                              Pay now
                            </button>
                          )}
                          {canQuickIssuePay && (
                            <button
                              type="button"
                              disabled={issuingBillId === billId}
                              onClick={() => handleIssueAndPay(b)}
                              className="min-h-[40px] flex-1 rounded-xl bg-teal-700 text-white text-xs font-bold flex items-center justify-center gap-1 disabled:opacity-50"
                            >
                              <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
                              {issuingBillId === billId ? 'Issuing…' : 'Issue & Pay'}
                            </button>
                          )}
                          <Link
                            to={`/bills/${billId}`}
                            className="min-h-[40px] flex-1 rounded-xl border border-slate-300 text-slate-800 text-xs font-bold flex items-center justify-center gap-1"
                          >
                            Open <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </Link>
                          <Link
                            to={`/bills/${billId}/receipt`}
                            className="min-h-[40px] px-3 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold flex items-center justify-center"
                            aria-label={`Receipt for ${patientName}`}
                          >
                            <Printer className="w-4 h-4" aria-hidden="true" />
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
                </>
              )}
            </section>

            {/* Right (4 cols): Collection Health + Status Breakdown + Shortcuts */}
            <aside className="lg:col-span-4 space-y-5">
              {/* Settlement Progress & Breakdown */}
              <section className="card-surface rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-[15px] font-semibold text-slate-900 tracking-tight">
                    Settlement health
                  </h2>
                  <span className="font-mono text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded-md tabular-nums">
                    {collectionRate}%
                  </span>
                </div>

                <div>
                  <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden border border-slate-200/70">
                    <div className="h-full rounded-full bg-teal-700" style={{ width: collectionRate + '%' }} />
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-600 mt-1.5 font-mono tabular-nums">
                    <span>Collected: ₹{overallRevenue.toFixed(0)}</span>
                    <span>Pending: ₹{totalPendingDue.toFixed(0)}</span>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 space-y-2.5">
                  <p className="text-sm font-semibold text-slate-800">
                    Invoices by status
                  </p>
                  {statusBreakdown.map((item) => {
                    const pct = totalBills > 0 ? Math.round((item.count / totalBills) * 100) : 0;
                    return (
                      <Link
                        key={item.id}
                        to={`/bills?status=${item.id}`}
                        className="block group rounded-xl p-1.5 -mx-1.5 hover:bg-slate-50 transition-colors"
                      >
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="font-semibold text-slate-800 group-hover:text-teal-800">
                            {item.label}
                          </span>
                          <span className={`font-mono font-bold tabular-nums ${item.text}`}>
                            {item.count}
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                          <div className={`h-full ${item.bar} rounded-full`} style={{ width: pct + '%' }} />
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </section>

              {/* Quick Desk Actions */}
              <section className="card-surface rounded-xl p-5 space-y-2">
                <h2 className="text-[15px] font-semibold text-slate-900">Follow up</h2>
                <div className="divide-y divide-slate-200">
                  <Link
                    to="/bills?status=issued"
                    className="flex items-center justify-between py-3 text-slate-900 hover:text-teal-800 transition-colors"
                  >
                    <div>
                      <p className="text-sm font-medium">Collect pending dues</p>
                      <p className="text-xs text-slate-600">{finalizedCount + partialCount} awaiting settlement</p>
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-slate-500" aria-hidden="true" />
                  </Link>
                  <Link
                    to="/bills?status=draft"
                    className="flex items-center justify-between py-3 text-slate-900 hover:text-teal-800 transition-colors"
                  >
                    <div>
                      <p className="text-sm font-medium">Review draft invoices</p>
                      <p className="text-xs text-slate-600">{draftCount} drafts pending issue</p>
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-slate-500" aria-hidden="true" />
                  </Link>
                </div>
              </section>
            </aside>
          </div>
        </>
      )}
      {activePayBill && (
        <PaymentModal
          isOpen={Boolean(activePayBill)}
          onClose={() => setActivePayBill(null)}
          bill={activePayBill}
          onPaymentSuccess={handlePaySuccess}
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
