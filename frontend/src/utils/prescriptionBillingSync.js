// Bridge for syncing Doctor consultations & prescriptions directly to Module 6 Billing.
// Works alongside backend /api/clinical + /api/pharmacy/drugs so both Admin and Billing
// roles receive pre-priced prescription line items without rebuilding invoices from scratch.

import { fromPaise, getClinicDateKey, roundRupees, toPaise } from './invoiceHelpers.js';

export const SYNCED_RX_STORAGE_KEY = 'hims_synced_rx_billing_v1';
const SYNC_STORAGE_KEY = SYNCED_RX_STORAGE_KEY;

/**
 * Estimates total medication units from clinical frequency + duration_days,
 * unless an explicit positive quantity is provided.
 */
export function estimatePrescriptionQuantity({ frequency = '', duration_days = 0, quantity = null } = {}) {
  const explicitQty = parseInt(quantity, 10);
  if (Number.isInteger(explicitQty) && explicitQty >= 1) {
    return explicitQty;
  }

  const days = parseInt(duration_days, 10);
  const safeDays = Number.isInteger(days) && days >= 1 ? days : 1;
  const freq = String(frequency || '').trim().toUpperCase();

  let dosesPerDay = 1;
  if (!freq) {
    dosesPerDay = 1;
  } else if (/^\d+\s*-\s*\d+\s*-\s*\d+(?:\s*-\s*\d+)?$/.test(freq)) {
    const sum = freq
      .split('-')
      .map((part) => parseInt(part.trim(), 10) || 0)
      .reduce((acc, n) => acc + n, 0);
    dosesPerDay = sum >= 1 ? sum : 1;
  } else if (/\b(QID|4\s*TIMES|FOUR\s*TIMES)\b/.test(freq)) {
    dosesPerDay = 4;
  } else if (/\b(TID|TDS|3\s*TIMES|THREE\s*TIMES|THRICE)\b/.test(freq)) {
    dosesPerDay = 3;
  } else if (/\b(BD|BID|2\s*TIMES|TWO\s*TIMES|TWICE)\b/.test(freq)) {
    dosesPerDay = 2;
  } else if (/\b(OD|HS|SOS|STAT|ONCE|NIGHT|MORNING)\b/.test(freq)) {
    dosesPerDay = 1;
  }

  return Math.max(1, dosesPerDay * safeDays);
}

/**
 * Matches a prescribed drug name against the pharmacy inventory catalog.
 */
export function matchDrugFromCatalog(drugName = '', drugsCatalog = []) {
  const clean = String(drugName || '').trim().toLowerCase();
  if (!clean || !Array.isArray(drugsCatalog) || drugsCatalog.length === 0) {
    return null;
  }

  const exact = drugsCatalog.find(
    (d) =>
      String(d?.name || '').trim().toLowerCase() === clean ||
      String(d?.generic_name || d?.genericName || '').trim().toLowerCase() === clean
  );
  if (exact) return exact;

  return (
    drugsCatalog.find((d) => {
      const name = String(d?.name || '').trim().toLowerCase();
      const generic = String(d?.generic_name || d?.genericName || '').trim().toLowerCase();
      return (name && (name.includes(clean) || clean.includes(name))) ||
        (generic && (generic.includes(clean) || clean.includes(generic)));
    }) || null
  );
}

