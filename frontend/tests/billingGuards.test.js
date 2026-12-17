import test from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';

import {
  DEFAULT_CASHIER_UUID,
  aggregatePatientAccountSummary,
  canAddLineItemsToInvoice,
  canCancelInvoice,
  clampPagination,
  computeInvoiceSummaryPaise,
  getInvoiceAmounts,
  isValidUuid,
  stripEmptyOptionalFields,
} from '../src/utils/invoiceHelpers.js';
import {
  getPortalTokenFromSearch,
  getPublicAppOrigin,
  isLoopbackOrigin,
  isPrivateNetworkOrigin,
  setAuthTokenProvider,
  shouldTriggerAuthRedirect,
  getAuthToken,
} from '../src/utils/authSession.js';
import {
  buildWhatsAppInvoiceMessage,
  dispatchBillViaWhatsApp,
} from '../src/utils/whatsappUtils.js';
import {
  estimatePrescriptionQuantity,
  getAllSyncedBillingEntries,
  getSyncedBillingChargesForPatient,
  markSyncedConsultationsBilled,
  matchDrugFromCatalog,
  saveSyncedConsultationForBilling,
} from '../src/utils/prescriptionBillingSync.js';
import {
  aggregateInvoiceStats,
  buildUnbilledChargeSuggestions,
  checkBackendHealth,
  createAndIssueInvoice,
  createRazorpayOrder,
  fetchPendingBillingEncounters,
  fetchUnbilledChargesForPatient,
  financeApi,
  getErrorMessage,
  getGatewayStatus,
  getRazorpayCheckoutConfig,
  opdApi,
  patientApi,
  pharmacyApi,
  clinicalApi,
  limsApi,
  sanitizeLineItems,
  verifyRazorpayPayment,
} from '../src/api/billApi.js';

test('integer-paise invoice summary avoids floating point drift', () => {
  const summary = computeInvoiceSummaryPaise({
    items: [
      { quantity: 3, unit_price: 3.5 },
      { quantity: 5, unit_price: 0.8 },
      { quantity: 1, unit_price: 0.1 },
      { quantity: 1, unit_price: 0.2 },
    ],
    discountAmount: 0.3,
    taxAmount: 1.5,
  });

  assert.equal(summary.subtotal, 14.8);
  assert.equal(summary.grandTotal, 16);
  assert.equal(summary.netPaise, 1600);
});

test('isValidUuid supports seeded non-v4 hex IDs and rejects malformed strings', () => {
  assert.equal(isValidUuid(DEFAULT_CASHIER_UUID), true);
  assert.equal(isValidUuid('c0000000-0000-0000-0000-000000000001'), true);
  assert.equal(isValidUuid('LAB-12345'), false);
  assert.equal(isValidUuid(''), false);
});

test('stripEmptyOptionalFields removes empty strings without dropping numbers or booleans', () => {
  const cleaned = stripEmptyOptionalFields({
    patient_id: 'c0000000-0000-0000-0000-000000000001',
    reference_no: '',
    discount_amount: 0,
    active: false,
    line_items: [{ description: 'CBC', source_id: '   ', quantity: 1 }],
  });

  assert.equal('reference_no' in cleaned, false);
  assert.equal(cleaned.discount_amount, 0);
  assert.equal(cleaned.active, false);
  assert.equal('source_id' in cleaned.line_items[0], false);
});

test('clampPagination caps limit to 1..100 and page >= 1', () => {
  assert.deepEqual(clampPagination({ page: 0, limit: 500 }), { page: 1, limit: 100 });
  assert.deepEqual(clampPagination({ page: -3, limit: 0 }), { page: 1, limit: 20 });
  assert.deepEqual(clampPagination({ page: 2, limit: 50 }), { page: 2, limit: 50 });
});

