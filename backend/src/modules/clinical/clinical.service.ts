import { supabase } from '../../config/supabase';
import { assertValidUuid, requireSingle } from '../../utils/helpers';
import {
  CreateConsultationInput,
  UpdateConsultationInput,
  PrescriptionItemInput,
  ReferralInput,
} from './clinical.schema';

export const createConsultation = async (input: CreateConsultationInput) => {
  const { prescriptions, referrals, ...consultationData } = input;

  // Insert consultation
  const { data: consultation, error } = await supabase
    .from('consultations')
    .insert(consultationData)
    .select()
    .single();

  if (error) throw error;

  try {
    // Insert embedded prescription items if provided
    let insertedPrescriptions: any[] = [];
    if (prescriptions && prescriptions.length > 0) {
      const items = prescriptions.map((p) => ({
        ...p,
        consultation_id: consultation.id,
      }));
      const { data, error: presError } = await supabase
        .from('prescription_items')
        .insert(items)
        .select();
      if (presError) throw presError;
      insertedPrescriptions = data || [];
    }

    // Insert embedded referrals if provided
    let insertedReferrals: any[] = [];
    if (referrals && referrals.length > 0) {
      const items = referrals.map((r) => ({
        ...r,
        consultation_id: consultation.id,
      }));
      const { data, error: refError } = await supabase
        .from('referrals')
        .insert(items)
        .select();
      if (refError) throw refError;
      insertedReferrals = data || [];
    }

    return {
      ...consultation,
      prescriptions: insertedPrescriptions,
      referrals: insertedReferrals,
    };
  } catch (err) {
    // Clean up parent row so unique appointment_id constraint isn't left orphaned
    await supabase.from('consultations').delete().eq('id', consultation.id);
    throw err;
  }
};

export const listConsultations = async (params: {
  patient_id?: string;
  doctor_id?: string;
  status?: string;
  page?: number;
  limit?: number;
}) => {
  const page = Math.max(1, params.page || 1);
  const limit = Math.min(100, Math.max(1, params.limit || 20));
  const offset = (page - 1) * limit;

  let query = supabase
    .from('consultations')
    .select(
      '*, patient:patients(id, uhid, first_name, last_name), doctor:doctors(id, full_name), prescriptions:prescription_items(*), referrals:referrals(*)',
      { count: 'exact' }
    )
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (params.patient_id) {
    assertValidUuid(params.patient_id, 'patient ID');
    query = query.eq('patient_id', params.patient_id);
  }
  if (params.doctor_id) {
    assertValidUuid(params.doctor_id, 'doctor ID');
    query = query.eq('doctor_id', params.doctor_id);
  }
  if (params.status) query = query.eq('status', params.status);

  const { data, error, count } = await query;
  if (error) throw error;

  return {
    consultations: data,
    pagination: {
      page,
      limit,
      total: count ?? 0,
      total_pages: Math.ceil((count ?? 0) / limit),
    },
  };
};

export const getConsultationById = async (id: string) => {
  assertValidUuid(id, 'consultation ID');
  const { data, error } = await supabase
    .from('consultations')
    .select(
      '*, patient:patients(*), doctor:doctors(id, full_name, specialization), appointment:appointments(*), prescriptions:prescription_items(*), referrals:referrals(*)'
    )
    .eq('id', id)
    .single();

  return requireSingle(data, error, 'Consultation not found');
};

export const getConsultationByAppointment = async (appointmentId: string) => {
  assertValidUuid(appointmentId, 'appointment ID');
  const { data, error } = await supabase
    .from('consultations')
    .select(
      '*, patient:patients(*), doctor:doctors(id, full_name, specialization), appointment:appointments(*), prescriptions:prescription_items(*), referrals:referrals(*)'
    )
    .eq('appointment_id', appointmentId)
    .single();

  return requireSingle(data, error, 'Consultation not found for this appointment');
};

export const updateConsultation = async (id: string, input: UpdateConsultationInput) => {
  assertValidUuid(id, 'consultation ID');
  const { data, error } = await supabase
    .from('consultations')
    .update(input)
    .eq('id', id)
    .select()
    .single();

  requireSingle(data, error, 'Consultation not found');
  return getConsultationById(id);
};

export const addPrescriptions = async (consultationId: string, items: PrescriptionItemInput[]) => {
  await getConsultationById(consultationId);
  const rows = items.map((i) => ({ ...i, consultation_id: consultationId }));
  const { data, error } = await supabase
    .from('prescription_items')
    .insert(rows)
    .select();

  if (error) throw error;
  return data;
};

export const updatePrescriptionDispensed = async (itemId: string, dispensed: boolean) => {
  assertValidUuid(itemId, 'prescription item ID');
  const { data, error } = await supabase
    .from('prescription_items')
    .update({ dispensed })
    .eq('id', itemId)
    .select()
    .single();

  return requireSingle(data, error, 'Prescription item not found');
};

export const addReferral = async (consultationId: string, item: ReferralInput) => {
  await getConsultationById(consultationId);
  const { data, error } = await supabase
    .from('referrals')
    .insert({ ...item, consultation_id: consultationId })
    .select()
    .single();

  if (error) throw error;
  return data;
};
