// Schema Enums & Helpers matching the HIMS PostgreSQL / Supabase Backend

export const ROLES = {
  PATIENT: 'patient',
  DOCTOR: 'doctor',
  RECEPTIONIST: 'receptionist',
  ADMIN: 'admin',
  NURSE: 'nurse',
  LAB_TECH: 'lab_tech',
  PHARMACIST: 'pharmacist',
  BILLING: 'billing',
};

export const STAFF_ROLES = [
  'admin',
  'doctor',
  'receptionist',
  'nurse',
  'lab_tech',
  'pharmacist',
  'billing',
];

export const PAYMENT_METHOD_ENUM = ['cash', 'card', 'upi', 'insurance', 'waiver'];

export const GENDER_ENUM = ['male', 'female', 'other'];

export const BLOOD_GROUP_ENUM = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export const APPOINTMENT_STATUS_ENUM = [
  'scheduled',
  'checked_in',
  'in_progress',
  'completed',
  'cancelled',
  'no_show',
];

export const CONSULTATION_STATUS_ENUM = ['open', 'completed', 'referred'];

export const LAB_PRIORITY_ENUM = ['routine', 'urgent', 'stat'];

export const LAB_STATUS_ENUM = [
  'pending',
  'sample_collected',
  'processing',
  'resulted',
  'delivered',
];

export const STATUS_META = {
  scheduled: { label: 'Scheduled', color: 'blue', desc: 'Booked, awaiting patient arrival' },
  checked_in: { label: 'Checked In', color: 'emerald', desc: 'Patient has arrived at reception' },
  in_progress: { label: 'In Progress', color: 'amber', desc: 'Currently in consultation with doctor' },
  completed: { label: 'Completed', color: 'purple', desc: 'Consultation finished' },
  cancelled: { label: 'Cancelled', color: 'rose', desc: 'Cancelled by patient or clinic' },
  no_show: { label: 'No Show', color: 'slate', desc: 'Patient missed appointment' },
};

/**
 * Matches backend 8-4-4-4-12 hex UUID validation (not strict RFC v4 bits,
 * so seeded IDs like a0000000-0000-0000-0000-000000000001 pass).
 */
export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUUID(val) {
  return typeof val === 'string' && UUID_REGEX.test(val.trim());
}

/**
 * Strips empty strings ("") from optional fields before POST/PATCH
 * as required by backend Zod/Postgres validation.
 */
export function stripEmpty(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) {
    if (v === '' || v === undefined) continue;
    out[k] = v;
  }
  return out;
}

/**
 * Calculates age in full years from a date of birth string (YYYY-MM-DD).
 */
export function calculateAge(dobString) {
  if (!dobString) return null;
  const dob = new Date(dobString);
  if (Number.isNaN(dob.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
    age--;
  }
  return age >= 0 ? age : null;
}

/**
 * Generates a clean random UUID v4 string.
 */
export function generateUUID() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Formats date to YYYY-MM-DD.
 */
export function toDateString(d) {
  const date = d instanceof Date ? d : new Date(d);
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Combines date string (YYYY-MM-DD) and slot (HH:mm) into an ISO timestamptz string (UTC Z).
 */
export function toTimestamptz(dateStr, slotStr) {
  const [year, month, day] = dateStr.split('-').map(Number);
  const [hour, min] = slotStr.split(':').map(Number);
  const date = new Date(year, month - 1, day, hour, min, 0);
  return date.toISOString();
}

/**
 * Parses timestamptz ISO string to { date: "YYYY-MM-DD", slot: "HH:mm" }.
 */
export function fromTimestamptz(isoString) {
  if (!isoString) return { date: '', slot: '' };
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return { date: '', slot: '' };
  const pad = (n) => String(n).padStart(2, '0');
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    slot: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}