test('sanitizeLineItems rejects invalid quantities, prices, and non-UUID source_id', () => {
  assert.throws(() => sanitizeLineItems([{ description: 'Test', quantity: 0, unit_price: 10 }]));
  assert.throws(() => sanitizeLineItems([{ description: 'Test', quantity: 1, unit_price: -5 }]));
  assert.throws(() =>
    sanitizeLineItems([{ description: 'Test', quantity: 1, unit_price: 50, source_id: 'bad-id' }])
  );

  const ok = sanitizeLineItems([
    { description: '  CBC  ', quantity: '2', unit_price: 350, source_id: '' },
  ]);
  assert.deepEqual(ok, [
    { charge_type: 'misc', description: 'CBC', quantity: 2, unit_price: 350 },
  ]);
});

test('invoice lifecycle guards protect settled/partial bills from silent edits or cancellation', () => {
  assert.equal(canAddLineItemsToInvoice({ status: 'draft' }), true);
  assert.equal(canAddLineItemsToInvoice({ status: 'issued' }), true);
  assert.equal(canAddLineItemsToInvoice({ status: 'partially_paid' }), false);
  assert.equal(canAddLineItemsToInvoice({ status: 'paid' }), false);
  assert.equal(canAddLineItemsToInvoice({ status: 'cancelled' }), false);

  assert.equal(canCancelInvoice({ status: 'draft', total_amount: 500, paid: 0 }), true);
  assert.equal(canCancelInvoice({ status: 'issued', total_amount: 500, paid: 0 }), true);
  assert.equal(
    canCancelInvoice({ status: 'partially_paid', total_amount: 500, paid: 200, balance_due: 300 }),
    false
  );
  assert.equal(canCancelInvoice({ status: 'paid', total_amount: 500, paid: 500 }), false);
  assert.equal(canCancelInvoice({ status: 'cancelled', total_amount: 500, paid: 0 }), false);
});

test('Razorpay config blocks rzp_live_* keys unless server-side verification is enabled', async () => {
  assert.throws(
    () =>
      getRazorpayCheckoutConfig({
        VITE_RAZORPAY_KEY_ID: 'rzp_live_1234567890',
        VITE_RAZORPAY_SERVER_VERIFY: 'false',
      }),
    /Live Razorpay keys/
  );

  const testDemoCfg = getRazorpayCheckoutConfig({
    VITE_RAZORPAY_KEY_ID: 'rzp_test_samplekey123',
    VITE_RAZORPAY_SERVER_VERIFY: 'false',
  });
  assert.equal(testDemoCfg.mode, 'test-demo');
  assert.equal(testDemoCfg.serverVerify, false);

  const statusRes = await getGatewayStatus({
    VITE_RAZORPAY_KEY_ID: 'rzp_test_samplekey123',
    VITE_RAZORPAY_SERVER_VERIFY: 'false',
  });
  assert.equal(statusRes.gateway.serverVerified, false);

  await assert.rejects(
    () =>
      createRazorpayOrder('ff000000-0000-0000-0000-000000000001', 500, {
        VITE_RAZORPAY_KEY_ID: 'rzp_test_samplekey123',
        VITE_RAZORPAY_SERVER_VERIFY: 'false',
      }),
    /disabled/
  );
});

test('verifyRazorpayPayment fails closed on backend error without falling back to recordPayment', async () => {
  const originalPost = financeApi.post;
  const calledPaths = [];
  financeApi.post = async (url) => {
    calledPaths.push(url);
    const err = new Error('Signature verification failed');
    err.response = { status: 400, data: { error: 'Invalid Razorpay signature' } };
    throw err;
  };

  try {
    await assert.rejects(
      () =>
        verifyRazorpayPayment(
          'ff000000-0000-0000-0000-000000000001',
          { razorpayOrderId: 'order_1', razorpayPaymentId: 'pay_1', razorpaySignature: 'bad' },
          '',
          { VITE_RAZORPAY_KEY_ID: 'rzp_test_123', VITE_RAZORPAY_SERVER_VERIFY: 'true' }
        ),
      /Invalid Razorpay signature|Signature verification failed/
    );
    assert.deepEqual(calledPaths, ['/ff000000-0000-0000-0000-000000000001/razorpay/verify']);
  } finally {
    financeApi.post = originalPost;
  }
});

