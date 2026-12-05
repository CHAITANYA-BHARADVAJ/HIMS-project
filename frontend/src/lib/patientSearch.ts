import { isPhoneLikeQuery, isUhidQuery } from '@/lib/format';
import { patientService } from '@/services/hims';
import { PaginationMeta, Patient } from '@/types/hims';

/**
 * Searches active patients by name, UHID, or phone using backend search,
 * with a fallback for older backends that lack phone search indexing.
 */
export async function searchPatients(params: {
  query?: string;
  page?: number;
  limit?: number;
}): Promise<{
  patients: Patient[];
  pagination?: PaginationMeta;
  mode: 'uhid' | 'phone' | 'search';
}> {
  const q = (params.query || '').trim();
  const page = params.page || 1;
  const limit = params.limit || 20;

  if (q && isUhidQuery(q)) {
    try {
      const res = await patientService.getByUhid(q.toUpperCase());
      return {
        patients: res.data ? [res.data] : [],
        pagination: { page: 1, limit, total: res.data ? 1 : 0, total_pages: res.data ? 1 : 0 },
        mode: 'uhid',
      };
    } catch {
      return {
        patients: [],
        pagination: { page: 1, limit, total: 0, total_pages: 0 },
        mode: 'uhid',
      };
    }
  }

  const res = await patientService.list({
    search: q || undefined,
    page,
    limit,
  });

  const rows = res.data || [];
  if (q && isPhoneLikeQuery(q) && rows.length === 0 && page === 1) {
    const fallbackRes = await patientService.list({ limit: 100, page: 1 });
    const matched = (fallbackRes.data || []).filter((p) => p.phone.includes(q));
    return {
      patients: matched.slice(0, limit),
      pagination: { page: 1, limit: 100, total: matched.length, total_pages: 1 },
      mode: 'phone',
    };
  }

  return {
    patients: rows,
    pagination: res.pagination,
    mode: q && isPhoneLikeQuery(q) ? 'phone' : 'search',
  };
}
