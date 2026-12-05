import { supabase } from '../../config/supabase';
import { assertValidUuid, httpError, requireSingle } from '../../utils/helpers';
import { hashPassword } from '../../utils/password';
import { CreateStaffInput, UpdateStaffInput } from './admin.schema';

const SAFE_STAFF_SELECT =
  'id, username, email, full_name, role, doctor_id, department_id, is_active, last_login_at, created_at, updated_at, doctor:doctors(id, full_name, specialization), department:departments(id, name, code)';

export const listStaff = async (params?: { role?: string; includeInactive?: boolean }) => {
  let query = supabase
    .from('staff_users')
    .select(SAFE_STAFF_SELECT)
    .order('created_at', { ascending: false });

  if (!params?.includeInactive) {
    query = query.eq('is_active', true);
  }
  if (params?.role) {
    query = query.eq('role', params.role);
  }

  const { data, error } = await query;
  if (error) throw error;
  return data;
};

export const createStaff = async (input: CreateStaffInput) => {
  if (input.role === 'doctor' && input.doctor_id) {
    const { data: doc, error: docErr } = await supabase
      .from('doctors')
      .select('id, is_active')
      .eq('id', input.doctor_id)
      .maybeSingle();
    if (docErr) throw docErr;
    if (!doc) throw httpError(400, 'Linked doctor profile not found');
  }

  const { password, ...rest } = input;
  const passwordHash = hashPassword(password);

  const { data, error } = await supabase
    .from('staff_users')
    .insert({
      ...rest,
      email: rest.email ? rest.email.toLowerCase() : null,
      password_hash: passwordHash,
    })
    .select(SAFE_STAFF_SELECT)
    .single();

  if (error) throw error;
  return data;
};

export const updateStaff = async (id: string, input: UpdateStaffInput) => {
  assertValidUuid(id, 'staff ID');
  const { password, ...rest } = input;

  const updatePayload: Record<string, unknown> = { ...rest };
  if (typeof rest.email === 'string') {
    updatePayload.email = rest.email.toLowerCase();
  }
  if (password) {
    updatePayload.password_hash = hashPassword(password);
  }

  const { data, error } = await supabase
    .from('staff_users')
    .update(updatePayload)
    .eq('id', id)
    .select(SAFE_STAFF_SELECT)
    .single();

  return requireSingle(data, error, 'Staff user not found');
};

export const softDeleteStaff = async (id: string, actorUserId: string) => {
  assertValidUuid(id, 'staff ID');
  if (id === actorUserId) {
    throw httpError(400, 'You cannot deactivate your own active administrator session');
  }

  const { data, error } = await supabase
    .from('staff_users')
    .update({ is_active: false })
    .eq('id', id)
    .select(SAFE_STAFF_SELECT)
    .single();

  return requireSingle(data, error, 'Staff user not found');
};