test('checkBackendHealth probes /health first and rejects non-JSON HTML fallbacks', async () => {
  const originalGet = axios.get;
  const originalFinanceGet = financeApi.get;
  const requestedUrls = [];
  axios.get = async (url) => {
    requestedUrls.push(url);
    return { data: { status: 'ok' } };
  };

  try {
    const res = await checkBackendHealth();
    assert.equal(res.online, true);
    assert.equal(requestedUrls[0], '/health');

    axios.get = async () => ({ data: '<!doctype html><html></html>' });
    financeApi.get = async () => {
      throw new Error('ECONNREFUSED');
    };
    const offlineRes = await checkBackendHealth();
    assert.equal(offlineRes.online, false);
  } finally {
    axios.get = originalGet;
    financeApi.get = originalFinanceGet;
  }
});

test('getErrorMessage formats EC2 Zod details arrays and string details', () => {
  assert.equal(
    getErrorMessage({
      response: {
        data: {
          error: 'Validation failed',
          details: [{ field: 'amount', message: 'must be > 0' }],
        },
      },
    }),
    'Validation failed (must be > 0)'
  );
  assert.equal(
    getErrorMessage({
      response: {
        data: { error: 'Conflict', details: 'Duplicate record' },
      },
    }),
    'Conflict (Duplicate record)'
  );
});

test('aggregateInvoiceStats excludes cancelled invoices and sums payments accurately in paise', () => {
  const stats = aggregateInvoiceStats(
    [
      {
        id: '1',
        status: 'paid',
        total_amount: 885.5,
        paid: 885.5,
        balance_due: 0,
        visit_date: '2026-10-27',
        payments: [{ amount: 885.5, paid_at: new Date().toISOString() }],
      },
      {
        id: '2',
        status: 'draft',
        total_amount: 500,
        paid: 0,
        balance_due: 500,
        visit_date: '2026-10-27',
        payments: [],
      },
      {
        id: '3',
        status: 'cancelled',
        total_amount: 300,
        paid: 0,
        balance_due: 300,
        visit_date: '2026-10-27',
        payments: [],
      },
    ],
    3,
    'Asia/Kolkata'
  );

  assert.equal(stats.data.overall.totalRevenue, 885.5);
  assert.equal(stats.data.overall.totalInvoiced, 1385.5);
  assert.equal(stats.data.overall.totalPendingDue, 0);
  assert.equal(stats.data.today.revenue, 885.5);
});

test('authSession and WhatsApp preserve portal tokens and reject missing phone numbers', () => {
  setAuthTokenProvider(() => 'jwt_test_token');
  assert.equal(getAuthToken(), 'jwt_test_token');
  setAuthTokenProvider(null);

  assert.equal(getPortalTokenFromSearch('?token=abc.def.123'), 'abc.def.123');

  const msg = buildWhatsAppInvoiceMessage(
    {
      id: 'ff000000-0000-0000-0000-000000000001',
      status: 'issued',
      total_amount: 500,
      paid: 0,
      balance_due: 500,
      portal_token: 'signed_portal_tok',
      patient: { first_name: 'Amit', last_name: 'Verma', uhid: 'HIMS-2026-00001', phone: '+919876543210' },
      line_items: [{ description: 'OPD Consultation', quantity: 1, line_total: 500 }],
    },
    'https://billing.example.com'
  );
  assert.match(msg, /\/pay\/ff000000-0000-0000-0000-000000000001\?token=signed_portal_tok/);
  assert.match(msg, /\/bills\/ff000000-0000-0000-0000-000000000001\/receipt\?token=signed_portal_tok/);

  const missingPhone = dispatchBillViaWhatsApp({ id: '1', patient: { first_name: 'NoPhone' } }, false);
  assert.equal(missingPhone.success, false);
  assert.equal(missingPhone.reason, 'missing_phone');
});

