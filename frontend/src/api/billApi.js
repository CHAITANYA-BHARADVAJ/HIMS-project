import axios from 'axios';
import {
  API_BASE,
  authApi,
  clinicalApi,
  financeApi,
  getErrorMessage,
  getRuntimeEnv,
  limsApi,
  opdApi,
  patientApi,
  pharmacyApi,
  runtimeEnv,
} from './httpClient.js';
import {
  DEFAULT_CASHIER_UUID,
  clampPagination,
  fromPaise,
  getClinicDateKey,
  getInvoiceAmounts,
  getPatientName,
  getPatientUhid,
  isValidUuid,
  roundRupees,
  stripEmptyOptionalFields,
  toPaise,
} from '../utils/invoiceHelpers.js';
import { getRoleCapabilities, getStoredAuthUser } from '../utils/authSession.js';
import { isValidCalendarDate } from '../utils/himsHelpers.js';
import { getPatientById, getPatientByUhid, searchPatients } from './patientsApi.js';
import { getLabReportDownloadUrl } from './limsApi.js';
import {
  computeSuggestionsTotalRupees,
  estimatePrescriptionQuantity,
  getAllSyncedBillingEntries,
  getSyncedBillingChargesForPatient,
  matchDrugFromCatalog,
} from '../utils/prescriptionBillingSync.js';

export {
  API_BASE,
  authApi,
  clinicalApi,
  financeApi,
  getErrorMessage,
  getLabReportDownloadUrl,
  getPatientById,
  getPatientByUhid,
  limsApi,
  opdApi,
  patientApi,
  pharmacyApi,
  searchPatients,
};

// ----------------------------------------------------
// Module 1: Authentication Session Verification (/api/auth/me)
// ----------------------------------------------------
export const getCurrentUser = async () => {
  const res = await authApi.get('/me');
  return res.data?.data || res.data;
};

// ----------------------------------------------------
// Module 3: Patient Management API (re-exported from patientsApi.js)
// ----------------------------------------------------

// ----------------------------------------------------
// Central Database Live Clinical Catalogs
// ----------------------------------------------------
export const getDatabaseDrugs = async () => {
  try {
    const res = await pharmacyApi.get('/drugs');
    return res.data?.data || res.data?.drugs || (Array.isArray(res.data) ? res.data : []);
  } catch (err) {
    console.warn('Failed to fetch drugs from central database:', err.message);
    return [];
  }
};

export const getDatabaseLabTests = async () => {
  try {
    const res = await limsApi.get('/tests');
    return res.data?.data || res.data?.tests || (Array.isArray(res.data) ? res.data : []);
  } catch (err) {
    console.warn('Failed to fetch lab tests from central database:', err.message);
    return [];
  }
};

export const getDatabaseDepartments = async () => {
  try {
    const res = await opdApi.get('/departments');
    return res.data?.data || res.data?.departments || (Array.isArray(res.data) ? res.data : []);
  } catch (err) {
    console.warn('Failed to fetch departments from central database:', err.message);
    return [];
  }
};

// ----------------------------------------------------
// Module 6: Billing & Finance API (EC2 Canonical Contract)
// ----------------------------------------------------
export function sanitizeLineItems(items = []) {
  return (Array.isArray(items) ? items : []).map((item) => {
    const qty = parseInt(item.quantity, 10);
    if (!Number.isInteger(qty) || qty < 1) {
      throw new Error(`Invalid line item quantity for "${item.description || 'item'}".`);
    }
    const unitPrice = roundRupees(item.unit_price ?? item.unitPrice ?? 0);
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      throw new Error(`Invalid unit price for "${item.description || 'item'}".`);
    }
    const rawSourceId = typeof item.source_id === 'string' ? item.source_id.trim() : item.source_id;
    if (rawSourceId && !isValidUuid(rawSourceId)) {
      throw new Error(`Source reference ID for "${item.description || 'item'}" must be a valid UUID.`);
    }

    const cleaned = {
      charge_type: item.charge_type || 'misc',
      description: String(item.description || '').trim(),
      quantity: qty,
      unit_price: unitPrice,
    };
    if (rawSourceId) {
      cleaned.source_id = rawSourceId;
    }
    return cleaned;
  });
}

// 1. Create Draft Invoice: POST /api/finance
export const createInvoice = async (invoiceData) => {
  const patientId = invoiceData?.patient_id || invoiceData?.patientId;
  if (!isValidUuid(patientId)) {
    throw new Error('A valid registered patient UUID is required.');
  }
  if (invoiceData?.visit_date && !isValidCalendarDate(String(invoiceData.visit_date))) {
    throw new Error('Visit date must be a valid YYYY-MM-DD calendar date.');
  }
  const discount = roundRupees(invoiceData?.discount_amount ?? 0);
  const tax = roundRupees(invoiceData?.tax_amount ?? 0);
  if (!Number.isFinite(discount) || discount < 0 || !Number.isFinite(tax) || tax < 0) {
    throw new Error('Discount and tax amounts cannot be negative.');
  }

  const rawItems = invoiceData.line_items || invoiceData.items || [];
  const lineItems = sanitizeLineItems(rawItems);

  const payload = stripEmptyOptionalFields({
    patient_id: patientId.trim(),
    visit_date: invoiceData.visit_date,
    discount_amount: discount,
    tax_amount: tax,
    line_items: lineItems.length > 0 ? lineItems : undefined,
  });

  const res = await financeApi.post('/', payload);
  return res.data?.data || res.data;
};

