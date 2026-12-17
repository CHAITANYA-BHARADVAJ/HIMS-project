import test from 'node:test';
import assert from 'node:assert/strict';
import { matchRoutes } from 'react-router-dom';

import {
  canAccessRoute,
  clearAuthSession,
  extractSsoTokenFromLocation,
  getAuthToken,
  getCentralLoginUrl,
  getDefaultRouteForRole,
  getRoleCapabilities,
  getStaffLoginPath,
  getStoredAuthUser,
  isPublicPortalRoute,
  setAuthSession,
  stripSsoTokenFromLocation,
} from '../src/utils/authSession.js';
import { ROLES, fromTimestamptz, toTimestamptz } from '../src/types.js';
import { normAppointment, normDoctor, normPatient, api as himsUnifiedApi } from '../src/services/api.js';
import {
  isNotFutureDate,
  isValidCalendarDate,
  isValidPhone,
  nullifyEmptyOptionalKeys,
} from '../src/utils/himsHelpers.js';
import {
  clinicalApi,
  limsApi,
  patientApi,
  pharmacyApi,
} from '../src/api/httpClient.js';
import { createPatient, updatePatient } from '../src/api/patientsApi.js';
import { getLabReportDownloadUrl } from '../src/api/limsApi.js';
import { getInvoiceAmounts } from '../src/utils/invoiceHelpers.js';
import {
  buildUnbilledChargeSuggestions,
  createInvoice,
  fetchUnbilledChargesForPatient,
  financeApi,
} from '../src/api/billApi.js';

function createMockLocalStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
}

test('extractSsoTokenFromLocation supports query/hash SSO handoff without hijacking X-Portal-Token links', () => {
  assert.equal(extractSsoTokenFromLocation('/', '?token=jwt_123&patientId=p1', ''), 'jwt_123');
  assert.equal(extractSsoTokenFromLocation('/', '?token=Bearer%20jwt_bearer', ''), 'jwt_bearer');
  assert.equal(extractSsoTokenFromLocation('/bills/new', '?access_token=jwt_456', ''), 'jwt_456');
  assert.equal(extractSsoTokenFromLocation('/bills', '', '#token=jwt_hash&view=list'), 'jwt_hash');
  assert.equal(extractSsoTokenFromLocation('/', '', '#access_token=jwt_frag'), 'jwt_frag');

  // Sentinel strings and whitespace must be rejected
  assert.equal(extractSsoTokenFromLocation('/', '?token=undefined', ''), '');
  assert.equal(extractSsoTokenFromLocation('/', '?token=null', ''), '');
  assert.equal(extractSsoTokenFromLocation('/', '?token=bad%20tok', ''), '');

  // Public patient payment & standalone receipt links MUST preserve ?token= as X-Portal-Token
  assert.equal(isPublicPortalRoute('/pay/inv-1', '?token=portal_tok'), true);
  assert.equal(extractSsoTokenFromLocation('/pay/inv-1', '?token=portal_tok', ''), '');
  assert.equal(extractSsoTokenFromLocation('/portal/pay/inv-1', '?token=portal_tok', ''), '');
  assert.equal(extractSsoTokenFromLocation('/bills/inv-1/receipt', '?token=portal_tok', ''), '');

  // Staff access_token or hash token on receipt still extracts cleanly
  assert.equal(
    extractSsoTokenFromLocation('/bills/inv-1/receipt', '?access_token=staff_jwt', ''),
    'staff_jwt'
  );
  assert.equal(
    extractSsoTokenFromLocation('/bills/inv-1/receipt', '?token=portal_tok', '#token=staff_jwt'),
    'staff_jwt'
  );
});

test('stripSsoTokenFromLocation scrubs SSO tokens while preserving functional query params & portal tokens', () => {
  assert.equal(
    stripSsoTokenFromLocation('/bills/new', '?patientId=p-123&token=secret_jwt', ''),
    '/bills/new?patientId=p-123'
  );
  assert.equal(
    stripSsoTokenFromLocation('/', '?access_token=jwt_1&status=issued', '#jwt=jwt_2&section=top'),
    '/?status=issued#section=top'
  );
  assert.equal(
    stripSsoTokenFromLocation('/bills/inv-1/receipt', '?token=portal_tok', ''),
    '/bills/inv-1/receipt?token=portal_tok'
  );
  assert.equal(
    stripSsoTokenFromLocation('/pay/inv-1', '?token=portal_tok&amount=250', ''),
    '/pay/inv-1?token=portal_tok&amount=250'
  );
});