test('getPublicAppOrigin avoids localhost using VITE_PUBLIC_APP_URL, public browser origin, or dev LAN IP', () => {
  assert.equal(isLoopbackOrigin('http://localhost:3000'), true);
  assert.equal(isLoopbackOrigin('http://127.0.0.1:3000'), true);
  assert.equal(isLoopbackOrigin('https://lipms-billing.vercel.app'), false);

  // 1) Explicit VITE_PUBLIC_APP_URL takes highest priority
  assert.equal(
    getPublicAppOrigin(
      { VITE_PUBLIC_APP_URL: 'https://lipms-billing.vercel.app/' },
      { origin: 'http://localhost:3000' },
      'http://10.244.59.52:3000'
    ),
    'https://lipms-billing.vercel.app'
  );

  // 2) Non-localhost browser origin is preserved when VITE_PUBLIC_APP_URL is unset
  assert.equal(
    getPublicAppOrigin({}, { origin: 'https://billing.hospital.org' }, 'http://10.244.59.52:3000'),
    'https://billing.hospital.org'
  );

  // 3) Localhost browser origin falls back to detected dev LAN IP for same-Wi-Fi mobile access
  assert.equal(
    getPublicAppOrigin({}, { origin: 'http://localhost:3000' }, 'http://10.244.59.52:3000'),
    'http://10.244.59.52:3000'
  );

  // 4) Private LAN vs public EC2/nip.io detection
  assert.equal(isPrivateNetworkOrigin('http://10.244.59.52:3000'), true);
  assert.equal(isPrivateNetworkOrigin('http://192.168.1.25:3000'), true);
  assert.equal(isPrivateNetworkOrigin('http://172.16.10.4:3000'), true);
  assert.equal(isPrivateNetworkOrigin('http://billing.local:3000'), true);
  assert.equal(isPrivateNetworkOrigin('https://3.111.31.60.nip.io'), false);
  assert.equal(isPrivateNetworkOrigin('http://localhost:3000'), false);
});

test('EC2 public origin produces internet-reachable WhatsApp payment and receipt links', () => {
  const origin = getPublicAppOrigin(
    { VITE_PUBLIC_APP_URL: 'https://3.111.31.60.nip.io/' },
    { origin: 'http://localhost:3000' },
    'http://10.244.59.52:3000'
  );
  assert.equal(origin, 'https://3.111.31.60.nip.io');

  const msg = buildWhatsAppInvoiceMessage(
    {
      id: '8fda6e41-8738-4cfb-8569-861d220afa1c',
      status: 'issued',
      total_amount: 450,
      paid: 0,
      balance_due: 450,
      portal_token: 'tok_ec2',
      patient: { first_name: 'Priya', last_name: 'Nair', uhid: 'HIMS-2026-00009', phone: '9876543210' },
      line_items: [{ description: 'CBC', quantity: 1, line_total: 450 }],
    },
    origin
  );

  assert.match(msg, /https:\/\/3\.111\.31\.60\.nip\.io\/pay\/8fda6e41-8738-4cfb-8569-861d220afa1c\?token=tok_ec2/);
  assert.match(msg, /https:\/\/3\.111\.31\.60\.nip\.io\/bills\/8fda6e41-8738-4cfb-8569-861d220afa1c\/receipt\?token=tok_ec2/);
});

test('getInvoiceAmounts resolves both summary and flat snake_case payloads cleanly', () => {
  const res = getInvoiceAmounts({
    subtotal: 890,
    discount_amount: 50,
    tax_amount: 25,
    total_amount: 865,
    summary: { amount_paid: 300, balance_due: 565 },
  });
  assert.deepEqual(res, {
    subtotal: 890,
    discountAmount: 50,
    taxAmount: 25,
    totalAmount: 865,
    paidAmount: 300,
    balanceDue: 565,
  });
});

