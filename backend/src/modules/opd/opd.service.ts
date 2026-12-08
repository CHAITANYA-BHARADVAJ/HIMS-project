import { supabase } from '../../config/supabase';
import { assertValidUuid, httpError, isValidCalendarDate, requireSingle } from '../../utils/helpers';
import { AuthTokenPayload } from '../../utils/jwt';
import {
  CreateDepartmentInput,
  CreateDoctorInput,
  UpdateDoctorInput,
  CreateAppointmentInput,
  RescheduleAppointmentInput,
  UpdateAppointmentStatusInput,
} from './opd.schema';

// --- DEPARTMENTS ---
export const listDepartments = async () => {
  const { data, error } = await supabase
    .from('departments')
    .select('*')
    .eq('is_active', true)
    .order('name');
  if (error) throw error;
  return data;
};

export const createDepartment = async (input: CreateDepartmentInput) => {
  const { data, error } = await supabase
    .from('departments')
    .insert(input)
    .select()
    .single();
  if (error) throw error;
  return data;
};

// --- DOCTORS ---
export const listDoctors = async (filter?: {
  department_id?: string;
  is_available?: boolean;
  includeInactive?: boolean;
}) => {
  let query = supabase
    .from('doctors')
    .select('*, department:departments(id, name, code)')
    .order('full_name');

  if (!filter?.includeInactive) {
    query = query.eq('is_active', true);
  }
  if (filter?.department_id) {
    assertValidUuid(filter.department_id, 'department ID');
    query = query.eq('department_id', filter.department_id);
  }
  if (filter?.is_available !== undefined) {
    query = query.eq('is_available', filter.is_available);
  }

  const { data, error } = await query;
  if (error) throw error;
  return data;
};

export const getDoctorById = async (id: string) => {
  assertValidUuid(id, 'doctor ID');
  const { data, error } = await supabase
    .from('doctors')
    .select('*, department:departments(id, name, code)')
    .eq('id', id)
    .single();

  return requireSingle(data, error, 'Doctor not found');
};

export const createDoctor = async (input: CreateDoctorInput) => {
  const { data, error } = await supabase
    .from('doctors')
    .insert(input)
    .select()
    .single();
  if (error) throw error;
  return data;
};

async function countDoctorReferences(
  table: string,
  column: string,
  doctorId: string
): Promise<number> {
  const { count, error } = await supabase
    .from(table)
    .select('id', { count: 'exact', head: true })
    .eq(column, doctorId);

  if (error) throw error;
  return count ?? 0;
}

async function getDoctorReferenceTotal(doctorId: string): Promise<number> {
  const counts = await Promise.all([
    countDoctorReferences('appointments', 'doctor_id', doctorId),
    countDoctorReferences('consultations', 'doctor_id', doctorId),
    countDoctorReferences('referrals', 'referred_to_doctor', doctorId),
    countDoctorReferences('lab_orders', 'ordered_by', doctorId),
  ]);
  return counts.reduce((sum, n) => sum + n, 0);
}

async function deactivateDoctorSideEffects(doctorId: string): Promise<{
  unassignedAppointments: number;
  deactivatedStaffCount: number;
}> {
  const { data: unassignedRows, error: unassignErr } = await supabase
    .from('appointments')
    .update({ doctor_id: null })
    .eq('doctor_id', doctorId)
    .in('status', ['scheduled', 'checked_in'])
    .select('id');
  if (unassignErr) throw unassignErr;

  const { data: staffRows, error: staffErr } = await supabase
    .from('staff_users')
    .update({ is_active: false })
    .eq('doctor_id', doctorId)
    .eq('is_active', true)
    .select('id');
  if (staffErr) throw staffErr;

  return {
    unassignedAppointments: unassignedRows?.length ?? 0,
    deactivatedStaffCount: staffRows?.length ?? 0,
  };
}

async function archiveDoctor(id: string) {
  const sideEffects = await deactivateDoctorSideEffects(id);
  const { data, error } = await supabase
    .from('doctors')
    .update({ is_active: false, is_available: false })
    .eq('id', id)
    .select('*, department:departments(id, name, code)')
    .single();

  return {
    doctor: requireSingle(data, error, 'Doctor not found'),
    ...sideEffects,
  };
}

export const updateDoctor = async (id: string, input: UpdateDoctorInput) => {
  assertValidUuid(id, 'doctor ID');
  const payload: UpdateDoctorInput =
    input.is_active === false ? { ...input, is_available: false } : input;

  if (payload.is_active === false) {
    await deactivateDoctorSideEffects(id);
  }

  const { data, error } = await supabase
    .from('doctors')
    .update(payload)
    .eq('id', id)
    .select('*, department:departments(id, name, code)')
    .single();
  return requireSingle(data, error, 'Doctor not found');
};

