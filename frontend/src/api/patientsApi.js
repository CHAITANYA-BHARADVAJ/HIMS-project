import { patientApi } from './httpClient.js';
import { clampPagination, isValidUuid, stripEmptyOptionalFields } from '../utils/invoiceHelpers.js';
import {
  isNotFutureDate,
  isValidCalendarDate,
  isValidPhone,
  nullifyEmptyOptionalKeys,
} from '../utils/himsHelpers.js';

const OPTIONAL_PATIENT_KEYS = [
  'gender',
  'blood_group',
  'email',
  'address',
  'emergency_contact_name',
  'emergency_contact_phone',
];

export async function createPatient(input) {
  const firstName = String(input?.first_name || '').trim();
  const lastName = String(input?.last_name || '').trim();
  const dob = String(input?.date_of_birth || '').trim();
  const phone = String(input?.phone || '').trim();

  if (!firstName || !lastName) {
    throw new Error('Patient first name and last name are required.');
  }
  if (!isValidCalendarDate(dob)) {
    throw new Error('Date of birth must be a valid YYYY-MM-DD date.');
  }
  if (!isNotFutureDate(dob)) {
    throw new Error('Date of birth cannot be in the future.');
  }
  if (!isValidPhone(phone)) {
    throw new Error('Phone number must be 10-15 digits (optional leading +).');
  }

  const payload = stripEmptyOptionalFields({
    first_name: firstName,
    last_name: lastName,
    date_of_birth: dob,
    gender: input.gender,
    blood_group: input.blood_group,
    phone,
    email: input.email,
    address: input.address,
    emergency_contact_name: input.emergency_contact_name,
    emergency_contact_phone: input.emergency_contact_phone,
  });

  if (payload.emergency_contact_phone && !isValidPhone(payload.emergency_contact_phone)) {
    throw new Error('Emergency contact phone must be 10-15 digits (optional leading +).');
  }

  const res = await patientApi.post('/', payload);
  return res.data?.data || res.data;
}

export async function searchPatients(query = '', page = 1, limit = 20) {
  const safePaging = clampPagination({ page, limit, maxLimit: 100 });
  const params = stripEmptyOptionalFields({
    search: typeof query === 'string' ? query.trim() : '',
    page: safePaging.page,
    limit: safePaging.limit,
  });
  const res = await patientApi.get('/', { params });
  const patients = res.data?.data || res.data?.patients || (Array.isArray(res.data) ? res.data : []);
  return {
    patients,
    pagination: res.data?.pagination || {
      total: patients.length,
      total_pages: 1,
      page: safePaging.page,
      limit: safePaging.limit,
    },
  };
}

export async function getPatientById(patientId) {
  if (!isValidUuid(patientId)) {
    throw new Error('Invalid patient UUID format.');
  }
  const res = await patientApi.get(`/${patientId.trim()}`);
  return res.data?.data || res.data;
}

export async function getPatientByUhid(uhid) {
  const clean = String(uhid || '').trim();
  if (!clean) {
    throw new Error('Patient UHID is required.');
  }
  const res = await patientApi.get(`/uhid/${encodeURIComponent(clean)}`);
  return res.data?.data || res.data;
}

export async function updatePatient(patientId, patch = {}) {
  if (!isValidUuid(patientId)) {
    throw new Error('Invalid patient UUID format.');
  }

  const trimmedPatch = {};
  for (const [key, val] of Object.entries(patch)) {
    if (val === undefined) continue;
    trimmedPatch[key] = typeof val === 'string' ? val.trim() : val;
  }

  if (trimmedPatch.first_name !== undefined && !trimmedPatch.first_name) {
    throw new Error('Patient first name cannot be empty.');
  }
  if (trimmedPatch.last_name !== undefined && !trimmedPatch.last_name) {
    throw new Error('Patient last name cannot be empty.');
  }
  if (trimmedPatch.date_of_birth !== undefined) {
    if (!isValidCalendarDate(trimmedPatch.date_of_birth) || !isNotFutureDate(trimmedPatch.date_of_birth)) {
      throw new Error('Date of birth must be a valid non-future YYYY-MM-DD date.');
    }
  }
  if (trimmedPatch.phone !== undefined && !isValidPhone(String(trimmedPatch.phone || ''))) {
    throw new Error('Phone number must be 10-15 digits (optional leading +).');
  }

  const payload = nullifyEmptyOptionalKeys(trimmedPatch, OPTIONAL_PATIENT_KEYS);
  if (payload.emergency_contact_phone && !isValidPhone(payload.emergency_contact_phone)) {
    throw new Error('Emergency contact phone must be 10-15 digits (optional leading +).');
  }
  if (Object.keys(payload).length === 0) {
    throw new Error('At least one patient field must be provided.');
  }

  const res = await patientApi.patch(`/${patientId.trim()}`, payload);
  return res.data?.data || res.data;
}

export async function deletePatient(patientId) {
  if (!isValidUuid(patientId)) {
    throw new Error('Invalid patient UUID format.');
  }
  const res = await patientApi.delete(`/${patientId.trim()}`);
  return res.data?.data || res.data;
}