test('aggregatePatientAccountSummary handles v1.2.2 InvoiceSummary[] arrays accurately', () => {
  assert.equal(aggregatePatientAccountSummary([]), null);

  const summary = aggregatePatientAccountSummary([
    { id: '1', status: 'paid', total: 500.5, amount_paid: 500.5, balance_due: 0 },
    { id: '2', status: 'partially_paid', total: 885.5, amount_paid: 500, balance_due: 385.5 },
    { id: '3', status: 'cancelled', total: 400, amount_paid: 0, balance_due: 0 },
  ]);

  assert.deepEqual(summary, {
    totalVisits: 2,
    totalInvoiced: 1386,
    totalPaid: 1000.5,
    totalBalanceDue: 385.5,
  });
});

test('shouldTriggerAuthRedirect enforces v1.2.2 401 rules for auth & X-Portal-Token paths', () => {
  assert.equal(
    shouldTriggerAuthRedirect({ status: 401, requestUrl: '/', baseURL: '/api/finance', pathname: '/bills' }),
    true
  );
  assert.equal(
    shouldTriggerAuthRedirect({ status: 403, requestUrl: '/stats', baseURL: '/api/finance', pathname: '/' }),
    false
  );
  assert.equal(
    shouldTriggerAuthRedirect({ status: 401, requestUrl: '/login', baseURL: '/api/auth', pathname: '/login' }),
    false
  );
  assert.equal(
    shouldTriggerAuthRedirect({
      status: 401,
      requestUrl: '/123',
      baseURL: '/api/finance',
      headers: { 'X-Portal-Token': 'ptok' },
      pathname: '/bills/123',
    }),
    false
  );
  assert.equal(
    shouldTriggerAuthRedirect({
      status: 401,
      requestUrl: '/123',
      baseURL: '/api/finance',
      pathname: '/pay/123',
    }),
    false
  );
  assert.equal(
    shouldTriggerAuthRedirect({
      status: 401,
      requestUrl: '/123',
      baseURL: '/api/finance',
      pathname: '/bills/123/receipt',
      search: '?token=ptok',
    }),
    false
  );
});

test('buildUnbilledChargeSuggestions deduplicates non-cancelled billed source_ids across modules', () => {
  const suggestions = buildUnbilledChargeSuggestions({
    consultations: [
      { id: 'con-1', chief_complaint: 'Chest pain', status: 'completed', doctor: { full_name: 'Priya Sharma' } },
      { id: 'con-2', chief_complaint: 'Fever', status: 'open' },
    ],
    labOrders: [
      {
        id: 'ord-1',
        status: 'resulted',
        priority: 'routine',
        created_at: '2026-12-06T10:00:00Z',
        items: [
          { id: 'lab-item-1', test_id: 'test-cbc', test_name: 'Complete Blood Count' },
          { id: 'lab-item-2', test_id: 'test-lipid', test_name: 'Lipid Profile' },
        ],
      },
    ],
    labTests: [
      { id: 'test-cbc', test_name: 'Complete Blood Count', price: 350 },
      { id: 'test-lipid', test_name: 'Lipid Profile', price: 600 },
    ],
    dispenseOrders: [
      {
        id: 'disp-1',
        total_amount: 45.5,
        dispensed_at: '2026-12-06T11:00:00Z',
        items: [{ drug_name: 'Dolo 650', quantity: 10 }],
      },
      {
        id: 'disp-2',
        total_amount: 120,
        dispensed_at: '2026-12-06T12:00:00Z',
        items: [{ drug_name: 'Amoxicillin 500', quantity: 15 }],
      },
    ],
    existingInvoices: [
      {
        id: 'inv-1',
        status: 'issued',
        line_items: [
          { source_id: 'con-1' },
          { source_id: 'lab-item-1' },
        ],
      },
      {
        id: 'inv-cancelled',
        status: 'cancelled',
        line_items: [
          { source_id: 'disp-1' }, // Cancelled invoice should NOT block billing disp-1 again
        ],
      },
    ],
  });

  assert.equal(suggestions.length, 4);
  assert.deepEqual(
    suggestions.map((s) => ({ source_id: s.source_id, charge_type: s.charge_type, unit_price: s.unit_price })),
    [
      { source_id: 'con-2', charge_type: 'consultation', unit_price: 500 },
      { source_id: 'lab-item-2', charge_type: 'lab', unit_price: 600 },
      { source_id: 'disp-1', charge_type: 'pharmacy', unit_price: 45.5 },
      { source_id: 'disp-2', charge_type: 'pharmacy', unit_price: 120 },
    ]
  );
});