// 2. Attach Line Items: POST /api/finance/:id/items
export const addInvoiceItems = async (id, items) => {
  if (!isValidUuid(id)) {
    throw new Error('Invalid invoice UUID.');
  }
  const itemsList = Array.isArray(items) ? items : items?.items || [items];
  const sanitized = sanitizeLineItems(itemsList);
  if (sanitized.length === 0) {
    throw new Error('At least one line item is required.');
  }

  const res = await financeApi.post(`/${id.trim()}/items`, { items: sanitized });
  return res.data?.data || res.data;
};

// 3. Issue Invoice: PATCH /api/finance/:id/issue
export const issueInvoice = async (id) => {
  if (!isValidUuid(id)) {
    throw new Error('Invalid invoice UUID.');
  }
  const res = await financeApi.patch(`/${id.trim()}/issue`);
  return res.data?.data || res.data;
};

// 3b. One-step Create & Issue Invoice (eliminates manual draft -> issue step)
export const createAndIssueInvoice = async (invoiceData) => {
  const created = await createInvoice(invoiceData);
  const createdId = created?.id || created?._id;
  if (!createdId) {
    throw new Error('Invoice was created without an ID.');
  }
  try {
    const issued = await issueInvoice(createdId);
    if (issued && (issued.id || issued._id)) {
      return {
        ...created,
        ...issued,
        line_items: issued.line_items || created.line_items,
        patient: issued.patient || created.patient,
        status: issued.status || 'issued',
      };
    }
    return { ...created, status: 'issued' };
  } catch (issueErr) {
    issueErr.draftInvoice = created;
    throw issueErr;
  }
};

// 4. Cancel Invoice: PATCH /api/finance/:id/cancel
export const cancelInvoice = async (id) => {
  if (!isValidUuid(id)) {
    throw new Error('Invalid invoice UUID.');
  }
  const res = await financeApi.patch(`/${id.trim()}/cancel`);
  return res.data?.data || res.data;
};

// 5. Record Payment: POST /api/finance/:id/payments
export const recordPayment = async (id, paymentData, portalToken = '') => {
  if (!isValidUuid(id)) {
    throw new Error('Invalid invoice UUID.');
  }
  const amount = roundRupees(paymentData?.amount);
  if (!Number.isFinite(amount) || toPaise(amount) <= 0) {
    throw new Error('Payment amount must be greater than ₹0.00.');
  }

  const validMethods = ['cash', 'card', 'upi', 'insurance', 'waiver'];
  if (!validMethods.includes(paymentData?.method)) {
    throw new Error(`Unsupported payment method: ${paymentData?.method || 'unknown'}`);
  }

  const collectedBy = (paymentData?.collected_by || DEFAULT_CASHIER_UUID).trim();
  if (!isValidUuid(collectedBy)) {
    throw new Error('Collector / Cashier Staff ID must be a valid UUID.');
  }

  const payload = stripEmptyOptionalFields({
    amount,
    method: paymentData.method,
    reference_no: paymentData.reference_no,
    collected_by: collectedBy,
  });

  const headers = portalToken ? { 'X-Portal-Token': portalToken } : undefined;
  const res = await financeApi.post(`/${id.trim()}/payments`, payload, { headers });
  return res.data?.data || res.data;
};

// 6. Full Invoice Details: GET /api/finance/:id
export const getInvoiceById = async (id, portalToken = '') => {
  if (!isValidUuid(id)) {
    throw new Error('Invalid invoice UUID.');
  }
  const headers = portalToken ? { 'X-Portal-Token': portalToken } : undefined;
  const res = await financeApi.get(`/${id.trim()}`, { headers });
  const inv = res.data?.data || res.data;
  if (inv && inv.summary) {
    if (inv.balance_due === undefined) inv.balance_due = inv.summary.balance_due;
    if (inv.paid === undefined) inv.paid = inv.summary.amount_paid;
  }
  return inv;
};

// 7. Patient Bill Summary: GET /api/finance/summary/patient/:patientId
export const getPatientBillSummary = async (patientId) => {
  if (!isValidUuid(patientId)) {
    throw new Error('Invalid patient UUID.');
  }
  const res = await financeApi.get(`/summary/patient/${patientId.trim()}`);
  return res.data?.data || res.data;
};

// 8. List Invoices: GET /api/finance (?patientId=&status=&search=&page=&limit=)
export const getInvoices = async (params = {}) => {
  const safePaging = clampPagination({
    page: params.page ?? 1,
    limit: params.limit ?? 20,
    maxLimit: 100,
  });

  const queryParams = stripEmptyOptionalFields({
    patientId: params.patientId || params.patient_id,
    status: params.status,
    search: params.search,
    page: safePaging.page,
    limit: safePaging.limit,
  });

  const res = await financeApi.get('/', { params: queryParams });
  const invoices = res.data?.data || res.data?.invoices || (Array.isArray(res.data) ? res.data : []);
  return {
    invoices,
    pagination: res.data?.pagination || {
      total: invoices.length,
      total_pages: 1,
      page: safePaging.page,
      limit: safePaging.limit,
    },
  };
};

// ----------------------------------------------------
// UI Service Helpers (Canonical /api/finance Only)
// ----------------------------------------------------
export const getBills = async (params = {}) => {
  const data = await getInvoices(params);
  return {
    bills: data.invoices || [],
    total: data.pagination?.total || 0,
    totalPages: data.pagination?.total_pages || 1,
    page: data.pagination?.page || 1,
  };
};

export const getBillById = async (id) => {
  const data = await getInvoiceById(id);
  return { data };
};

export const createBill = createInvoice;
export const finalizeBill = issueInvoice;
export const cancelBill = cancelInvoice;
export const getReceipt = getInvoiceById;

