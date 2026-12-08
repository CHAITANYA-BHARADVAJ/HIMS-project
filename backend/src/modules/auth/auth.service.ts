import { supabase } from '../../config/supabase';
import { httpError, isValidCalendarDate } from '../../utils/helpers';
import { AuthTokenPayload, signAuthToken, StaffRole } from '../../utils/jwt';
import { verifyPassword } from '../../utils/password';
import { digitsOnly, findPatientsByPhone, phoneMatches } from '../../utils/phone';
import { PatientLoginInput, StaffLoginInput } from './auth.schema';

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

    if (!data) {
      throw httpError(401, 'Invalid UHID/phone or verification details');
    }
    if (!data.is_active) {
      throw httpError(403, 'Patient profile is inactive. Please contact Reception.');
    }

    const dobMatched = data.date_of_birth === verRaw;
    if (!dobMatched) {
      const phoneMatched = phoneMatches(data.phone || '', verRaw);
      if (!phoneMatched) {
        throw httpError(401, 'Invalid UHID/phone or verification details');
      }

      const activePhoneOwners = await findPatientsByPhone(data.phone || '', {
        activeOnly: true,
        columns: 'id, phone',
      });
      if (activePhoneOwners.length > 1) {
        throw httpError(
          401,
          'This phone number is shared by multiple family members. Please verify using your Date of Birth (YYYY-MM-DD).'
        );
      }
    }

    patient = data;
  } else {
    const digits = digitsOnly(idRaw);
    if (digits.length < 10) {
      throw httpError(401, 'Invalid UHID/phone or verification details');
    }

    const matches = await findPatientsByPhone(idRaw);
    if (matches.length === 0) {
      throw httpError(401, 'Invalid UHID/phone or verification details');
    }

    const activeMatches = matches.filter((p) => p.is_active);
    if (!isValidCalendarDate(verRaw)) {
      if (activeMatches.length > 1) {
        throw httpError(
          401,
          'Multiple family members share this phone number. Please enter your Date of Birth (YYYY-MM-DD) or sign in with your UHID.'
        );
      }
      throw httpError(
        401,
        'Please enter your Date of Birth (YYYY-MM-DD) to verify a phone login, or sign in with your UHID.'
      );
    }

    const activeDobMatches = activeMatches.filter((p) => p.date_of_birth === verRaw);
    if (activeDobMatches.length === 0) {
      const inactiveDobMatch = matches.some((p) => !p.is_active && p.date_of_birth === verRaw);
      if (inactiveDobMatch) {
        throw httpError(403, 'Patient profile is inactive. Please contact Reception.');
      }
      throw httpError(401, 'Invalid UHID/phone or verification details');
    }

    if (activeDobMatches.length > 1) {
      throw httpError(
        409,
        'Multiple family members match this phone number and date of birth. Please sign in using your unique UHID.'
      );
    }

    patient = activeDobMatches[0];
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
    .select('id, username, email, full_name, role, doctor_id, department_id, is_active, doctor:doctors(id, full_name, specialization, department_id, is_active), department:departments(id, name, code)')
    .eq('id', claims.sub)
    .single();

  if (error || !data || !data.is_active) {
    throw httpError(401, 'Staff session no longer active');
  }

  const linkedDoctor = Array.isArray(data.doctor) ? data.doctor[0] : data.doctor;
  if (data.role === 'doctor' && linkedDoctor && linkedDoctor.is_active === false) {
    throw httpError(401, 'Linked physician profile is inactive');
  }

  return data;
};