test('createRazorpayOrder enforces >= ₹1.00 minimum before hitting backend', async () => {
  await assert.rejects(
    () =>
      createRazorpayOrder('ff000000-0000-0000-0000-000000000001', 0.5, {
        VITE_RAZORPAY_KEY_ID: 'rzp_test_123',
        VITE_RAZORPAY_SERVER_VERIFY: 'true',
      }),
    /minimum payment amount of ₹1\.00/
  );
});

test('prescription billing sync prices prescribed drugs from inventory and deduplicates against dispenses', async () => {
  assert.equal(estimatePrescriptionQuantity({ frequency: '1-0-1', duration_days: 5 }), 10);
  assert.equal(estimatePrescriptionQuantity({ frequency: 'TID', duration_days: 3 }), 9);
  assert.equal(estimatePrescriptionQuantity({ frequency: 'OD', duration_days: 7, quantity: 14 }), 14);

  const drugs = [
    { id: 'dd000000-0000-0000-0000-000000000001', name: 'Dolo 650', generic_name: 'Paracetamol 650mg', unit: 'strip', price_per_unit: 3.5 },
    { id: 'dd000000-0000-0000-0000-000000000005', name: 'Amoxicillin 500', generic_name: 'Amoxicillin 500mg', unit: 'strip', price_per_unit: 8.0 },
  ];
  assert.equal(matchDrugFromCatalog('paracetamol 650mg', drugs)?.id, 'dd000000-0000-0000-0000-000000000001');

  const suggestions = buildUnbilledChargeSuggestions({
    consultations: [
      {
        id: 'con-10',
        chief_complaint: 'Fever',
        status: 'completed',
        prescriptions: [
          { id: 'rx-1', drug_name: 'Dolo 650', dosage: '650mg', frequency: '1-0-1', duration_days: 5 },
          { id: 'rx-2', drug_name: 'Amoxicillin 500', dosage: '500mg', frequency: 'TID', duration_days: 3 },
        ],
      },
    ],
    dispenseOrders: [
      { id: 'disp-1', prescription_id: 'rx-2', total_amount: 72, items: [{ drug_name: 'Amoxicillin 500', quantity: 9 }] },
    ],
    drugsCatalog: drugs,
    existingInvoices: [],
  });

  // con-10 (consultation), rx-1 (pharmacy from prescription), disp-1 (dispense); rx-2 skipped because disp-1 already covers it
  assert.deepEqual(
    suggestions.map((s) => ({ source_id: s.source_id, charge_type: s.charge_type, quantity: s.quantity, unit_price: s.unit_price })),
    [
      { source_id: 'con-10', charge_type: 'consultation', quantity: 1, unit_price: 500 },
      { source_id: 'rx-1', charge_type: 'pharmacy', quantity: 10, unit_price: 3.5 },
      { source_id: 'disp-1', charge_type: 'pharmacy', quantity: 1, unit_price: 72 },
    ]
  );

  const origWindow = globalThis.window;
  const store = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
  };
  const origClinGet = clinicalApi.get;
  const origLimsGet = limsApi.get;
  const origPharmGet = pharmacyApi.get;
  const origFinGet = financeApi.get;

  clinicalApi.get = async () => ({ data: { data: [] } });
  limsApi.get = async () => ({ data: { data: [] } });
  pharmacyApi.get = async (url) =>
    String(url).includes('/drugs') ? { data: { data: drugs } } : { data: { data: [] } };
  financeApi.get = async () => ({
    data: { success: true, data: [], pagination: { total: 0, total_pages: 1, page: 1, limit: 100 } },
  });

  try {
    const pid = 'c0000000-0000-0000-0000-000000000099';
    saveSyncedConsultationForBilling({
      patient_id: pid,
      consultation_id: 'con-sync-1',
      doctor_name: 'Dr. Priya Sharma',
      chief_complaint: 'Cough',
      prescriptions: [{ id: 'rx-sync-1', drug_name: 'Dolo 650', dosage: '650mg', frequency: 'BD', duration_days: 4 }],
      drugsCatalog: drugs,
    });
    assert.equal(getSyncedBillingChargesForPatient(pid).length, 2);

    const billingRes = await fetchUnbilledChargesForPatient(pid, { role: 'billing' });
    assert.equal(billingRes.suggestions.length, 2);
    assert.equal(billingRes.suggestions[0].charge_type, 'consultation');
    assert.equal(billingRes.suggestions[1].charge_type, 'pharmacy');
    assert.equal(billingRes.suggestions[1].quantity, 8);
    assert.equal(billingRes.suggestions[1].unit_price, 3.5);
  } finally {
    globalThis.window = origWindow;
    clinicalApi.get = origClinGet;
    limsApi.get = origLimsGet;
    pharmacyApi.get = origPharmGet;
    financeApi.get = origFinGet;
  }
});