test('getCentralLoginUrl validates URL schemes safely', () => {
  assert.equal(getCentralLoginUrl({ VITE_CENTRAL_LOGIN_URL: '' }), '');
  assert.equal(
    getCentralLoginUrl({ VITE_CENTRAL_LOGIN_URL: 'https://hims.hospital/login' }),
    'https://hims.hospital/login'
  );
  assert.equal(
    getCentralLoginUrl({ VITE_CENTRAL_LOGIN_URL: 'http://localhost:3000/login' }),
    'http://localhost:3000/login'
  );
  assert.equal(getCentralLoginUrl({ VITE_CENTRAL_LOGIN_URL: '/central-login' }), '/central-login');
  assert.equal(getCentralLoginUrl({ VITE_CENTRAL_LOGIN_URL: 'javascript:alert(1)' }), '');
  assert.equal(getCentralLoginUrl({ VITE_CENTRAL_LOGIN_URL: '//evil.example/login' }), '');
});

test('shared localStorage supports central HIMS token key variants and pct_hims_jwt_session_v2', () => {
  const origWindow = globalThis.window;
  globalThis.window = {
    localStorage: createMockLocalStorage({ token: 'central_shared_jwt' }),
  };
  try {
    assert.equal(getAuthToken(), 'central_shared_jwt');
    clearAuthSession();
    assert.equal(getAuthToken(), '');

    globalThis.window.localStorage.setItem('access_token', 'central_access_jwt');
    assert.equal(getAuthToken(), 'central_access_jwt');
    clearAuthSession();

    // Verify pct_hims_jwt_session_v2 format used by HIMS-frontend
    globalThis.window.localStorage.setItem(
      'pct_hims_jwt_session_v2',
      JSON.stringify({ token: 'pct_jwt_123', user: { id: 'u1', role: 'doctor', full_name: 'Dr. Test' } })
    );
    assert.equal(getAuthToken(), 'pct_jwt_123');
    assert.equal(getStoredAuthUser()?.role, 'doctor');

    setAuthSession('unified_jwt_999', { id: 'u2', role: 'billing', full_name: 'Cashier' });
    assert.equal(getAuthToken(), 'unified_jwt_999');
    assert.equal(getStoredAuthUser()?.role, 'billing');
    assert.equal(JSON.parse(globalThis.window.localStorage.getItem('pct_hims_jwt_session_v2')).token, 'unified_jwt_999');

    clearAuthSession();
    assert.equal(getAuthToken(), '');
    assert.equal(getStoredAuthUser(), null);
    assert.equal(globalThis.window.localStorage.getItem('pct_hims_jwt_session_v2'), null);
  } finally {
    globalThis.window = origWindow;
  }
});

