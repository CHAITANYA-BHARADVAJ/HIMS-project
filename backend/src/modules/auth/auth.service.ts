import { supabase } from '../../config/supabase';
import { httpError } from '../../utils/helpers';
import { AuthTokenPayload, signAuthToken, StaffRole } from '../../utils/jwt';
import { verifyPassword } from '../../utils/password';
import { PatientLoginInput, StaffLoginInput } from './auth.schema';

function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

function phoneMatches(registered: string, candidate: string): boolean {
  const reg = digitsOnly(registered);
  const cand = digitsOnly(candidate);
  if (cand.length < 10 || reg.length < 10) return false;
  return reg === cand || reg.endsWith(cand) || cand.endsWith(reg);
}

export const loginStaff = async (input: StaffLoginInput) => {
  const raw = input.identifier.trim();

  // Look up by username first (case-insensitive via uppercase normalized), then exact email
  let staffRow: any = null;

  const { data: byUsername, error: userErr } = await supabase
    .from('staff_users')
    .select('*, doctor:doctors(id, full_name, specialization, department_id, is_active), department:departments(id, name, code)')
    .ilike('username', raw)
    .maybeSingle();

  if (userErr) throw userErr;
  staffRow = byUsername;

  if (!staffRow) {
    const { data: byEmail, error: emailErr } = await supabase
      .from('staff_users')
      .select('*, doctor:doctors(id, full_name, specialization, department_id, is_active), department:departments(id, name, code)')
      .ilike('email', raw.toLowerCase())
      .maybeSingle();

    if (emailErr) throw emailErr;
    staffRow = byEmail;
  }

  if (!staffRow || !verifyPassword(input.password, staffRow.password_hash)) {
    throw httpError(401, 'Invalid staff username/email or password');
  }

  if (!staffRow.is_active) {
    throw httpError(403, 'Staff account is deactivated. Contact Hospital Admin.');
  }

  if (staffRow.role === 'doctor' && staffRow.doctor && staffRow.doctor.is_active === false) {
    throw httpError(403, 'Linked physician profile is inactive. Contact Hospital Admin.');
  }

  await supabase
    .from('staff_users')
    .update({ last_login_at: new Date().toISOString() })
    .eq('id', staffRow.id);

  const token = signAuthToken({
    sub: staffRow.id,
    role: staffRow.role as StaffRole,
    username: staffRow.username,
    full_name: staffRow.full_name,
    doctor_id: staffRow.doctor_id ?? null,
    department_id: staffRow.department_id ?? staffRow.doctor?.department_id ?? null,
  });

  return {
    token,
    user: {
      id: staffRow.id,
      username: staffRow.username,
      email: staffRow.email,
      full_name: staffRow.full_name,
      role: staffRow.role as StaffRole,
      doctor_id: staffRow.doctor_id ?? null,
      department_id: staffRow.department_id ?? staffRow.doctor?.department_id ?? null,
      doctor: staffRow.doctor ?? null,
      department: staffRow.department ?? null,
    },
  };
};

export const loginPatient = async (input: PatientLoginInput) => {
  const idRaw = input.identifier.trim();
  const verRaw = input.verification.trim();

  let patient: any = null;

  if (/^HIMS-/i.test(idRaw)) {
    const { data, error } = await supabase
      .from('patients')
      .select('*')
      .eq('uhid', idRaw.toUpperCase())
      .maybeSingle();
    if (error) throw error;
    patient = data;
  } else {
    // Match exact phone or normalized trailing 10 digits
    const digits = digitsOnly(idRaw);
    const { data, error } = await supabase
      .from('patients')
      .select('*')
      .or(digits.length >= 10 ? `phone.eq.${idRaw},phone.ilike.%${digits.slice(-10)}` : `uhid.eq.${idRaw.toUpperCase()}`)
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    patient = data;
  }

  if (!patient) {
    throw httpError(401, 'Invalid UHID/phone or verification details');
  }

  if (!patient.is_active) {
    throw httpError(403, 'Patient profile is inactive. Please contact Reception.');
  }

  const dobMatched = patient.date_of_birth === verRaw;
  const phoneMatched = phoneMatches(patient.phone || '', verRaw);

  if (!dobMatched && !phoneMatched) {
    throw httpError(401, 'Invalid UHID/phone or verification details');
  }

  const fullName = `${patient.first_name} ${patient.last_name}`.trim();
  const token = signAuthToken({
    sub: patient.id,
    role: 'patient',
    full_name: fullName,
    patient_id: patient.id,
    uhid: patient.uhid,
  });

  return {
    token,
    user: {
      id: patient.id,
      role: 'patient' as const,
      full_name: fullName,
      patient_id: patient.id,
      uhid: patient.uhid,
      phone: patient.phone,
    },
  };
};

export const getCurrentUser = async (claims: AuthTokenPayload) => {
  if (claims.role === 'patient') {
    const { data, error } = await supabase
      .from('patients')
      .select('id, uhid, first_name, last_name, phone, email, date_of_birth, gender, blood_group, is_active')
      .eq('id', claims.patient_id || claims.sub)
      .single();

    if (error || !data || !data.is_active) {
      throw httpError(401, 'Patient session no longer active');
    }

    return {
      id: data.id,
      role: 'patient' as const,
      full_name: `${data.first_name} ${data.last_name}`.trim(),
      patient_id: data.id,
      uhid: data.uhid,
      phone: data.phone,
    };
  }

  const { data, error } = await supabase
    .from('staff_users')
    .select('id, username, email, full_name, role, doctor_id, department_id, is_active, doctor:doctors(id, full_name, specialization, department_id), department:departments(id, name, code)')
    .eq('id', claims.sub)
    .single();

  if (error || !data || !data.is_active) {
    throw httpError(401, 'Staff session no longer active');
  }

  return data;
};