export const checkBackendHealth = async () => {
  const start = performance.now();
  try {
    // HIMS Backend Guide Section 1 & 3.4: /health and /api are public (never probe protected endpoints)
    const res = await axios.get(`${API_BASE}/health`, { timeout: 4000 });
    if (res?.data && res.data.status === 'ok') {
      return { online: true, latencyMs: Math.round(performance.now() - start) };
    }
    throw new Error('Unexpected non-JSON health response');
  } catch {
    try {
      const apiRes = await axios.get(`${API_BASE}/api`, { timeout: 4000 });
      if (apiRes?.data && (apiRes.data.modules || apiRes.data.message)) {
        return { online: true, latencyMs: Math.round(performance.now() - start) };
      }
      return { online: false, latencyMs: null };
    } catch {
      return { online: false, latencyMs: null };
    }
  }
};

export function aggregateInvoiceStats(invoices = [], totalCount = null, timeZone = 'Asia/Kolkata') {
  const todayKey = getClinicDateKey(new Date(), timeZone);
  let totalRevenuePaise = 0;
  let totalInvoicedPaise = 0;
  let totalPendingDuePaise = 0;
  let todayRevenuePaise = 0;
  let todaySettledCount = 0;
  let todayCount = 0;

  let paidCount = 0;
  let issuedCount = 0;
  let partialCount = 0;
  let draftCount = 0;
  let cancelledCount = 0;

  for (const inv of invoices) {
    const { totalAmount, paidAmount, balanceDue } = getInvoiceAmounts(inv);
    const totalPaise = toPaise(totalAmount);
    const paidPaise = toPaise(paidAmount);
    const balancePaise = toPaise(balanceDue);
    const invDate = String(inv.visit_date || inv.created_at || inv.createdAt || '').slice(0, 10);
    const isCancelled = inv.status === 'cancelled';

    if (inv.status === 'paid') paidCount += 1;
    else if (inv.status === 'issued' || inv.status === 'finalized') issuedCount += 1;
    else if (inv.status === 'partially_paid') partialCount += 1;
    else if (inv.status === 'draft') draftCount += 1;
    else if (isCancelled) cancelledCount += 1;

    totalRevenuePaise += paidPaise;
    if (!isCancelled) {
      totalInvoicedPaise += totalPaise;
      if (inv.status !== 'draft') {
        totalPendingDuePaise += balancePaise;
      }
    }

    if (Array.isArray(inv.payments) && inv.payments.length > 0) {
      let invPaidTodayPaise = 0;
      for (const p of inv.payments) {
        const pDate = p.paid_at || p.paidAt ? getClinicDateKey(p.paid_at || p.paidAt, timeZone) : '';
        if (pDate === todayKey) {
          invPaidTodayPaise += toPaise(p.amount);
        }
      }
      todayRevenuePaise += invPaidTodayPaise;
      if (invPaidTodayPaise > 0) todaySettledCount += 1;
    } else if (invDate === todayKey && paidPaise > 0) {
      todayRevenuePaise += paidPaise;
      todaySettledCount += 1;
    }

    if (invDate === todayKey && !isCancelled) {
      todayCount += 1;
    }
  }

  return {
    data: {
      today: {
        revenue: fromPaise(todayRevenuePaise),
        count: todaySettledCount,
        totalCreatedToday: todayCount,
      },
      overall: {
        totalRevenue: fromPaise(totalRevenuePaise),
        totalInvoiced: fromPaise(totalInvoicedPaise),
        totalPendingDue: fromPaise(totalPendingDuePaise),
        totalBills: totalCount ?? invoices.length,
      },
      byStatus: {
        paid: { count: paidCount },
        finalized: { count: issuedCount },
        partially_paid: { count: partialCount },
        draft: { count: draftCount },
        cancelled: { count: cancelledCount },
      },
    },
  };
}

export const getStats = async () => {
  if (String(runtimeEnv.VITE_ENABLE_SERVER_FINANCE_STATS ?? 'true').toLowerCase() !== 'false') {
    const serverRes = await financeApi.get('/stats');
    return serverRes.data;
  }

  const firstPage = await getInvoices({ page: 1, limit: 100 });
  let invoices = [...(firstPage.invoices || [])];
  const totalPages = Math.min(firstPage.pagination?.total_pages || 1, 10);

  if (totalPages > 1) {
    const restPages = await Promise.all(
      Array.from({ length: totalPages - 1 }, (_, idx) =>
        getInvoices({ page: idx + 2, limit: 100 })
      )
    );
    for (const res of restPages) {
      invoices = invoices.concat(res.invoices || []);
    }
  }

  const totalBills = firstPage.pagination?.total || invoices.length;
  return aggregateInvoiceStats(invoices, totalBills, 'Asia/Kolkata');
};

// ----------------------------------------------------
// Razorpay Gateway Configuration & Verification Control
// ----------------------------------------------------
export function getRazorpayCheckoutConfig(envOverride = null) {
  const env = getRuntimeEnv(envOverride);
  const keyId = String(env.VITE_RAZORPAY_KEY_ID || '').trim();
  const serverVerify = String(env.VITE_RAZORPAY_SERVER_VERIFY ?? 'true').toLowerCase() !== 'false';
  const testDemoEnabled = String(env.VITE_RAZORPAY_TEST_DEMO_MODE ?? 'true').toLowerCase() !== 'false';
  const isLiveKey = keyId.startsWith('rzp_live_');
  const isTestKey = keyId.startsWith('rzp_test_');

  if (!serverVerify && isLiveKey) {
    throw new Error(
      'Live Razorpay keys (rzp_live_*) require server-side signature verification (VITE_RAZORPAY_SERVER_VERIFY=true).'
    );
  }

  return {
    keyId,
    serverVerify,
    testDemoEnabled,
    isLiveKey,
    isTestKey,
    mode: serverVerify ? (isLiveKey ? 'live' : 'verified-test') : 'test-demo',
  };
}