test('fetchPendingBillingEncounters surfaces unbilled doctor prescriptions for billing and admin without duplicates', async () => {
  const drugs = [
    { id: 'dd000000-0000-0000-0000-000000000001', name: 'Dolo 650', unit: 'strip', price_per_unit: 3.5 },
  ];
  const origWindow = globalThis.window;
  const store = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
  };

  const origClinGet = clinicalApi.get;
  const origOpdGet = opdApi.get;
  const origLimsGet = limsApi.get;
  const origPharmGet = pharmacyApi.get;
  const origFinGet = financeApi.get;
  const origPatGet = patientApi.get;

  let clinicalCalled = false;
  clinicalApi.get = async () => {
    clinicalCalled = true;
    return {
      data: {
        data: [
          {
            id: 'con-admin-1',
            patient_id: 'c0000000-0000-0000-0000-000000000011',
            patient_name: 'Ramesh Rao',
            chief_complaint: 'Fever',
            prescriptions: [
              { id: 'rx-admin-1', drug_name: 'Dolo 650', dosage: '650mg', frequency: '1-0-1', duration_days: 3 },
            ],
          },
        ],
      },
    };
  };
  opdApi.get = async () => ({
    data: {
      data: [
        {
          id: 'appt-22',
          patient_id: 'c0000000-0000-0000-0000-000000000022',
          patient: { full_name: 'Cross Browser Patient', uhid: 'UHID-22' },
          status: 'completed',
          appointment_date: '2026-12-17',
        },
      ],
    },
  });
  limsApi.get = async () => ({ data: { data: [] } });
  pharmacyApi.get = async (url) =>
    String(url).includes('/drugs') ? { data: { data: drugs } } : { data: { data: [] } };
  financeApi.get = async () => ({
    data: { success: true, data: [], pagination: { total: 0, total_pages: 1, page: 1, limit: 100 } },
  });
  patientApi.get = async () => ({ data: { data: null } });

  try {
    const pidSync = 'c0000000-0000-0000-0000-000000000011';
    saveSyncedConsultationForBilling({
      patient_id: pidSync,
      patient_name: 'Ramesh Rao',
      patient_uhid: 'UHID-11',
      consultation_id: 'con-admin-1',
      doctor_name: 'Dr. Anand',
      chief_complaint: 'Fever',
      prescriptions: [
        { id: 'rx-admin-1', drug_name: 'Dolo 650', dosage: '650mg', frequency: '1-0-1', duration_days: 3, quantity: 7 },
      ],
      drugsCatalog: drugs,
    });

    // Billing role should NOT hit /api/clinical, and sees both local synced Rx (qty 7 preserved) and completed OPD fallback
    const billingQueue = await fetchPendingBillingEncounters({ role: 'billing' });
    assert.equal(clinicalCalled, false);
    assert.equal(billingQueue.length, 2);

    const syncedGroup = billingQueue.find((g) => g.patient_id === pidSync);
    assert.equal(syncedGroup.patient_name, 'Ramesh Rao');
    assert.equal(syncedGroup.items.length, 2);
    assert.equal(syncedGroup.items[1].quantity, 7);
    assert.equal(syncedGroup.autoBillable, true);

    const opdFallbackGroup = billingQueue.find(
      (g) => g.patient_id === 'c0000000-0000-0000-0000-000000000022'
    );
    assert.equal(opdFallbackGroup.autoBillable, false);

    // Admin role calls /api/clinical and deduplicates against synced local entries cleanly
    const adminQueue = await fetchPendingBillingEncounters({ role: 'admin' });
    assert.equal(clinicalCalled, true);
    const adminGroup = adminQueue.find((g) => g.patient_id === pidSync);
    assert.equal(adminGroup.items.length, 2);
    assert.equal(adminGroup.items[1].quantity, 7);
  } finally {
    globalThis.window = origWindow;
    clinicalApi.get = origClinGet;
    opdApi.get = origOpdGet;
    limsApi.get = origLimsGet;
    pharmacyApi.get = origPharmGet;
    financeApi.get = origFinGet;
    patientApi.get = origPatGet;
  }
});

