import { supabase } from '../../config/supabase';
import { assertValidUuid, requireSingle, sanitizePostgrestSearch } from '../../utils/helpers';
import { CreatePatientInput, UpdatePatientInput } from './patient.schema';

export const createPatient = async (data: CreatePatientInput) => {
  const { data: patient, error } = await supabase
    .from('patients')
    .insert(data)
    .select()
    .single();

  if (error) throw error;
  return patient;
};

export const listPatients = async (params: {
  search?: string;
  page: number;
  limit: number;
}) => {
  const { search, page, limit } = params;
  const offset = (page - 1) * limit;

  let query = supabase
    .from('patients')
    .select('*', { count: 'exact' })
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (search) {
    const cleaned = sanitizePostgrestSearch(search);
    if (cleaned) {
      const tokens = cleaned.split(/\s+/).slice(0, 4);
      for (const token of tokens) {
        query = query.or(
          `first_name.ilike.%${token}%,last_name.ilike.%${token}%,phone.ilike.%${token}%,uhid.ilike.%${token}%`
        );
      }
    }
  }

  const { data: patients, error, count } = await query;

  if (error) throw error;

  return {
    patients,
    pagination: {
      page,
      limit,
      total: count ?? 0,
      total_pages: Math.ceil((count ?? 0) / limit),
    },
  };
};

export const getPatientById = async (id: string) => {
  assertValidUuid(id, 'patient ID');
  const { data: patient, error } = await supabase
    .from('patients')
    .select('*')
    .eq('id', id)
    .single();

  return requireSingle(patient, error, 'Patient not found');
};

export const getPatientByUhid = async (uhid: string) => {
  const { data: patient, error } = await supabase
    .from('patients')
    .select('*')
    .eq('uhid', uhid.trim().toUpperCase())
    .single();

  return requireSingle(patient, error, 'Patient not found');
};

export const updatePatient = async (id: string, data: UpdatePatientInput) => {
  assertValidUuid(id, 'patient ID');
  const { data: patient, error } = await supabase
    .from('patients')
    .update(data)
    .eq('id', id)
    .select()
    .single();

  return requireSingle(patient, error, 'Patient not found');
};

export const softDeletePatient = async (id: string) => {
  assertValidUuid(id, 'patient ID');
  const { data: patient, error } = await supabase
    .from('patients')
    .update({ is_active: false })
    .eq('id', id)
    .select()
    .single();

  return requireSingle(patient, error, 'Patient not found');
};