export const getGatewayStatus = async (envOverride = null) => {
  const cfg = getRazorpayCheckoutConfig(envOverride);
  if (!cfg.serverVerify) {
    return {
      success: true,
      gateway: {
        mode: cfg.mode,
        isLive: false,
        serverVerified: false,
        isConfigured: Boolean(cfg.keyId && cfg.isTestKey),
        keyId: cfg.keyId,
      },
    };
  }

  const res = await financeApi.get('/gateway/status');
  return res.data;
};

export const createRazorpayOrder = async (id, amount, envOverride = null, portalToken = '') => {
  const cfg = getRazorpayCheckoutConfig(envOverride);
  if (!cfg.serverVerify) {
    throw new Error(
      'Server-side Razorpay order creation is disabled until backend /razorpay/order endpoints are deployed.'
    );
  }
  if (!isValidUuid(id)) {
    throw new Error('Invalid invoice UUID.');
  }

  const cleanAmount = roundRupees(amount);
  if (!Number.isFinite(cleanAmount) || cleanAmount < 1) {
    throw new Error('Razorpay requires a minimum payment amount of ₹1.00.');
  }

  const headers = portalToken ? { 'X-Portal-Token': portalToken } : undefined;
  const res = await financeApi.post(
    `/${id.trim()}/razorpay/order`,
    { amount: cleanAmount },
    headers ? { headers } : undefined
  );
  const data = res.data?.order || res.data?.data || res.data;
  if (!data?.orderId) {
    throw new Error('Backend did not return a valid Razorpay orderId.');
  }
  return data;
};

export const verifyRazorpayPayment = async (id, verificationData, portalToken = '', envOverride = null) => {
  const cfg = getRazorpayCheckoutConfig(envOverride);
  if (!cfg.serverVerify) {
    throw new Error(
      'Server-side Razorpay verification is disabled until backend /razorpay/verify endpoints are deployed.'
    );
  }
  if (!isValidUuid(id)) {
    throw new Error('Invalid invoice UUID.');
  }

  const headers = portalToken ? { 'X-Portal-Token': portalToken } : undefined;
  // Never fall back to recordPayment() on verification failure — fail closed and show error.
  const res = await financeApi.post(`/${id.trim()}/razorpay/verify`, verificationData, { headers });
  return res.data;
};

// ----------------------------------------------------
// Cross-Module Clinical, LIMS, Pharmacy & OPD Queries (v1.2.2)
// ----------------------------------------------------
export const getPatientConsultations = async (patientId = '', limit = 100) => {
  const params = stripEmptyOptionalFields({
    patientId: patientId || undefined,
    limit: clampPagination({ page: 1, limit, maxLimit: 100 }).limit,
  });
  const res = await clinicalApi.get('/', { params });
  return res.data?.data || [];
};

export const getPatientLabOrders = async (patientId = '', limit = 100) => {
  const params = stripEmptyOptionalFields({
    patientId: patientId || undefined,
    limit: clampPagination({ page: 1, limit, maxLimit: 100 }).limit,
  });
  const res = await limsApi.get('/orders', { params });
  return res.data?.data || [];
};

export const getPatientDispenseOrders = async (patientId = '', limit = 100) => {
  const params = stripEmptyOptionalFields({
    patientId: patientId || undefined,
    limit: clampPagination({ page: 1, limit, maxLimit: 100 }).limit,
  });
  const res = await pharmacyApi.get('/dispense', { params });
  return res.data?.data || [];
};

export const getPatientAppointments = async (patientId = '', limit = 100) => {
  const params = stripEmptyOptionalFields({
    patientId: patientId || undefined,
    limit: clampPagination({ page: 1, limit, maxLimit: 100 }).limit,
  });
  const res = await opdApi.get('/appointments', { params });
  return res.data?.data || [];
};

export const cancelAppointment = async (appointmentId) => {
  if (!isValidUuid(appointmentId)) {
    throw new Error('Invalid appointment UUID.');
  }
  const res = await opdApi.patch(`/appointments/${appointmentId.trim()}/status`, {
    status: 'cancelled',
  });
  return res.data?.data || res.data;
};

/**
 * HIMS Integration Guide Section 6.3:
 * Builds unbilled charge suggestions across Clinical, LIMS, and Pharmacy modules,
 * deduplicating against non-cancelled invoice line_items[].source_id.
 */
