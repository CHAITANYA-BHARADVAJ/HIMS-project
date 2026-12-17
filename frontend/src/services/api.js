// src/services/api.js - Unified HIMS Backend API Client (v1.2.2)
import { calculateAge, fromTimestamptz, generateUUID, stripEmpty } from '../types.js';
import {
  clearAuthSession,
  getAuthToken as getSessionAuthToken,
  notifyAuthError,
  shouldTriggerAuthRedirect,
} from '../utils/authSession.js';
import { API_BASE as HTTP_CLIENT_ORIGIN } from '../api/httpClient.js';

const ORIGIN = HTTP_CLIENT_ORIGIN;
const API_BASE = `${ORIGIN}/api`;

let isLiveConnected = false;
let localAuthTokenOverride = null;
let unauthorizedHandler = null;

export const getConnectionStatus = () => isLiveConnected;

export function setAuthToken(token) {
  localAuthTokenOverride = token || null;
}

export function getAuthToken() {
  return localAuthTokenOverride || getSessionAuthToken() || null;
}

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = typeof fn === 'function' ? fn : null;
}

/* =========================================================================
   Normalization Helpers
   ========================================================================= */
export const normPatient = (p) => {
  if (!p) return null;
  const id = String(p.id ?? p._id ?? p.patient_id ?? '');
  const first_name = p.first_name || p.full_name?.split(' ')[0] || '';
  const last_name = p.last_name || p.full_name?.split(' ').slice(1).join(' ') || '';
  const full_name =
    p.full_name || `${first_name} ${last_name}`.trim() || 'Patient';
  const date_of_birth = p.date_of_birth || p.dob || '';
  const age = p.age ?? calculateAge(date_of_birth) ?? '-';

  return {
    ...p,
    id,
    uhid: p.uhid || `HIMS-2026-${id.slice(0, 5).toUpperCase()}`,
    first_name,
    last_name,
    full_name,
    date_of_birth,
    age,
    gender: (p.gender || 'other').toLowerCase(),
    blood_group: p.blood_group || '',
    phone: p.phone ? String(p.phone) : '',
    email: p.email || '',
    address: p.address || '',
    emergency_contact_name: p.emergency_contact_name || '',
    emergency_contact_phone: p.emergency_contact_phone || '',
    is_active: p.is_active ?? true,
    created_at: p.created_at || new Date().toISOString(),
  };
};

export const normDoctor = (d, departments = []) => {
  if (!d) return null;
  const id = String(d.id ?? d._id ?? '');
  const department_id = String(d.department_id ?? d.department?.id ?? '');
  const deptObj = departments.find((dept) => String(dept.id) === department_id);
  const department_name =
    d.department?.name || deptObj?.name || d.specialization || 'General';

  return {
    ...d,
    id,
    user_id: String(d.user_id ?? id),
    full_name: d.full_name || d.name || 'Doctor',
    specialization: d.specialization || '',
    department_id,
    department_name,
    is_available: d.is_available ?? true,
    is_active: d.is_active ?? true,
  };
};

export const normAppointment = (a) => {
  if (!a) return null;
  const id = String(a.id ?? a._id ?? '');
  const scheduled_at =
    a.scheduled_at ||
    (a.date && a.slot ? `${a.date}T${a.slot}:00.000Z` : new Date().toISOString());
  const { date, slot } = fromTimestamptz(scheduled_at);
  const rawDoctorId = a.doctor_id ?? a.doctor?.id;
  const rawDepartmentId = a.department_id ?? a.department?.id;

  return {
    ...a,
    id,
    patient_id: String(a.patient_id ?? a.patient?.id ?? ''),
    doctor_id:
      rawDoctorId != null && rawDoctorId !== '' ? String(rawDoctorId) : null,
    department_id:
      rawDepartmentId != null && rawDepartmentId !== '' ? String(rawDepartmentId) : null,
    scheduled_at,
    date: date || a.date,
    slot: slot || a.slot,
    status: (a.status || 'scheduled').toLowerCase(),
    token_number: a.token_number != null ? Number(a.token_number) : null,
    notes: a.notes ?? '',
    created_at: a.created_at || new Date().toISOString(),
  };
};

/* =========================================================================
   HTTP Request Helper
   ========================================================================= */