test('Unified HIMS RBAC route & capability matrix enforces permissions across all portals', () => {
  assert.equal(getDefaultRouteForRole('billing'), '/billing');
  assert.equal(getDefaultRouteForRole('admin'), '/admin');
  assert.equal(getDefaultRouteForRole('doctor'), '/doctor');
  assert.equal(getDefaultRouteForRole('receptionist'), '/receptionist');
  assert.equal(getDefaultRouteForRole('patient'), '/patient');
  assert.equal(getDefaultRouteForRole(''), '/');
  assert.equal(getStaffLoginPath({ VITE_CENTRAL_LOGIN_URL: '' }), '/staff-login');
  assert.equal(
    getStaffLoginPath({ VITE_CENTRAL_LOGIN_URL: 'https://hims.hospital/login' }),
    'https://hims.hospital/login'
  );

  // Admin: Admin portal + full billing module access
  assert.equal(canAccessRoute('admin', '/admin'), true);
  assert.equal(canAccessRoute('admin', '/billing'), true);
  assert.equal(canAccessRoute('admin', '/bills'), true);
  assert.equal(canAccessRoute('admin', '/bills/new'), true);
  assert.equal(canAccessRoute('admin', '/billing/bills/new'), true);
  assert.equal(canAccessRoute('admin', '/bills/ff000000-0000-0000-0000-000000000001'), true);
  assert.equal(canAccessRoute('admin', '/doctor'), false);
  assert.equal(canAccessRoute('admin', '/patient'), false);

  // Billing: full billing module access, blocked from other portals
  assert.equal(canAccessRoute('billing', '/billing'), true);
  assert.equal(canAccessRoute('billing', '/bills'), true);
  assert.equal(canAccessRoute('billing', '/bills/new'), true);
  assert.equal(canAccessRoute('billing', '/billing/bills/new'), true);
  assert.equal(canAccessRoute('billing', '/bills/ff000000-0000-0000-0000-000000000001'), true);
  assert.equal(canAccessRoute('billing', '/admin'), false);
  assert.equal(canAccessRoute('billing', '/doctor'), false);
  assert.equal(canAccessRoute('billing', '/receptionist'), false);
  assert.equal(canAccessRoute('billing', '/patient'), false);

  // Doctor & receptionist: own portal + read-only billing access (no /bills/new)
  assert.equal(canAccessRoute('doctor', '/doctor'), true);
  assert.equal(canAccessRoute('doctor', '/receptionist'), false);
  assert.equal(canAccessRoute('receptionist', '/receptionist'), true);
  assert.equal(canAccessRoute('receptionist', '/doctor'), false);

  for (const role of ['doctor', 'receptionist']) {
    assert.equal(canAccessRoute(role, '/billing'), true);
    assert.equal(canAccessRoute(role, '/bills'), true);
    assert.equal(canAccessRoute(role, '/bills/new'), false);
    assert.equal(canAccessRoute(role, '/billing/bills/new'), false);
    assert.equal(getRoleCapabilities(role).canMutateBilling, false);
  }

  // Non-billing staff roles blocked from billing module routes
  for (const role of ['nurse', 'lab_tech', 'pharmacist']) {
    assert.equal(canAccessRoute(role, '/billing'), false);
    assert.equal(canAccessRoute(role, '/bills'), false);
    assert.equal(canAccessRoute(role, '/bills/new'), false);
  }

  // Patient token: patient portal + own bill detail/receipt only, never billing desk or /bills list
  assert.equal(canAccessRoute('patient', '/patient'), true);
  assert.equal(canAccessRoute('patient', '/billing'), false);
  assert.equal(canAccessRoute('patient', '/bills/'), false);
  assert.equal(canAccessRoute('patient', '/bills/new/'), false);
  assert.equal(canAccessRoute('patient', '/bills/ff000000-0000-0000-0000-000000000001'), true);
});

test('HIMS-frontend normalization & date helpers work consistently with unified types', () => {
  assert.equal(ROLES.BILLING, 'billing');
  const iso = toTimestamptz('2026-12-08', '10:30');
  assert.match(iso, /Z$/);
  assert.deepEqual(fromTimestamptz(iso), { date: '2026-12-08', slot: '10:30' });

  const pt = normPatient({ id: 'p1', first_name: 'Amit', last_name: 'Verma', date_of_birth: '1990-05-15', phone: '+919876543210' });
  assert.equal(pt.full_name, 'Amit Verma');
  const doc = normDoctor({ id: 'd1', full_name: 'Dr. Priya', department_id: 'dept1' }, [{ id: 'dept1', name: 'Cardiology' }]);
  assert.equal(doc.department_name, 'Cardiology');
  const appt = normAppointment({ id: 'a1', patient_id: 'p1', doctor_id: 'd1', scheduled_at: iso, token_number: 5 });
  assert.equal(appt.date, '2026-12-08');
  assert.equal(appt.slot, '10:30');
  assert.equal(appt.token_number, 5);

  const nestedAppt = normAppointment({
    id: 'a2',
    patient: { id: 'p2', first_name: 'Rohan' },
    doctor: { id: 'd2', full_name: 'Dr. Rajesh' },
    department: { id: 'dept2', name: 'Ortho' },
    scheduled_at: iso,
  });
  assert.equal(nestedAppt.patient_id, 'p2');
  assert.equal(nestedAppt.doctor_id, 'd2');
  assert.equal(nestedAppt.department_id, 'dept2');
});