export function buildUnbilledChargeSuggestions({
  consultations = [],
  labOrders = [],
  labTests = [],
  dispenseOrders = [],
  drugsCatalog = [],
  existingInvoices = [],
  defaultConsultationFee = 500,
} = {}) {
  const billedSourceIds = new Set();

  for (const inv of Array.isArray(existingInvoices) ? existingInvoices : []) {
    if (!inv || inv.status === 'cancelled') continue;
    const lineItems = inv.line_items || inv.items || [];
    for (const item of lineItems) {
      if (item?.source_id) {
        billedSourceIds.add(String(item.source_id).trim().toLowerCase());
      }
    }
  }

  const testById = new Map();
  for (const test of Array.isArray(labTests) ? labTests : []) {
    if (test?.id) {
      testById.set(String(test.id).trim().toLowerCase(), test);
    }
  }

  const drugById = new Map();
  for (const drug of Array.isArray(drugsCatalog) ? drugsCatalog : []) {
    if (drug?.id) {
      drugById.set(String(drug.id).trim().toLowerCase(), drug);
    }
  }

  const dispensedPrescriptionIds = new Set();
  for (const disp of Array.isArray(dispenseOrders) ? dispenseOrders : []) {
    if (disp?.prescription_id) {
      dispensedPrescriptionIds.add(String(disp.prescription_id).trim().toLowerCase());
    }
  }

  const suggestions = [];

  // 1. Clinical Consultations & Prescribed Medications
  for (const c of Array.isArray(consultations) ? consultations : []) {
    if (!c?.id) continue;
    const consultDate = String(c.created_at || c.visit_date || '').slice(0, 10);
    const doctorName = c.doctor?.full_name ? ` — Dr. ${c.doctor.full_name}` : '';
    const key = String(c.id).trim().toLowerCase();

    if (!billedSourceIds.has(key)) {
      const topic = c.chief_complaint || c.diagnosis || 'OPD Consultation';
      const fee = roundRupees(c.consultation_fee ?? c.fee ?? defaultConsultationFee);

      suggestions.push({
        id: c.id,
        source_id: c.id,
        consultation_id: c.id,
        patient_id: c.patient_id || c.patient?.id || '',
        patient: c.patient || null,
        module: 'clinical',
        charge_type: 'consultation',
        description: `Consultation: ${topic}${doctorName}`,
        quantity: 1,
        unit_price: fee >= 0 ? fee : defaultConsultationFee,
        date: consultDate,
        subtitle: [c.status ? `Status: ${c.status}` : '', c.diagnosis ? `Dx: ${c.diagnosis}` : '']
          .filter(Boolean)
          .join(' • '),
      });
    }

    const rxItems = c.prescriptions || c.prescription_items || [];
    for (let idx = 0; idx < rxItems.length; idx += 1) {
      const rx = rxItems[idx];
      if (!rx?.drug_name) continue;
      const rxId = rx.id ? String(rx.id).trim() : '';
      const rxKey = rxId.toLowerCase();
      if (rxKey && (billedSourceIds.has(rxKey) || dispensedPrescriptionIds.has(rxKey))) {
        continue;
      }

      const drugMeta =
        (rx.drug_id ? drugById.get(String(rx.drug_id).trim().toLowerCase()) : null) ||
        matchDrugFromCatalog(rx.drug_name, drugsCatalog);
      const fallbackSourceId = rxId || (drugMeta?.id ? String(drugMeta.id).trim() : '');
      if (fallbackSourceId && billedSourceIds.has(fallbackSourceId.toLowerCase())) {
        continue;
      }

      const qty = estimatePrescriptionQuantity(rx);
      const unitPrice = roundRupees(rx.unit_price ?? drugMeta?.price_per_unit ?? drugMeta?.unit_price ?? 0);
      const detailParts = [
        rx.dosage,
        rx.frequency,
        rx.duration_days ? `${rx.duration_days}d` : '',
      ].filter(Boolean);

      suggestions.push({
        id: fallbackSourceId || `rx-${c.id}-${idx}`,
        source_id: fallbackSourceId,
        consultation_id: c.id,
        patient_id: c.patient_id || c.patient?.id || '',
        patient: c.patient || null,
        drug_id: drugMeta?.id || rx.drug_id || '',
        drug_name: String(rx.drug_name).trim(),
        module: 'pharmacy',
        charge_type: 'pharmacy',
        description:
          detailParts.length > 0
            ? `${rx.drug_name} (${detailParts.join(' · ')})`
            : String(rx.drug_name).trim(),
        quantity: qty,
        unit_price: unitPrice >= 0 ? unitPrice : 0,
        date: consultDate,
        subtitle: `Prescribed${doctorName} • Qty ${qty}${drugMeta?.unit ? ` ${drugMeta.unit}` : ''}`,
      });
    }
  }

  // 2. LIMS Lab Orders (map items[].test_id prices via /api/lims/tests)
  for (const order of Array.isArray(labOrders) ? labOrders : []) {
    if (!order?.id) continue;
    const orderKey = String(order.id).trim().toLowerCase();
    if (billedSourceIds.has(orderKey)) continue;

    const orderDate = String(order.created_at || '').slice(0, 10);
    const items = Array.isArray(order.items) ? order.items : [];

    if (items.length > 0) {
      for (const item of items) {
        const itemSourceId = item?.id || order.id;
        const itemKey = String(itemSourceId).trim().toLowerCase();
        if (billedSourceIds.has(itemKey)) continue;

        const testMeta = item?.test_id
          ? testById.get(String(item.test_id).trim().toLowerCase())
          : null;
        const price = roundRupees(item?.price ?? testMeta?.price ?? 0);
        const testName = item?.test_name || testMeta?.test_name || 'Laboratory Test';

        suggestions.push({
          id: itemSourceId,
          source_id: itemSourceId,
          patient_id: order.patient_id || order.patient?.id || '',
          patient: order.patient || null,
          module: 'lims',
          charge_type: 'lab',
          description: testName,
          quantity: 1,
          unit_price: price >= 0 ? price : 0,
          date: orderDate,
          subtitle: [
            order.priority ? `${order.priority.toUpperCase()} priority` : '',
            order.status ? `Lab: ${order.status.replace(/_/g, ' ')}` : '',
          ]
            .filter(Boolean)
            .join(' • '),
        });
      }
    } else {
      suggestions.push({
        id: order.id,
        source_id: order.id,
        patient_id: order.patient_id || order.patient?.id || '',
        patient: order.patient || null,
        module: 'lims',
        charge_type: 'lab',
        description: 'Laboratory Diagnostic Order',
        quantity: 1,
        unit_price: 0,
        date: orderDate,
        subtitle: order.status ? `Lab: ${order.status.replace(/_/g, ' ')}` : '',
      });
    }
  }

  // 3. Pharmacy Dispense Orders (total_amount)
  for (const disp of Array.isArray(dispenseOrders) ? dispenseOrders : []) {
    if (!disp?.id) continue;
    const dispKey = String(disp.id).trim().toLowerCase();
    if (billedSourceIds.has(dispKey)) continue;

    const dispItems = Array.isArray(disp.items) ? disp.items : [];
    const summaryLabel = dispItems
      .slice(0, 3)
      .map((it) => `${it.drug_name || it.name || 'Medication'} ×${it.quantity || 1}`)
      .join(', ');
    const extraCount = dispItems.length > 3 ? ` +${dispItems.length - 3} more` : '';

    let amount = roundRupees(disp.total_amount ?? 0);
    if (amount <= 0 && dispItems.length > 0) {
      const paiseSum = dispItems.reduce((acc, it) => {
        const qty = Math.max(1, parseInt(it.quantity, 10) || 1);
        const drugMeta = it?.drug_id
          ? drugById.get(String(it.drug_id).trim().toLowerCase())
          : null;
        const p = toPaise(it.unit_price ?? it.price ?? drugMeta?.price_per_unit ?? 0);
        return acc + qty * p;
      }, 0);
      amount = fromPaise(paiseSum);
    }

    suggestions.push({
      id: disp.id,
      source_id: disp.id,
      patient_id: disp.patient_id || disp.patient?.id || '',
      patient: disp.patient || null,
      module: 'pharmacy',
      charge_type: 'pharmacy',
      description: summaryLabel
        ? `Pharmacy Dispense (${summaryLabel}${extraCount})`
        : 'Pharmacy Dispense Order',
      quantity: 1,
      unit_price: amount >= 0 ? amount : 0,
      date: String(disp.dispensed_at || disp.created_at || '').slice(0, 10),
      subtitle: `${dispItems.length || 1} dispensed item(s)`,
    });
  }

  return suggestions;
}