async function request(path, options = {}) {
  const { portalToken, rawResponse, isRootPath, ...fetchOpts } = options;
  const url = isRootPath ? `${ORIGIN}${path}` : `${API_BASE}${path}`;

  const headers = {
    'Content-Type': 'application/json',
    ...(fetchOpts.headers || {}),
  };

  const activeToken = getAuthToken();
  if (portalToken) {
    headers['X-Portal-Token'] = portalToken;
  } else if (activeToken) {
    headers.Authorization = `Bearer ${activeToken}`;
  }

  let res;
  try {
    res = await fetch(url, { ...fetchOpts, headers });
  } catch {
    throw new Error('Unable to reach the hospital server. Please check your connection.');
  }

  if (
    shouldTriggerAuthRedirect({
      status: res.status,
      requestUrl: path,
      baseURL: isRootPath ? '' : '/api',
      headers,
    })
  ) {
    clearAuthSession();
    notifyAuthError({ status: res.status });
    if (unauthorizedHandler) unauthorizedHandler();
  }

  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      msg = err.message || err.error || msg;
      if (err.details && Array.isArray(err.details)) {
        msg = `${msg}: ` + err.details.map((d) => `${d.field} (${d.message})`).join(', ');
      }
    } catch {
      /* not json */
    }
    const error = new Error(msg);
    error.status = res.status;
    throw error;
  }

  isLiveConnected = true;
  const json = res.status === 204 ? null : await res.json();
  if (rawResponse) return json;
  return json && json.data !== undefined ? json.data : json;
}

function clampPagination(params = {}) {
  const out = { ...params };
  if (out.limit != null) {
    const n = Number(out.limit);
    out.limit = String(Math.min(Math.max(1, Number.isNaN(n) ? 20 : n), 100));
  }
  if (out.page != null) {
    const p = Number(out.page);
    out.page = String(Math.max(1, Number.isNaN(p) ? 1 : p));
  }
  return out;
}

/* =========================================================================
   Unified HIMS API (v1.2.2)
   ========================================================================= */