test('getAllAppointments fetches across multiple paginated backend pages', async () => {
  const origFetch = globalThis.fetch;
  const iso = toTimestamptz('2026-12-17', '10:00');
  const requestedPages = [];

  globalThis.fetch = async (url) => {
    const parsed = new URL(String(url), 'http://localhost');
    const page = Number(parsed.searchParams.get('page') || 1);
    requestedPages.push(page);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: [
          {
            id: `appt-page-${page}`,
            patient_id: 'p1',
            doctor_id: 'd1',
            scheduled_at: iso,
            token_number: page,
          },
        ],
        pagination: { page, limit: 100, total: 2, total_pages: 2 },
      }),
    };
  };

  try {
    const all = await himsUnifiedApi.getAllAppointments();
    assert.deepEqual(requestedPages, [1, 2]);
    assert.equal(all.length, 2);
    assert.equal(all[0].id, 'appt-page-1');
    assert.equal(all[1].id, 'appt-page-2');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Unified React Router table matches all HIMS portals and billing routes without falling back to NotFound', () => {
  const routes = [
    { path: '/', id: 'front' },
    { path: '/home', id: 'front-home' },
    { path: '/staff-login', id: 'staff-login' },
    { path: '/login', id: 'login' },
    { path: '/patient/*', id: 'patient' },
    { path: '/doctor/*', id: 'doctor' },
    { path: '/receptionist/*', id: 'receptionist' },
    { path: '/admin/*', id: 'admin' },
    { path: '/pay/:id', id: 'pay' },
    { path: '/portal/pay/:id', id: 'portal-pay' },
    { path: '/bills/:id/receipt', id: 'bills-receipt' },
    { path: '/billing/bills/:id/receipt', id: 'billing-bills-receipt' },
    {
      id: 'billing-shell',
      children: [
        { path: '/billing', id: 'billing-dashboard' },
        { path: '/billing/bills', id: 'billing-bills' },
        { path: '/billing/bills/new', id: 'billing-bills-new' },
        { path: '/billing/bills/:id', id: 'billing-bills-detail' },
        { path: '/billing/*', id: 'billing-not-found' },
        { path: '/bills', id: 'bills-list' },
        { path: '/bills/new', id: 'bills-new' },
        { path: '/bills/:id', id: 'bills-detail' },
        { path: '/bills/*', id: 'bills-not-found' },
      ],
    },
    { path: '*', id: 'root-fallback' },
  ];

  const cases = [
    ['/', 'front'],
    ['/staff-login', 'staff-login'],
    ['/patient', 'patient'],
    ['/doctor', 'doctor'],
    ['/receptionist', 'receptionist'],
    ['/admin', 'admin'],
    ['/billing', 'billing-dashboard'],
    ['/billing/', 'billing-dashboard'],
    ['/billing/bills', 'billing-bills'],
    ['/billing/bills/new', 'billing-bills-new'],
    ['/billing/bills/ff000000-0000-0000-0000-000000000001', 'billing-bills-detail'],
    ['/billing/bills/ff000000-0000-0000-0000-000000000001/receipt', 'billing-bills-receipt'],
    ['/bills', 'bills-list'],
    ['/bills/new', 'bills-new'],
    ['/bills/ff000000-0000-0000-0000-000000000001', 'bills-detail'],
    ['/bills/ff000000-0000-0000-0000-000000000001/receipt', 'bills-receipt'],
    ['/pay/ff000000-0000-0000-0000-000000000001', 'pay'],
    ['/billing/unknown-subroute', 'billing-not-found'],
  ];

  for (const [pathname, expectedId] of cases) {
    const matched = matchRoutes(routes, pathname);
    assert.ok(matched && matched.length > 0, `Expected match for ${pathname}`);
    assert.equal(matched[matched.length - 1].route.id, expectedId, `Route mismatch for ${pathname}`);
  }
});

