import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Stethoscope,
  Pill,
  FlaskConical,
  CreditCard,
  CheckCircle2,
  RefreshCw,
  Clock,
  SlidersHorizontal,
} from 'lucide-react';
import {
  createAndIssueInvoice,
  fetchPendingBillingEncounters,
  getErrorMessage,
} from '../api/billApi';
import { useAuth } from '../context/AuthContext';
import { useToast } from './common/Toast';
import { getClinicDateKey, getInvoiceAmounts, isValidUuid } from '../utils/invoiceHelpers';
import {
  SYNCED_RX_STORAGE_KEY,
  markSyncedConsultationsBilled,
} from '../utils/prescriptionBillingSync';

// Session/in-flight lock prevents React StrictMode double-mounts or concurrent tabs from double-issuing
const autoIssuedFingerprints = new Set();
const inFlightAutoFingerprints = new Set();

function isMedicineCharge(chargeType) {
  return chargeType === 'pharmacy' || chargeType === 'medication';
}

function getItemBadgeStyle(chargeType) {
  if (isMedicineCharge(chargeType)) return 'bg-teal-50 text-teal-800 border-teal-200';
  if (chargeType === 'lab') return 'bg-indigo-50 text-indigo-800 border-indigo-200';
  if (chargeType === 'consultation') return 'bg-amber-50 text-amber-800 border-amber-200';
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

function buildEncounterFingerprint(enc) {
  const keys = (enc.items || [])
    .map((it) => it.source_id || it.id || it.description)
    .filter(Boolean)
    .sort()
    .join(',');
  return `${enc.patient_id}|${enc.visit_date || ''}|${keys}`;
}

function buildLineItemsFromEncounter(enc) {
  return (enc.items || [])
    .filter((it) => String(it.description || '').trim())
    .map((it) => {
      const line = {
        charge_type: it.charge_type || 'pharmacy',
        description: String(it.description || it.name || 'Charge').trim(),
        quantity: Math.max(1, parseInt(it.quantity, 10) || 1),
        unit_price: Math.max(0, Number(it.unit_price || 0)),
      };
      if (isValidUuid(it.source_id)) {
        line.source_id = it.source_id;
      }
      return line;
    });
}

function markEncounterSyncedAsBilled(enc, invoiceId) {
  const consultIds = (enc.items || []).map((i) => i.consultation_id).filter(Boolean);
  const sourceIds = (enc.items || []).flatMap((i) => [i.source_id, i.id]).filter(Boolean);
  markSyncedConsultationsBilled({
    patient_id: enc.patient_id,
    consultation_ids: consultIds,
    source_ids: sourceIds,
    invoice_id: invoiceId,
  });
}

export default function PendingBillingEncounters({
  onInvoiceCreated,
  onCollectPayment,
  maxItems = 0,
}) {
  const { user, canMutateBilling } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [encounters, setEncounters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyPatientId, setBusyPatientId] = useState('');

  const loadPending = useCallback(async () => {
    try {
      setLoading(true);
      const list = await fetchPendingBillingEncounters({ role: user?.role || '' });
      const pendingList = Array.isArray(list) ? list : [];

      // Automatically issue ready-to-pay bills for newly synced Doctor prescriptions/consultations
      if (canMutateBilling && pendingList.length > 0) {
        const autoTargets = pendingList.filter((enc) => {
          if (!enc.autoBillable) return false;
          const fp = buildEncounterFingerprint(enc);
          return !autoIssuedFingerprints.has(fp) && !inFlightAutoFingerprints.has(fp);
        });

        if (autoTargets.length > 0) {
          let issuedCount = 0;
          const remaining = [];

          for (const enc of pendingList) {
            const fp = buildEncounterFingerprint(enc);
            const isTarget = autoTargets.includes(enc);
            if (!isTarget) {
              remaining.push(enc);
              continue;
            }

            const lineItems = buildLineItemsFromEncounter(enc);
            if (lineItems.length === 0) {
              remaining.push(enc);
              continue;
            }

            inFlightAutoFingerprints.add(fp);
            try {
              const issued = await createAndIssueInvoice({
                patient_id: enc.patient_id,
                visit_date: enc.visit_date || getClinicDateKey(new Date(), 'Asia/Kolkata'),
                discount_amount: 0,
                tax_amount: 0,
                line_items: lineItems,
              });
              autoIssuedFingerprints.add(fp);
              markEncounterSyncedAsBilled(enc, issued?.id || 'issued');
              issuedCount += 1;
              const { totalAmount } = getInvoiceAmounts(issued);
              toast.success(
                `Auto-issued ready bill for ${enc.patient_name || 'Patient'} (₹${(totalAmount || enc.totalAmount || 0).toFixed(2)}) — ready for payment.`,
                'Auto-Billed from Prescription'
              );
            } catch (err) {
              if (err?.draftInvoice?.id) {
                markEncounterSyncedAsBilled(enc, err.draftInvoice.id);
              }
              remaining.push(enc);
            } finally {
              inFlightAutoFingerprints.delete(fp);
            }
          }

          setEncounters(remaining);
          if (issuedCount > 0 && onInvoiceCreated) {
            onInvoiceCreated();
          }
          return;
        }
      }

      setEncounters(pendingList);
    } catch {
      setEncounters([]);
    } finally {
      setLoading(false);
    }
  }, [user?.role, canMutateBilling, onInvoiceCreated, toast]);

  useEffect(() => {
    loadPending();
  }, [loadPending]);

  useEffect(() => {
    const onStorage = (e) => {
      if (!e.key || e.key === SYNCED_RX_STORAGE_KEY) {
        loadPending();
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [loadPending]);

  const handleDirectBill = async (encounter, openPayment = true) => {
    if (!canMutateBilling || !encounter?.patient_id) return;
    const lineItems = buildLineItemsFromEncounter(encounter);
    if (lineItems.length === 0) {
      navigate(`/bills/new?patientId=${encounter.patient_id}`);
      return;
    }

    try {
      setBusyPatientId(encounter.patient_id);
      const issued = await createAndIssueInvoice({
        patient_id: encounter.patient_id,
        visit_date: encounter.visit_date || getClinicDateKey(new Date(), 'Asia/Kolkata'),
        discount_amount: 0,
        tax_amount: 0,
        line_items: lineItems,
      });

      autoIssuedFingerprints.add(buildEncounterFingerprint(encounter));
      markEncounterSyncedAsBilled(encounter, issued?.id || 'issued');
      setEncounters((prev) => prev.filter((e) => e.patient_id !== encounter.patient_id));

      if (onInvoiceCreated) {
        onInvoiceCreated(issued);
      }

      const enrichedIssued = {
        ...issued,
        patient: issued?.patient || {
          id: encounter.patient_id,
          name: encounter.patient_name,
          uhid: encounter.patient_uhid,
          phone: encounter.patient_phone,
        },
      };

      if (openPayment && onCollectPayment) {
        onCollectPayment(enrichedIssued);
      } else if (openPayment) {
        navigate(`/bills/${issued.id}?collect=1`);
      } else {
        toast.success(
          `Issued bill for ${encounter.patient_name || 'patient'} — patient & counter can pay now.`,
          'Ready for Payment'
        );
      }
    } catch (err) {
      if (err?.draftInvoice?.id) {
        markEncounterSyncedAsBilled(encounter, err.draftInvoice.id);
        toast.warning('Invoice saved as draft; open it to complete issuing.');
        navigate(`/bills/${err.draftInvoice.id}`);
      } else {
        toast.error(getErrorMessage(err) || 'Could not issue bill from encounter.');
      }
    } finally {
      setBusyPatientId('');
    }
  };

  if (loading && encounters.length === 0) {
    return null;
  }

  if (!loading && encounters.length === 0) {
    return null;
  }

  const visibleEncounters = maxItems > 0 ? encounters.slice(0, maxItems) : encounters;

  return (
    <section
      aria-label="Synced Doctor and Lab Charges Pending Billing"
      className="card-surface rounded-xl border border-teal-200 bg-gradient-to-br from-teal-50/60 via-white to-white overflow-hidden"
    >
      <div className="px-5 py-3.5 border-b border-teal-100 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-teal-700 text-white flex items-center justify-center shrink-0">
            <Stethoscope className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-[14px] font-semibold text-slate-900">
                Unbilled clinical visits
              </h2>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-teal-100 text-teal-900">
                {encounters.length} {encounters.length === 1 ? 'patient' : 'patients'}
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              Synced from Doctor/OPD — collect payment or issue directly in one click (no draft step)
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={loadPending}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-teal-800 hover:bg-teal-100/70 transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Sync now</span>
        </button>
      </div>

      <div className="divide-y divide-slate-200/80">
        {visibleEncounters.map((enc) => {
          const rxCount = enc.items.filter((i) => isMedicineCharge(i.charge_type)).length;
          const labCount = enc.items.filter((i) => i.charge_type === 'lab').length;
          const consultCount = enc.items.filter((i) => i.charge_type === 'consultation').length;
          const isBusy = busyPatientId === enc.patient_id;

          return (
            <div
              key={enc.patient_id}
              className="px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-teal-50/30 transition-colors"
            >
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900">
                    {enc.patient_name || 'Patient'}
                  </span>
                  {enc.patient_uhid && (
                    <span className="text-[11px] font-mono text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">
                      {enc.patient_uhid}
                    </span>
                  )}
                  <span className="text-[11px] text-slate-500 font-mono">
                    {enc.visit_date}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium">
                    {consultCount > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                        <Stethoscope className="w-3 h-3" aria-hidden="true" />
                        {consultCount} consult
                      </span>
                    )}
                    {rxCount > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200">
                        <Pill className="w-3 h-3" aria-hidden="true" />
                        {rxCount} {rxCount === 1 ? 'medicine' : 'medicines'}
                      </span>
                    )}
                    {labCount > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200">
                        <FlaskConical className="w-3 h-3" aria-hidden="true" />
                        {labCount} lab
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {enc.items.slice(0, 5).map((item, idx) => (
                    <span
                      key={item.source_id || `${item.description}-${idx}`}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] ${getItemBadgeStyle(item.charge_type)}`}
                    >
                      <span className="truncate max-w-[200px]">{item.description}</span>
                      <span className="font-mono opacity-80">×{item.quantity || 1}</span>
                      {Number(item.unit_price || 0) > 0 && (
                        <span className="font-mono font-semibold">
                          ₹{(Number(item.unit_price || 0) * Math.max(1, Number(item.quantity || 1))).toFixed(0)}
                        </span>
                      )}
                    </span>
                  ))}
                  {enc.items.length > 5 && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px]">
                      +{enc.items.length - 5} more
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="text-right mr-1">
                  <div className="text-[11px] text-slate-500">Est. Total</div>
                  <div className="text-sm font-mono font-semibold text-slate-900 tabular-nums">
                    &#8377;{Number(enc.totalAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                </div>

                {canMutateBilling ? (
                  <>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDirectBill(enc, true)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 px-3.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold transition-colors disabled:opacity-60"
                    >
                      <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{isBusy ? 'Processing…' : 'Bill & Pay'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDirectBill(enc, false)}
                      title="Issue bill immediately so the patient can pay from their portal or WhatsApp"
                      className="inline-flex min-h-[36px] items-center gap-1.5 px-3 rounded-lg border border-teal-600 text-teal-800 bg-white hover:bg-teal-50 text-xs font-medium transition-colors disabled:opacity-60"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Issue bill</span>
                    </button>
                    <Link
                      to={`/bills/new?patientId=${enc.patient_id}`}
                      aria-label={`Customize invoice items for ${enc.patient_name || 'patient'}`}
                      title="Adjust items or discounts first"
                      className="inline-flex min-h-[36px] items-center justify-center px-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-600 transition-colors"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                    </Link>
                  </>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-medium">
                    {enc.items.length > 0 ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Synced to Billing</span>
                      </>
                    ) : (
                      <>
                        <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Awaiting items</span>
                      </>
                    )}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {maxItems > 0 && encounters.length > maxItems && (
        <div className="px-5 py-2.5 bg-slate-50 border-t border-slate-200 text-right">
          <Link to="/bills" className="text-xs font-medium text-teal-700 hover:underline">
            View all {encounters.length} unbilled clinical visits →
          </Link>
        </div>
      )}
    </section>
  );
}