export const fetchUnbilledChargesForPatient = async (patientId, options = {}) => {
  if (!isValidUuid(patientId)) {
    throw new Error('Invalid patient UUID.');
  }

  const activeRole = options.role || getStoredAuthUser()?.role || '';
  const allowClinical = !activeRole || getRoleCapabilities(activeRole).canViewClinical;

  const [consultRes, labOrdersRes, labTestsRes, dispenseRes, drugsRes, invoicesRes] =
    await Promise.allSettled([
      allowClinical ? getPatientConsultations(patientId, 100) : Promise.resolve([]),
      getPatientLabOrders(patientId, 100),
      limsApi.get('/tests').then((r) => r.data?.data || []),
      getPatientDispenseOrders(patientId, 100),
      getDatabaseDrugs().catch(() => []),
      getInvoices({ patientId, page: 1, limit: 100 }),
    ]);

  let existingInvoices =
    invoicesRes.status === 'fulfilled' ? invoicesRes.value.invoices || [] : [];
  const totalPages =
    invoicesRes.status === 'fulfilled'
      ? Math.min(invoicesRes.value.pagination?.total_pages || 1, 5)
      : 1;

  if (totalPages > 1) {
    const rest = await Promise.allSettled(
      Array.from({ length: totalPages - 1 }, (_, i) =>
        getInvoices({ patientId, page: i + 2, limit: 100 })
      )
    );
    for (const pageResult of rest) {
      if (pageResult.status === 'fulfilled') {
        existingInvoices = existingInvoices.concat(pageResult.value.invoices || []);
      }
    }
  }

  const warnings = [];
  if (allowClinical && consultRes.status === 'rejected' && consultRes.reason?.response?.status !== 403) {
    warnings.push('Clinical consultations');
  }
  if (labOrdersRes.status === 'rejected') warnings.push('Lab orders');
  if (dispenseRes.status === 'rejected') warnings.push('Pharmacy dispenses');
  if (invoicesRes.status === 'rejected') warnings.push('Existing invoices');

  const dispenseOrders = dispenseRes.status === 'fulfilled' ? dispenseRes.value : [];
  const drugsCatalog = drugsRes.status === 'fulfilled' ? drugsRes.value : [];

  const suggestions = buildUnbilledChargeSuggestions({
    consultations: consultRes.status === 'fulfilled' ? consultRes.value : [],
    labOrders: labOrdersRes.status === 'fulfilled' ? labOrdersRes.value : [],
    labTests: labTestsRes.status === 'fulfilled' ? labTestsRes.value : [],
    dispenseOrders,
    drugsCatalog,
    existingInvoices,
  });

  // Merge any doctor-synced prescriptions & consultations (especially for billing role where /api/clinical is 403)
  const billedSourceIds = new Set();
  for (const inv of existingInvoices) {
    if (!inv || inv.status === 'cancelled') continue;
    for (const item of inv.line_items || inv.items || []) {
      if (item?.source_id) {
        billedSourceIds.add(String(item.source_id).trim().toLowerCase());
      }
    }
  }

  const existingSuggestionKeys = new Set(
    suggestions
      .flatMap((s) => [s.source_id, s.id])
      .filter(Boolean)
      .map((val) => String(val).trim().toLowerCase())
  );

  for (const synced of getSyncedBillingChargesForPatient(patientId)) {
    const syncSourceKey = synced.source_id ? String(synced.source_id).trim().toLowerCase() : '';
    const syncIdKey = synced.id ? String(synced.id).trim().toLowerCase() : '';
    if (syncSourceKey && (billedSourceIds.has(syncSourceKey) || existingSuggestionKeys.has(syncSourceKey))) {
      continue;
    }
    if (syncIdKey && existingSuggestionKeys.has(syncIdKey)) {
      continue;
    }
    if (synced.charge_type === 'pharmacy' && synced.drug_name && synced.consultation_id) {
      const duplicateByDrug = suggestions.some(
        (s) =>
          s.charge_type === 'pharmacy' &&
          String(s.consultation_id || '') === String(synced.consultation_id) &&
          String(s.drug_name || '').toLowerCase() === String(synced.drug_name).toLowerCase()
      );
      if (duplicateByDrug) continue;
    }
    suggestions.push(synced);
    if (syncSourceKey) existingSuggestionKeys.add(syncSourceKey);
    if (syncIdKey) existingSuggestionKeys.add(syncIdKey);
  }

  return { suggestions, warnings };
};

