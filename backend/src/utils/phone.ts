import { supabase } from '../config/supabase';

/**
 * Strip all non-digit characters from a phone number string.
 */
export function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

/**
 * Normalize a person's name component for duplicate-identity comparisons.
 */
export function normalizeNamePart(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Compare two phone numbers by exact digit match or national trailing-digits suffix.
 */
export function phoneMatches(registered: string, candidate: string): boolean {
  const reg = digitsOnly(registered);
  const cand = digitsOnly(candidate);
  if (cand.length < 10 || reg.length < 10) return false;
  return reg === cand || reg.endsWith(cand) || cand.endsWith(reg);
}

/**
 * Find patient rows matching a phone number (exact or trailing 10-digit suffix).
 * Uses only numeric digits in the PostgREST filter to prevent filter-syntax injection.
 */
export async function findPatientsByPhone<T = any>(
  rawPhone: string,
  options?: { activeOnly?: boolean; columns?: string }
): Promise<T[]> {
  const digits = digitsOnly(rawPhone);
  if (digits.length < 10) return [];

  const tail10 = digits.slice(-10);
  let query = supabase
    .from('patients')
    .select(options?.columns || '*')
    .ilike('phone', `%${tail10}`);

  if (options?.activeOnly) {
    query = query.eq('is_active', true);
  }

  const { data, error } = await query;
  if (error) throw error;

  return ((data as any[]) || []).filter((row) =>
    phoneMatches(row.phone || '', rawPhone)
  ) as T[];
}