export const deleteDoctor = async (id: string) => {
  const existing = await getDoctorById(id);
  const totalRefs = await getDoctorReferenceTotal(id);

  if (totalRefs === 0) {
    const { data: unlinkedStaff, error: staffErr } = await supabase
      .from('staff_users')
      .update({ doctor_id: null, is_active: false })
      .eq('doctor_id', id)
      .select('id');
    if (staffErr) throw staffErr;

    const { error: delErr } = await supabase.from('doctors').delete().eq('id', id);
    if (!delErr) {
      return {
        doctor: existing,
        deletionMode: 'hard' as const,
        unassignedAppointments: 0,
        deactivatedStaffCount: unlinkedStaff?.length ?? 0,
      };
    }

    // Concurrent reference added right before DELETE: gracefully preserve records via soft archive
    if (delErr.code !== '23503') {
      throw delErr;
    }
  }

  const archived = await archiveDoctor(id);
  return {
    ...archived,
    deletionMode: 'soft' as const,
  };
};

// --- APPOINTMENTS ---
export const createAppointment = async (input: CreateAppointmentInput, requester?: AuthTokenPayload) => {
  const effectivePatientId =
    requester?.role === 'patient' ? requester.patient_id || requester.sub : input.patient_id;

  // Ensure patient exists and is active
  const { data: patient, error: patientError } = await supabase
    .from('patients')
    .select('id, is_active')
    .eq('id', effectivePatientId)
    .single();

  const checkedPatient = requireSingle(patient, patientError, 'Patient not found');
  if (!checkedPatient.is_active) {
    throw httpError(400, 'Cannot book appointment for an inactive patient');
  }

  if (input.doctor_id) {
    const { data: doc, error: docErr } = await supabase
      .from('doctors')
      .select('id, is_active')
      .eq('id', input.doctor_id)
      .single();
    const checkedDoc = requireSingle(doc, docErr, 'Selected doctor not found');
    if (checkedDoc.is_active === false) {
      throw httpError(400, 'Selected doctor is no longer active');
    }
  }

  // DB trigger auto-assigns token_number
  const { data, error } = await supabase
    .from('appointments')
    .insert({ ...input, patient_id: effectivePatientId })
    .select('*, patient:patients(id, uhid, first_name, last_name, phone), doctor:doctors(id, full_name), department:departments(id, name, code)')
    .single();
  if (error) throw error;
  return data;
};

export const listAppointments = async (params: {
  patient_id?: string;
  doctor_id?: string;
  department_id?: string;
  date?: string;
  status?: string;
  page?: number;
  limit?: number;
}) => {
  const page = Math.max(1, params.page || 1);
  const limit = Math.min(100, Math.max(1, params.limit || 20));
  const offset = (page - 1) * limit;

  let query = supabase
    .from('appointments')
    .select(
      '*, patient:patients(id, uhid, first_name, last_name, phone), doctor:doctors(id, full_name), department:departments(id, name, code)',
      { count: 'exact' }
    )
    .order('scheduled_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (params.patient_id) {
    assertValidUuid(params.patient_id, 'patient ID');
    query = query.eq('patient_id', params.patient_id);
  }
  if (params.doctor_id) {
    assertValidUuid(params.doctor_id, 'doctor ID');
    query = query.eq('doctor_id', params.doctor_id);
  }
  if (params.department_id) {
    assertValidUuid(params.department_id, 'department ID');
    query = query.eq('department_id', params.department_id);
  }
  if (params.status) query = query.eq('status', params.status);
  if (params.date) {
    if (!isValidCalendarDate(params.date)) {
      throw httpError(400, 'Invalid date filter (expected YYYY-MM-DD)');
    }
    const startOfDay = `${params.date}T00:00:00.000Z`;
    const endOfDay = `${params.date}T23:59:59.999Z`;
    query = query.gte('scheduled_at', startOfDay).lte('scheduled_at', endOfDay);
  }

  const { data, error, count } = await query;
  if (error) throw error;

  return {
    appointments: data,
    pagination: {
      page,
      limit,
      total: count ?? 0,
      total_pages: Math.ceil((count ?? 0) / limit),
    },
  };
};