/**
 * Loads all unbilled Doctor consultations/prescriptions, LIMS orders, and Pharmacy
 * dispenses grouped by patient for the Billing Overview & Invoices pages.
 */
export const fetchPendingBillingEncounters = async (options = {}) => {
  const activeRole = options.role || getStoredAuthUser()?.role || '';
  const allowClinical = !activeRole || getRoleCapabilities(activeRole).canViewClinical;

  const [consultRes, apptsRes, labOrdersRes, labTestsRes, dispenseRes, drugsRes, invoicesRes] =
    await Promise.allSettled([
      allowClinical ? clinicalApi.get('/', { params: { limit: 100 } }).then((r) => r.data?.data || []) : Promise.resolve([]),
      !allowClinical ? opdApi.get('/appointments', { params: { status: 'completed', limit: 100 } }).then((r) => r.data?.data || []) : Promise.resolve([]),
      limsApi.get('/orders', { params: { limit: 100 } }).then((r) => r.data?.data || []),
      limsApi.get('/tests').then((r) => r.data?.data || []),
      pharmacyApi.get('/dispense', { params: { limit: 100 } }).then((r) => r.data?.data || []),
      getDatabaseDrugs().catch(() => []),
      getInvoices({ page: 1, limit: 100 }),
    ]);

  const existingInvoices =
    invoicesRes.status === 'fulfilled' ? invoicesRes.value.invoices || [] : [];

  const billedSourceIds = new Set();
  const activeInvoicePatientDates = new Set();
  const cancelledInvoicePatientDates = new Set();
  const patientMetaById = new Map();

  for (const inv of existingInvoices) {
    if (!inv) continue;
    const pid = String(inv.patient_id || inv.patient?.id || '').trim();
    const visitDateKey = inv.visit_date ? String(inv.visit_date).slice(0, 10) : '';
    if (inv.status === 'cancelled') {
      if (pid && visitDateKey) {
        cancelledInvoicePatientDates.add(`${pid}|${visitDateKey}`);
      }
      continue;
    }
    if (pid && inv.patient) {
      patientMetaById.set(pid, inv.patient);
    }
    if (pid && visitDateKey) {
      activeInvoicePatientDates.add(`${pid}|${visitDateKey}`);
    }
    for (const item of inv.line_items || inv.items || []) {
      if (item?.source_id) {
        billedSourceIds.add(String(item.source_id).trim().toLowerCase());
      }
    }
  }

  const consultations = consultRes.status === 'fulfilled' ? consultRes.value : [];
  const labOrders = labOrdersRes.status === 'fulfilled' ? labOrdersRes.value : [];
  const dispenseOrders = dispenseRes.status === 'fulfilled' ? dispenseRes.value : [];
  const completedAppts = apptsRes.status === 'fulfilled' ? apptsRes.value : [];

  for (const row of [...consultations, ...labOrders, ...dispenseOrders, ...completedAppts]) {
    const pid = String(row?.patient_id || row?.patient?.id || '').trim();
    if (pid && row?.patient && !patientMetaById.has(pid)) {
      patientMetaById.set(pid, row.patient);
    }
  }

  const suggestions = buildUnbilledChargeSuggestions({
    consultations,
    labOrders,
    labTests: labTestsRes.status === 'fulfilled' ? labTestsRes.value : [],
    dispenseOrders,
    drugsCatalog: drugsRes.status === 'fulfilled' ? drugsRes.value : [],
    existingInvoices,
  });

  const existingSuggestionKeys = new Set(
    suggestions
      .flatMap((s) => [s.source_id, s.id])
      .filter(Boolean)
      .map((val) => String(val).trim().toLowerCase())
  );

  for (const synced of getAllSyncedBillingEntries()) {
    const pid = String(synced.patient_id || '').trim();
    if (!pid) continue;
    const syncSourceKey = synced.source_id ? String(synced.source_id).trim().toLowerCase() : '';
    const syncIdKey = synced.id ? String(synced.id).trim().toLowerCase() : '';
    if (syncSourceKey && billedSourceIds.has(syncSourceKey)) {
      continue;
    }

    const matchIdx = suggestions.findIndex((s) => {
      const sSrc = s.source_id ? String(s.source_id).trim().toLowerCase() : '';
      const sId = s.id ? String(s.id).trim().toLowerCase() : '';
      if (syncSourceKey && (sSrc === syncSourceKey || sId === syncSourceKey)) return true;
      if (syncIdKey && (sSrc === syncIdKey || sId === syncIdKey)) return true;
      return (
        synced.charge_type === 'pharmacy' &&
        synced.drug_name &&
        synced.consultation_id &&
        s.charge_type === 'pharmacy' &&
        String(s.consultation_id || '') === String(synced.consultation_id) &&
        String(s.drug_name || '').toLowerCase() === String(synced.drug_name).toLowerCase()
      );
    });

    if (matchIdx !== -1) {
      // Preserve explicit quantity / inventory price captured when doctor issued the prescription
      if (synced.quantity > 0) {
        suggestions[matchIdx] = {
          ...suggestions[matchIdx],
          quantity: synced.quantity,
          unit_price: Number(suggestions[matchIdx].unit_price || 0) > 0
            ? suggestions[matchIdx].unit_price
            : (synced.unit_price || 0),
          patient_name: suggestions[matchIdx].patient_name || synced.patient_name || '',
          patient_uhid: suggestions[matchIdx].patient_uhid || synced.patient_uhid || '',
          patient_phone: suggestions[matchIdx].patient_phone || synced.patient_phone || '',
          from_doctor_sync: true,
        };
      } else {
        suggestions[matchIdx] = {
          ...suggestions[matchIdx],
          from_doctor_sync: true,
        };
      }
      continue;
    }

    suggestions.push({ ...synced, from_doctor_sync: true });
    if (syncSourceKey) existingSuggestionKeys.add(syncSourceKey);
    if (syncIdKey) existingSuggestionKeys.add(syncIdKey);
  }

  // Cross-browser fallback for billing role: surface completed OPD visits not yet invoiced
  for (const appt of completedAppts) {
    const pid = String(appt?.patient_id || appt?.patient?.id || '').trim();
    if (!pid || !appt?.id) continue;
    const apptKey = String(appt.id).trim().toLowerCase();
    if (billedSourceIds.has(apptKey) || existingSuggestionKeys.has(apptKey)) continue;
    const apptDate = String(appt.scheduled_at || appt.created_at || '').slice(0, 10);
    const hasConsultAlready = suggestions.some(
      (s) => String(s.patient_id) === pid && s.charge_type === 'consultation' && (!apptDate || s.date === apptDate)
    );
    if (hasConsultAlready || (apptDate && activeInvoicePatientDates.has(`${pid}|${apptDate}`))) {
      continue;
    }
    const doctorName = appt.doctor?.full_name ? ` — Dr. ${appt.doctor.full_name}` : '';
    suggestions.push({
      id: appt.id,
      source_id: appt.id,
      patient_id: pid,
      patient: appt.patient || null,
      module: 'clinical',
      charge_type: 'consultation',
      description: `Consultation: ${appt.notes || 'Completed OPD Visit'}${doctorName}`,
      quantity: 1,
      unit_price: 500,
      date: apptDate,
      subtitle: `Completed OPD Token #${appt.token_number || '—'}`,
    });
    existingSuggestionKeys.add(apptKey);
  }

  const byPatient = new Map();
  for (const item of suggestions) {
    const pid = String(item.patient_id || '').trim();
    if (!pid) continue;
    if (!byPatient.has(pid)) {
      const pMeta = item.patient || patientMetaById.get(pid) || null;
      byPatient.set(pid, {
        patient_id: pid,
        patient_name: item.patient_name || getPatientName(pMeta, ''),
        patient_uhid: item.patient_uhid || getPatientUhid(pMeta, ''),
        patient_phone: item.patient_phone || pMeta?.phone || '',
        visit_date: item.date || getClinicDateKey(new Date(), 'Asia/Kolkata'),
        items: [],
        totalAmount: 0,
      });
    }
    const group = byPatient.get(pid);
    if (!group.patient_name && item.patient_name) group.patient_name = item.patient_name;
    if (!group.patient_uhid && item.patient_uhid) group.patient_uhid = item.patient_uhid;
    if (!group.patient_phone && item.patient_phone) group.patient_phone = item.patient_phone;
    if (item.date && item.date > group.visit_date) group.visit_date = item.date;
    group.items.push(item);
  }

  const missingIds = Array.from(byPatient.values())
    .filter((g) => !g.patient_name || !g.patient_uhid || g.patient_uhid === 'UHID Pending')
    .slice(0, 8)
    .map((g) => g.patient_id);

  if (missingIds.length > 0) {
    const resolved = await Promise.allSettled(missingIds.map((pid) => getPatientById(pid)));
    resolved.forEach((res, idx) => {
      if (res.status === 'fulfilled' && res.value) {
        const g = byPatient.get(missingIds[idx]);
        if (g) {
          g.patient_name = getPatientName(res.value, g.patient_name || 'Patient');
          g.patient_uhid = getPatientUhid(res.value, g.patient_uhid || 'UHID Pending');
          g.patient_phone = res.value.phone || g.patient_phone;
        }
      }
    });
  }

  const groups = Array.from(byPatient.values()).map((g) => {
    const visitKey = `${g.patient_id}|${String(g.visit_date || '').slice(0, 10)}`;
    const hasSyncedDoctorRx = g.items.some(
      (i) => i.from_doctor_sync || i.consultation_id || (i.module === 'clinical' && !String(i.subtitle || '').startsWith('Completed OPD Token'))
    );
    const hasExistingOrCancelledOnDate =
      activeInvoicePatientDates.has(visitKey) || cancelledInvoicePatientDates.has(visitKey);
    return {
      ...g,
      patient_name: g.patient_name || 'Registered Patient',
      patient_uhid: g.patient_uhid || 'UHID Pending',
      totalAmount: computeSuggestionsTotalRupees(g.items),
      autoBillable: g.items.length > 0 && hasSyncedDoctorRx && !hasExistingOrCancelledOnDate,
    };
  });

  groups.sort((a, b) => String(b.visit_date || '').localeCompare(String(a.visit_date || '')));
  return groups;
};

export default financeApi;