test('createAndIssueInvoice creates and immediately issues invoice, and markSyncedConsultationsBilled clears queue without hiding doctor Qty', async () => {
  const origWindow = globalThis.window;
  const store = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
  };

  const origPost = financeApi.post;
  const origPatch = financeApi.patch;
  const calls = [];
  const invId = 'a1111111-1111-4111-8111-111111111111';
  const pid = 'c0000000-0000-0000-0000-000000000044';

  financeApi.post = async (url, body) => {
    calls.push(['POST', url, body]);
    return {
      data: {
        data: {
          id: invId,
          patient_id: pid,
          status: 'draft',
          line_items: body.line_items,
        },
      },
    };
  };
  financeApi.patch = async (url) => {
    calls.push(['PATCH', url]);
    return {
      data: {
        data: {
          id: invId,
          patient_id: pid,
          status: 'issued',
        },
      },
    };
  };

  try {
    saveSyncedConsultationForBilling({
      patient_id: pid,
      patient_name: 'Meera Nair',
      consultation_id: 'con-fast-1',
      prescriptions: [
        { id: 'rx-fast-1', drug_name: 'Dolo 650', dosage: '650mg', frequency: '1-0-1', duration_days: 3, quantity: 7 },
      ],
      drugsCatalog: [{ id: 'dd000000-0000-0000-0000-000000000001', name: 'Dolo 650', price_per_unit: 3.5 }],
    });
    assert.equal(getAllSyncedBillingEntries().length, 2);

    const issued = await createAndIssueInvoice({
      patient_id: pid,
      visit_date: '2026-12-17',
      line_items: [
        { charge_type: 'pharmacy', description: 'Dolo 650 (650mg · 1-0-1 · 3d)', quantity: 7, unit_price: 3.5 },
      ],
    });
    assert.equal(issued.id, invId);
    assert.equal(issued.status, 'issued');
    assert.deepEqual(
      calls.map((c) => [c[0], c[1]]),
      [
        ['POST', '/'],
        ['PATCH', `/${invId}/issue`],
      ]
    );

    markSyncedConsultationsBilled({
      patient_id: pid,
      consultation_ids: ['con-fast-1'],
      invoice_id: invId,
    });
    assert.equal(getAllSyncedBillingEntries().length, 0);
    assert.equal(getSyncedBillingChargesForPatient(pid, { includeBilled: true }).length, 2);
  } finally {
    globalThis.window = origWindow;
    financeApi.post = origPost;
    financeApi.patch = origPatch;
  }
});