export const getAppointmentById = async (id: string, requester?: AuthTokenPayload) => {
  assertValidUuid(id, 'appointment ID');
  const { data, error } = await supabase
    .from('appointments')
    .select('*, patient:patients(id, uhid, first_name, last_name, phone), doctor:doctors(id, full_name), department:departments(id, name, code)')
    .eq('id', id)
    .single();

  const apt = requireSingle(data, error, 'Appointment not found');
  if (requester?.role === 'patient' && apt.patient_id !== (requester.patient_id || requester.sub)) {
    throw httpError(403, 'Forbidden: cannot inspect another patient appointment');
  }
  return apt;
};

export const rescheduleAppointment = async (
  id: string,
  input: RescheduleAppointmentInput,
  requester?: AuthTokenPayload
) => {
  assertValidUuid(id, 'appointment ID');
  const { data: existingRow, error: fetchErr } = await supabase
    .from('appointments')
    .select('id, patient_id, doctor_id, department_id, scheduled_at, status, token_number')
    .eq('id', id)
    .single();

  const existing = requireSingle(existingRow, fetchErr, 'Appointment not found');

  if (requester?.role === 'patient' && existing.patient_id !== (requester.patient_id || requester.sub)) {
    throw httpError(403, 'Forbidden: cannot reschedule another patient appointment');
  }

  if (['completed', 'cancelled', 'no_show'].includes(existing.status)) {
    throw httpError(400, `Cannot reschedule an appointment with status: ${existing.status}`);
  }

  if (input.doctor_id) {
    const { data: doc, error: docErr } = await supabase
      .from('doctors')
      .select('id, is_active')
      .eq('id', input.doctor_id)
      .single();
    const checkedDoc = requireSingle(doc, docErr, 'Selected doctor not found');
    if (checkedDoc.is_active === false) {
      throw httpError(400, 'Selected doctor is no longer active');
    }
  }

  const nextScheduledIso = input.scheduled_at
    ? new Date(input.scheduled_at).toISOString()
    : new Date(existing.scheduled_at).toISOString();
  const prevUtcDate = new Date(existing.scheduled_at).toISOString().slice(0, 10);
  const nextUtcDate = nextScheduledIso.slice(0, 10);
  const nextDeptId = input.department_id || existing.department_id;

  const needsNewToken = prevUtcDate !== nextUtcDate || nextDeptId !== existing.department_id;

  const updatePayload: Record<string, unknown> = {
    ...input,
    ...(needsNewToken ? { token_number: null } : {}),
  };

  const { data, error } = await supabase
    .from('appointments')
    .update(updatePayload)
    .eq('id', id)
    .select('*, patient:patients(id, uhid, first_name, last_name, phone), doctor:doctors(id, full_name), department:departments(id, name, code)')
    .single();

  return requireSingle(data, error, 'Appointment not found');
};

export const updateAppointmentStatus = async (
  id: string,
  input: UpdateAppointmentStatusInput,
  requester?: AuthTokenPayload
) => {
  assertValidUuid(id, 'appointment ID');

  if (requester?.role === 'patient') {
    const { data: existingRow, error: fetchErr } = await supabase
      .from('appointments')
      .select('id, patient_id, status')
      .eq('id', id)
      .single();
    const existing = requireSingle(existingRow, fetchErr, 'Appointment not found');

    if (existing.patient_id !== (requester.patient_id || requester.sub)) {
      throw httpError(403, 'Forbidden: cannot modify another patient appointment');
    }
    if (input.status !== 'cancelled') {
      throw httpError(403, 'Patients can only cancel their own appointments');
    }
    if (existing.status !== 'scheduled') {
      throw httpError(400, 'Only scheduled appointments can be cancelled from the patient portal');
    }
  }

  const { data, error } = await supabase
    .from('appointments')
    .update({ status: input.status })
    .eq('id', id)
    .select()
    .single();
  return requireSingle(data, error, 'Appointment not found');
};

export const getDepartmentQueue = async (departmentId: string, dateStr: string) => {
  assertValidUuid(departmentId, 'department ID');
  if (!isValidCalendarDate(dateStr)) {
    throw httpError(400, 'Invalid queue date (expected YYYY-MM-DD)');
  }
  const startOfDay = `${dateStr}T00:00:00.000Z`;
  const endOfDay = `${dateStr}T23:59:59.999Z`;

  const { data, error } = await supabase
    .from('appointments')
    .select('id, token_number, status, scheduled_at, patient:patients(id, uhid, first_name, last_name), doctor:doctors(id, full_name)')
    .eq('department_id', departmentId)
    .gte('scheduled_at', startOfDay)
    .lte('scheduled_at', endOfDay)
    .order('token_number', { ascending: true });

  if (error) throw error;
  return data;
};