test('billing cross-module helpers validate dates, patient payloads, LIMS URLs, invoices, and unbilled charges', async () => {
  assert.equal(isValidCalendarDate('2026-02-29'), false);
  assert.equal(isValidCalendarDate('2024-02-29'), true);
  assert.equal(isNotFutureDate('2099-01-01'), false);
  assert.equal(isValidPhone('+919876543210'), true);
  assert.deepEqual(nullifyEmptyOptionalKeys({ a: '', b: 'ok' }, ['a', 'b']), { a: null, b: 'ok' });

  const origPatientPost = patientApi.post;
  const origPatientPatch = patientApi.patch;
  const origClinGet = clinicalApi.get;
  const origLimsGet = limsApi.get;
  const origPharmGet = pharmacyApi.get;
  const origFinGet = financeApi.get;

  let clinicalCalled = false;
  let patientPatchBody = null;

  patientApi.post = async (_url, body) => ({ data: { success: true, data: body } });
  patientApi.patch = async (_url, body) => {
    patientPatchBody = body;
    return { data: { success: true, data: body } };
  };
  clinicalApi.get = async () => {
    clinicalCalled = true;
    return { data: { data: [] } };
  };
  limsApi.get = async (url) => {
    if (String(url).includes('/report/download')) {
      return { data: { success: true, data: { url: 'https://signed.example/report.pdf' } } };
    }
    return { data: { data: [] } };
  };
  pharmacyApi.get = async () => ({ data: { data: [] } });
  financeApi.get = async () => ({
    data: {
      success: true,
      data: [],
      pagination: { total: 0, total_pages: 1, page: 1, limit: 100 },
    },
  });

  try {
    await assert.rejects(
      () =>
        createPatient({
          first_name: 'Amit',
          last_name: 'Verma',
          date_of_birth: '2099-01-01',
          gender: 'male',
          phone: '+919876543210',
        }),
      /date of birth/i
    );

    await updatePatient('c0000000-0000-0000-0000-000000000010', {
      phone: ' +919876543210 ',
      address: '  MG Road  ',
    });
    assert.equal(patientPatchBody.phone, '+919876543210');
    assert.equal(patientPatchBody.address, 'MG Road');

    const signedPayload = await getLabReportDownloadUrl('ee000000-0000-0000-0000-000000000001');
    assert.equal(signedPayload.url, 'https://signed.example/report.pdf');

    const billingRes = await fetchUnbilledChargesForPatient('c0000000-0000-0000-0000-000000000001', {
      role: 'billing',
    });
    assert.equal(clinicalCalled, false);
    assert.deepEqual(billingRes.warnings, []);

    financeApi.get = async () => {
      throw new Error('Finance temporarily down');
    };
    const warnRes = await fetchUnbilledChargesForPatient('c0000000-0000-0000-0000-000000000001', {
      role: 'admin',
    });
    assert.equal(clinicalCalled, true);
    assert.ok(warnRes.warnings.includes('Existing invoices'));

    assert.deepEqual(
      getInvoiceAmounts({
        total_amount: null,
        summary: { subtotal: 500, discount_amount: 50, tax_amount: 25, total: 475, amount_paid: 200, balance_due: 275 },
      }),
      { subtotal: 500, discountAmount: 50, taxAmount: 25, totalAmount: 475, paidAmount: 200, balanceDue: 275 }
    );

    const pharmacySugg = buildUnbilledChargeSuggestions({
      dispenseOrders: [
        {
          id: 'disp-1',
          items: [{ drug_id: 'dd000000-0000-0000-0000-000000000001', drug_name: 'Dolo 650', quantity: 4 }],
        },
      ],
      drugsCatalog: [{ id: 'dd000000-0000-0000-0000-000000000001', price_per_unit: 3.5 }],
    });
    assert.equal(pharmacySugg[0].unit_price, 14);

    await assert.rejects(
      () =>
        createInvoice({
          patient_id: 'c0000000-0000-0000-0000-000000000001',
          visit_date: '2026-02-30',
          line_items: [{ description: 'Consult', quantity: 1, unit_price: 500 }],
        }),
      /visit date/i
    );
    await assert.rejects(
      () =>
        createInvoice({
          patient_id: 'c0000000-0000-0000-0000-000000000001',
          visit_date: '2026-12-08',
          discount_amount: -5,
          line_items: [{ description: 'Consult', quantity: 1, unit_price: 500 }],
        }),
      /negative/i
    );
  } finally {
    patientApi.post = origPatientPost;
    patientApi.patch = origPatientPatch;
    clinicalApi.get = origClinGet;
    limsApi.get = origLimsGet;
    pharmacyApi.get = origPharmGet;
    financeApi.get = origFinGet;
  }
});