export const api = {
  /* ---------- Health ---------- */
  checkHealth: async () => {
    return await request('/health', { isRootPath: true, rawResponse: true });
  },

  /* ---------- Auth (/api/auth) ---------- */
  loginStaff: async ({ identifier, password }) => {
    return await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: identifier.trim(), password }),
    });
  },

  loginPatient: async ({ identifier, verification }) => {
    return await request('/auth/patient-login', {
      method: 'POST',
      body: JSON.stringify({
        identifier: identifier.trim(),
        verification: verification.trim(),
      }),
    });
  },

  getMe: async () => {
    return await request('/auth/me');
  },

  /* ---------- Admin Staff Directory (/api/admin/staff) ---------- */
  getStaff: async (params = {}) => {
    const qs = new URLSearchParams(stripEmpty(params)).toString();
    return await request(qs ? `/admin/staff?${qs}` : '/admin/staff');
  },

  createStaff: async (payload) => {
    const body = {
      username: payload.username.trim(),
      email: payload.email?.trim() || '',
      full_name: payload.full_name.trim(),
      role: payload.role,
      password: payload.password,
      doctor_id: payload.doctor_id || '',
      department_id: payload.department_id || '',
      is_active: payload.is_active ?? true,
    };
    return await request('/admin/staff', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  updateStaff: async (id, patch) => {
    const cleaned = stripEmpty(patch);
    if (Object.keys(cleaned).length === 0) return null;
    return await request(`/admin/staff/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(cleaned),
    });
  },

  deleteStaff: async (id) => {
    return await request(`/admin/staff/${id}`, { method: 'DELETE' });
  },

  /* ---------- Departments ---------- */
  getDepartments: async () => {
    const data = await request('/opd/departments');
    return (data || []).map((d) => ({ ...d, id: String(d.id) }));
  },

  createDepartment: async ({ name, code, is_active = true }) => {
    const payload = stripEmpty({
      name: name.trim(),
      code: code.trim().toUpperCase(),
      is_active,
    });
    const created = await request('/opd/departments', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return { ...created, id: String(created.id) };
  },

  /* ---------- Doctors ---------- */
  getDoctors: async (params = {}) => {
    const qs = new URLSearchParams(stripEmpty(params)).toString();
    const path = qs ? `/opd/doctors?${qs}` : '/opd/doctors';
    const [doctorsData, departmentsData] = await Promise.all([
      request(path),
      api.getDepartments(),
    ]);
    return (doctorsData || []).map((d) => normDoctor(d, departmentsData));
  },

  createDoctor: async ({ user_id, full_name, specialization, department_id, is_available = true }) => {
    const payload = stripEmpty({
      user_id: user_id || generateUUID(),
      full_name: full_name.trim(),
      specialization: specialization?.trim(),
      department_id: String(department_id),
      is_available,
    });
    const created = await request('/opd/doctors', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return normDoctor(created);
  },

  updateDoctor: async (id, patch) => {
    const cleaned = stripEmpty(patch);
    if (Object.keys(cleaned).length === 0) return null;
    const updated = await request(`/opd/doctors/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(cleaned),
    });
    return normDoctor(updated);
  },

  deleteDoctor: async (id) => {
    return await request(`/opd/doctors/${id}`, { method: 'DELETE' });
  },

  /* ---------- Patients ---------- */
  getPatients: async (searchQuery = '', limit = 50) => {
    const params = clampPagination({ limit, page: 1 });
    if (searchQuery) params.search = searchQuery;
    const qs = new URLSearchParams(params).toString();
    const data = await request(`/patients?${qs}`);
    return (data || []).map(normPatient);
  },

  getPatientById: async (id) => {
    const data = await request(`/patients/${id}`);
    return normPatient(data);
  },

  getPatientByUhid: async (uhid) => {
    const data = await request(`/patients/uhid/${encodeURIComponent(uhid.trim())}`);
    return normPatient(data);
  },

  createPatient: async (payload) => {
    const apiBody = stripEmpty({
      first_name: payload.first_name.trim(),
      last_name: payload.last_name.trim(),
      date_of_birth: payload.date_of_birth,
      gender: payload.gender || 'other',
      blood_group: payload.blood_group || undefined,
      phone: payload.phone.trim(),
      email: payload.email?.trim() || undefined,
      address: payload.address?.trim() || undefined,
      emergency_contact_name: payload.emergency_contact_name?.trim() || undefined,
      emergency_contact_phone: payload.emergency_contact_phone?.trim() || undefined,
    });

    try {
      const created = await request('/patients', {
        method: 'POST',
        body: JSON.stringify(apiBody),
      });
      return normPatient(created);
    } catch (err) {
      if (err.status === 409) {
        throw new Error(
          err.message ||
            'A patient with the same name, date of birth, and phone number is already registered.'
        );
      }
      throw err;
    }
  },

  updatePatient: async (id, patch) => {
    const cleaned = stripEmpty(patch);
    if (Object.keys(cleaned).length === 0) return null;
    const updated = await request(`/patients/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(cleaned),
    });
    return normPatient(updated);
  },

  /* ---------- OPD Appointments & Queue ---------- */
  getAppointments: async (params = {}) => {
    const cleanParams = clampPagination(stripEmpty({ limit: 50, page: 1, ...params }));
    const qs = new URLSearchParams(cleanParams).toString();
    const path = qs ? `/opd/appointments?${qs}` : '/opd/appointments';
    const data = await request(path);
    return (data || []).map(normAppointment);
  },

  getAllAppointments: async (params = {}, maxPages = 10) => {
    const baseParams = stripEmpty({ limit: 100, ...params });
    const firstQs = new URLSearchParams(clampPagination({ ...baseParams, page: 1 })).toString();
    const firstJson = await request(`/opd/appointments?${firstQs}`, { rawResponse: true });
    const firstRows = Array.isArray(firstJson?.data)
      ? firstJson.data
      : Array.isArray(firstJson)
      ? firstJson
      : [];
    const totalPages = Math.min(Number(firstJson?.pagination?.total_pages || 1), maxPages);

    if (totalPages <= 1) {
      return firstRows.map(normAppointment);
    }

    const restResponses = await Promise.all(
      Array.from({ length: totalPages - 1 }, (_, i) => {
        const qs = new URLSearchParams(clampPagination({ ...baseParams, page: i + 2 })).toString();
        return request(`/opd/appointments?${qs}`, { rawResponse: true });
      })
    );

    const allRows = [...firstRows];
    for (const res of restResponses) {
      if (Array.isArray(res?.data)) {
        allRows.push(...res.data);
      }
    }
    return allRows.map(normAppointment);
  },

  createAppointment: async (payload) => {
    let department_id = payload.department_id;
    if (!department_id || department_id === 'undefined') {
      const doctors = await api.getDoctors();
      const doc = doctors.find((d) => String(d.id) === String(payload.doctor_id));
      department_id = doc?.department_id;
      if (!department_id) {
        const departments = await api.getDepartments();
        department_id = departments[0]?.id;
      }
    }

    const appointmentData = stripEmpty({
      patient_id: String(payload.patient_id),
      department_id: String(department_id),
      doctor_id: payload.doctor_id ? String(payload.doctor_id) : undefined,
      scheduled_at: payload.scheduled_at,
      status: payload.status || 'scheduled',
      notes: payload.notes?.trim() || undefined,
    });

    const created = await request('/opd/appointments', {
      method: 'POST',
      body: JSON.stringify(appointmentData),
    });
    return normAppointment(created);
  },

  updateAppointmentStatus: async (id, status) => {
    const updated = await request(`/opd/appointments/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    return normAppointment(updated);
  },

  cancelAppointment: async (id) => {
    return api.updateAppointmentStatus(id, 'cancelled');
  },

  // v1.2.2 Atomic Reschedule: PATCH /api/opd/appointments/:id
  rescheduleAppointment: async (oldAppointment, newScheduledAt, newDoctorId = null) => {
    const patch = stripEmpty({
      scheduled_at: newScheduledAt,
      doctor_id: newDoctorId !== undefined ? newDoctorId : oldAppointment.doctor_id,
    });
    const updated = await request(`/opd/appointments/${oldAppointment.id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    return normAppointment(updated);
  },

  /* ---------- Clinical / EMR ---------- */
  getConsultations: async (params = {}) => {
    try {
      const qs = new URLSearchParams(
        clampPagination(stripEmpty({ limit: 50, page: 1, ...params }))
      ).toString();
      const data = await request(qs ? `/clinical?${qs}` : '/clinical');
      return data || [];
    } catch (err) {
      console.warn('GET /clinical failed:', err.message);
      return [];
    }
  },

  getConsultationByAppointment: async (appointmentId) => {
    try {
      return await request(`/clinical/appointment/${appointmentId}`);
    } catch (err) {
      if (err.status === 404) return null;
      throw err;
    }
  },

  createConsultation: async (payload) => {
    const body = stripEmpty(payload);
    return await request('/clinical', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  updateConsultation: async (id, payload) => {
    const body = stripEmpty(payload);
    if (Object.keys(body).length === 0) return null;
    return await request(`/clinical/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },

  addPrescriptions: async (consultationId, items) => {
    return await request(`/clinical/${consultationId}/prescriptions`, {
      method: 'POST',
      body: JSON.stringify({ items: items.map(stripEmpty) }),
    });
  },

  addReferral: async (consultationId, payload) => {
    return await request(`/clinical/${consultationId}/referrals`, {
      method: 'POST',
      body: JSON.stringify(stripEmpty(payload)),
    });
  },

  /* ---------- LIMS / Laboratory ---------- */
  getLabTests: async () => {
    try {
      const data = await request('/lims/tests');
      return data || [];
    } catch {
      return [];
    }
  },

  getLabOrders: async (params = {}) => {
    try {
      const qs = new URLSearchParams(
        clampPagination(stripEmpty({ limit: 50, page: 1, ...params }))
      ).toString();
      const data = await request(qs ? `/lims/orders?${qs}` : '/lims/orders');
      return data || [];
    } catch {
      return [];
    }
  },

  createLabOrder: async (payload) => {
    const body = stripEmpty(payload);
    return await request('/lims/orders', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  updateLabOrderStatus: async (id, status) => {
    return await request(`/lims/orders/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },

  getLabReportDownloadUrl: async (orderId) => {
    return await request(`/lims/orders/${orderId}/report/download`);
  },

  /* ---------- Pharmacy Inventory (/api/pharmacy) ---------- */
  getDrugs: async (params = {}) => {
    try {
      const qs = new URLSearchParams(stripEmpty(params)).toString();
      const data = await request(qs ? `/pharmacy/drugs?${qs}` : '/pharmacy/drugs');
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  },

  /* ---------- Finance, Portal Token & Razorpay ---------- */
  getGatewayStatus: async () => {
    const json = await request('/finance/gateway/status', { rawResponse: true });
    return json?.gateway || null;
  },

  getFinanceStats: async () => {
    return await request('/finance/stats');
  },

  getInvoices: async (params = {}) => {
    try {
      const qs = new URLSearchParams(
        clampPagination(stripEmpty({ limit: 50, page: 1, ...params }))
      ).toString();
      const data = await request(qs ? `/finance?${qs}` : '/finance');
      return data || [];
    } catch {
      return [];
    }
  },

  getInvoiceById: async (id, portalToken = null) => {
    return await request(`/finance/${id}`, { portalToken });
  },

  getPatientBillingSummary: async (patientId) => {
    try {
      return await request(`/finance/summary/patient/${patientId}`);
    } catch {
      return null;
    }
  },

  recordPayment: async (invoiceId, payload, portalToken = null) => {
    return await request(`/finance/${invoiceId}/payments`, {
      method: 'POST',
      body: JSON.stringify(stripEmpty(payload)),
      portalToken,
    });
  },

  createRazorpayOrder: async (invoiceId, amount, portalToken = null) => {
    const json = await request(`/finance/${invoiceId}/razorpay/order`, {
      method: 'POST',
      body: JSON.stringify({ amount: Number(amount) }),
      portalToken,
      rawResponse: true,
    });
    return json?.order || null;
  },

  verifyRazorpayPayment: async (invoiceId, payload, portalToken = null) => {
    return await request(`/finance/${invoiceId}/razorpay/verify`, {
      method: 'POST',
      body: JSON.stringify(stripEmpty(payload)),
      portalToken,
      rawResponse: true,
    });
  },
};
