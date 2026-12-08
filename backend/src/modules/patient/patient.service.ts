import { supabase } from '../../config/supabase';
import {
  assertValidUuid,
  httpError,
  requireSingle,
  sanitizePostgrestSearch,
} from '../../utils/helpers';
import { findPatientsByPhone, normalizeNamePart } from '../../utils/phone';
import { CreatePatientInput, UpdatePatientInput } from './patient.schema';

const DUPLICATE_IDENTITY_MSG =
  'An active patient with this exact name, date of birth, and phone number is already registered.';

async function assertNoDuplicateActivePatient(
  identity: {
    phone: string;
    first_name: string;
    last_name: string;
    date_of_birth: string;
  },
  excludePatientId?: string
): Promise<void> {
  const matches = await findPatientsByPhone(identity.phone, {
    activeOnly: true,
    columns: 'id, first_name, last_name, date_of_birth, phone',
  });

  const targetFirst = normalizeNamePart(identity.first_name);
  const targetLast = normalizeNamePart(identity.last_name);

  const duplicate = matches.find(
    (p) =>
      p.id !== excludePatientId &&
      p.date_of_birth === identity.date_of_birth &&
      normalizeNamePart(p.first_name || '') === targetFirst &&
      normalizeNamePart(p.last_name || '') === targetLast
  );

  if (duplicate) {
    throw httpError(409, DUPLICATE_IDENTITY_MSG);
  }
}

export const createPatient = async (data: CreatePatientInput) => {
  await assertNoDuplicateActivePatient({
    phone: data.phone,
    first_name: data.first_name,
    last_name: data.last_name,
    date_of_birth: data.date_of_birth,
  });

  const { data: patient, error } = await supabase
    .from('patients')
    .insert(data)
    .select()
    .single();

  if (error) {
    if (error.code === '23505' && error.message?.includes('idx_patients_active_identity')) {
      throw httpError(409, DUPLICATE_IDENTITY_MSG);
    }
    throw error;
  }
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

  const touchesIdentity =
    data.phone !== undefined ||
    data.first_name !== undefined ||
    data.last_name !== undefined ||
    data.date_of_birth !== undefined ||
    data.is_active === true;

  if (touchesIdentity) {
    const existing = await getPatientById(id);
    const nextActive = data.is_active ?? existing.is_active;
    if (nextActive) {
      await assertNoDuplicateActivePatient(
        {
          phone: data.phone ?? existing.phone,
          first_name: data.first_name ?? existing.first_name,
          last_name: data.last_name ?? existing.last_name,
          date_of_birth: data.date_of_birth ?? existing.date_of_birth,
        },
        id
      );
    }
  }

  const { data: patient, error } = await supabase
    .from('patients')
    .update(data)
    .eq('id', id)
    .select()
    .single();

  if (error?.code === '23505' && error.message?.includes('idx_patients_active_identity')) {
    throw httpError(409, DUPLICATE_IDENTITY_MSG);
  }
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
