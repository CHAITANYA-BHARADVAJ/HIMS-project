import { supabase } from '../../config/supabase';
import { assertValidUuid, requireSingle, sanitizePostgrestSearch } from '../../utils/helpers';
import {
  CreateDrugInput,
  UpdateDrugInput,
  AddStockInput,
  DispenseDrugsInput,
} from './pharmacy.schema';

function withStockMetrics<T extends { stock?: Array<{ quantity?: number; expiry_date: string }>; reorder_level: number }>(
  drug: T
) {
  const today = new Date().toISOString().split('T')[0];
  const totalStock = (drug.stock || [])
    .filter((s) => s.expiry_date > today)
    .reduce((sum, s) => sum + (s.quantity || 0), 0);
  return {
    ...drug,
    current_stock: totalStock,
    is_low_stock: totalStock <= drug.reorder_level,
  };
}

// --- DRUGS ---
export const listDrugs = async (params?: { search?: string; category?: string }) => {
  let query = supabase
    .from('drugs')
    .select('*, stock:drug_stock(quantity, expiry_date)')
    .eq('is_active', true)
    .order('name');

  if (params?.search) {
    const cleaned = sanitizePostgrestSearch(params.search);
    if (cleaned) {
      query = query.or(`name.ilike.%${cleaned}%,generic_name.ilike.%${cleaned}%`);
    }
  }
  if (params?.category) {
    query = query.eq('category', params.category);
  }

  const { data, error } = await query;
  if (error) throw error;

  return (data || []).map(withStockMetrics);
};

export const getDrugById = async (id: string) => {
  assertValidUuid(id, 'drug ID');
  const { data, error } = await supabase
    .from('drugs')
    .select('*, stock:drug_stock(*)')
    .eq('id', id)
    .single();

  const drug = requireSingle(data, error, 'Drug not found');
  return withStockMetrics(drug);
};

export const createDrug = async (input: CreateDrugInput) => {
  const { data, error } = await supabase
    .from('drugs')
    .insert(input)
    .select()
    .single();
  if (error) throw error;
  return data;
};

export const updateDrug = async (id: string, input: UpdateDrugInput) => {
  assertValidUuid(id, 'drug ID');
  const { data, error } = await supabase
    .from('drugs')
    .update(input)
    .eq('id', id)
    .select()
    .single();
  return requireSingle(data, error, 'Drug not found');
};

// --- STOCK ---
export const addStock = async (input: AddStockInput) => {
  const { data, error } = await supabase
    .from('drug_stock')
    .insert(input)
    .select('*, drug:drugs(id, name, unit)')
    .single();
  if (error) throw error;
  return data;
};

export const getLowStockAlerts = async () => {
  const drugs = await listDrugs();
  return drugs.filter((d: any) => d.is_low_stock);
};

// --- ATOMIC DISPENSE VIA DATABASE FUNCTION ---
export const dispenseDrugs = async (input: DispenseDrugsInput) => {
  // Calls the PostgreSQL PL/pgSQL function dispense_drugs()
  // Handles row locks, FIFO deduction by earliest expiry, and creates dispense order + items atomically!
  const { data: orderId, error } = await supabase.rpc('dispense_drugs', {
    p_patient_id: input.patient_id,
    p_prescription_id: input.prescription_id || null,
    p_dispensed_by: input.dispensed_by,
    p_items: input.items,
  });

  if (error) throw error;

  // Ensure linked prescription_item is marked dispensed even before SQL patch is applied
  if (input.prescription_id) {
    await supabase
      .from('prescription_items')
      .update({ dispensed: true })
      .eq('id', input.prescription_id);
  }

  // Fetch the full created order
  return getDispenseOrderById(orderId);
};

export const getDispenseOrderById = async (id: string) => {
  assertValidUuid(id, 'dispense order ID');
  const { data, error } = await supabase
    .from('dispense_orders')
    .select('*, patient:patients(id, uhid, first_name, last_name), items:dispense_order_items(*)')
    .eq('id', id)
    .single();

  return requireSingle(data, error, 'Dispense order not found');
};

export const listDispenseOrders = async (params: { patient_id?: string; page?: number; limit?: number }) => {
  const page = Math.max(1, params.page || 1);
  const limit = Math.min(100, Math.max(1, params.limit || 20));
  const offset = (page - 1) * limit;

  let query = supabase
    .from('dispense_orders')
    .select('*, patient:patients(id, uhid, first_name, last_name), items:dispense_order_items(*)', { count: 'exact' })
    .order('dispensed_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (params.patient_id) {
    assertValidUuid(params.patient_id, 'patient ID');
    query = query.eq('patient_id', params.patient_id);
  }

  const { data, error, count } = await query;
  if (error) throw error;

  return {
    orders: data,
    pagination: {
      page,
      limit,
      total: count ?? 0,
      total_pages: Math.ceil((count ?? 0) / limit),
    },
  };
};