function readAllSyncedStore() {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(SYNC_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeAllSyncedStore(store) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(SYNC_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Records a doctor's saved consultation and prescribed medications so Billing
 * can auto-populate them without re-entry.
 */
export function saveSyncedConsultationForBilling({
  patient_id,
  patient_name = '',
  patient_uhid = '',
  patient_phone = '',
  consultation_id,
  doctor_name = '',
  chief_complaint = '',
  diagnosis = '',
  consultation_fee = 500,
  prescriptions = [],
  drugsCatalog = [],
  date = getClinicDateKey(new Date(), 'Asia/Kolkata'),
} = {}) {
  if (!patient_id || !consultation_id) return [];

  const pid = String(patient_id).trim();
  const consultId = String(consultation_id).trim();
  const records = [];

  const docSuffix = doctor_name ? ` — ${doctor_name.startsWith('Dr.') ? doctor_name : `Dr. ${doctor_name}`}` : '';
  const topic = chief_complaint || diagnosis || 'OPD Consultation';
  const safeConsultFee = roundRupees(consultation_fee);

  records.push({
    id: consultId,
    source_id: consultId,
    consultation_id: consultId,
    patient_id: pid,
    patient_name,
    patient_uhid,
    patient_phone,
    module: 'clinical',
    charge_type: 'consultation',
    description: `Consultation: ${topic}${docSuffix}`,
    quantity: 1,
    unit_price: safeConsultFee >= 0 ? safeConsultFee : 500,
    date,
    subtitle: diagnosis ? `Dx: ${diagnosis}` : 'OPD Consultation',
  });

  for (let idx = 0; idx < (Array.isArray(prescriptions) ? prescriptions.length : 0); idx += 1) {
    const rx = prescriptions[idx];
    if (!rx?.drug_name) continue;

    const matchedDrug =
      (rx.drug_id &&
        drugsCatalog.find((d) => String(d.id) === String(rx.drug_id))) ||
      matchDrugFromCatalog(rx.drug_name, drugsCatalog);

    const qty = estimatePrescriptionQuantity(rx);
    const unitPrice = roundRupees(rx.unit_price ?? matchedDrug?.price_per_unit ?? matchedDrug?.unit_price ?? 0);
    const sourceId = rx.id ? String(rx.id).trim() : matchedDrug?.id ? String(matchedDrug.id).trim() : '';
    const dedupeKey = sourceId || `rx:${consultId}:${String(rx.drug_name).trim().toLowerCase()}:${idx}`;

    const detailParts = [
      rx.dosage,
      rx.frequency,
      rx.duration_days ? `${rx.duration_days}d` : '',
    ].filter(Boolean);

    records.push({
      id: dedupeKey,
      source_id: sourceId,
      consultation_id: consultId,
      patient_id: pid,
      patient_name,
      patient_uhid,
      patient_phone,
      drug_id: matchedDrug?.id || rx.drug_id || '',
      drug_name: String(rx.drug_name).trim(),
      module: 'pharmacy',
      charge_type: 'pharmacy',
      description: detailParts.length > 0 ? `${rx.drug_name} (${detailParts.join(' · ')})` : String(rx.drug_name).trim(),
      quantity: qty,
      unit_price: unitPrice >= 0 ? unitPrice : 0,
      date,
      subtitle: `Prescribed${docSuffix} • Qty ${qty}${matchedDrug?.unit ? ` ${matchedDrug.unit}` : ''}`,
    });
  }

  const store = readAllSyncedStore();
  const existing = Array.isArray(store[pid]) ? store[pid] : [];
  const filtered = existing.filter((entry) => String(entry.consultation_id || '') !== consultId);
  store[pid] = [...records, ...filtered].slice(0, 60);
  writeAllSyncedStore(store);

  return records;
}

export function getSyncedBillingChargesForPatient(patientId, { includeBilled = false } = {}) {
  if (!patientId) return [];
  const store = readAllSyncedStore();
  const rows = store[String(patientId).trim()];
  if (!Array.isArray(rows)) return [];
  return includeBilled ? rows : rows.filter((r) => r && !r.billed_invoice_id);
}

export function getAllSyncedBillingEntries({ includeBilled = false } = {}) {
  const store = readAllSyncedStore();
  const out = [];
  for (const [pid, rows] of Object.entries(store)) {
    if (!Array.isArray(rows)) continue;
    for (const row of rows) {
      if (row && (includeBilled || !row.billed_invoice_id)) {
        out.push({ ...row, patient_id: row.patient_id || pid });
      }
    }
  }
  return out;
}

export function markSyncedConsultationsBilled({
  patient_id,
  consultation_ids = [],
  source_ids = [],
  invoice_id = 'billed',
} = {}) {
  if (!patient_id) return;
  const pid = String(patient_id).trim();
  const store = readAllSyncedStore();
  const rows = Array.isArray(store[pid]) ? store[pid] : [];
  if (rows.length === 0) return;

  const consultSet = new Set(consultation_ids.map((id) => String(id).trim()).filter(Boolean));
  const sourceSet = new Set(source_ids.map((id) => String(id).trim()).filter(Boolean));

  let changed = false;
  store[pid] = rows.map((row) => {
    if (!row) return row;
    const matchesConsult = row.consultation_id && consultSet.has(String(row.consultation_id).trim());
    const matchesSource =
      (row.source_id && sourceSet.has(String(row.source_id).trim())) ||
      (row.id && sourceSet.has(String(row.id).trim()));
    if (matchesConsult || matchesSource || (consultSet.size === 0 && sourceSet.size === 0)) {
      changed = true;
      return { ...row, billed_invoice_id: invoice_id || 'billed' };
    }
    return row;
  });

  if (changed) {
    writeAllSyncedStore(store);
  }
}

export function computeSuggestionsTotalRupees(suggestions = []) {
  const paise = (Array.isArray(suggestions) ? suggestions : []).reduce((acc, item) => {
    const qty = Math.max(1, parseInt(item.quantity, 10) || 1);
    return acc + qty * toPaise(item.unit_price ?? item.price ?? 0);
  }, 0);
  return fromPaise(paise);
}
