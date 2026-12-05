import { supabase } from '../../config/supabase';
import { assertValidUuid, httpError, requireSingle } from '../../utils/helpers';
import {
  CreateLabTestInput,
  CreateLabOrderInput,
  UpdateLabOrderStatusInput,
  UpdateLabItemResultInput,
  AttachReportInput,
  UploadReportInput,
} from './lims.schema';

const LAB_ORDER_SELECT =
  '*, patient:patients(id, uhid, first_name, last_name, phone), doctor:doctors!lab_orders_ordered_by_fkey(id, full_name), items:lab_order_items(*)';

// --- CATALOG ---
export const listLabTests = async () => {
  const { data, error } = await supabase
    .from('lab_tests_catalog')
    .select('*')
    .eq('is_active', true)
    .order('category', { ascending: true });
  if (error) throw error;
  return data;
};

export const createLabTest = async (input: CreateLabTestInput) => {
  const { data, error } = await supabase
    .from('lab_tests_catalog')
    .insert(input)
    .select()
    .single();
  if (error) throw error;
  return data;
};

// --- ORDERS ---
export const createLabOrder = async (input: CreateLabOrderInput) => {
  const { items, ...orderData } = input;

  // Hydrate missing test names from catalog and validate test IDs exist
  const testIds = Array.from(new Set(items.map((it) => it.test_id)));
  const { data: catalogRows, error: catalogError } = await supabase
    .from('lab_tests_catalog')
    .select('id, test_name, default_unit, reference_range')
    .in('id', testIds);

  if (catalogError) throw catalogError;
  const catalogById = new Map((catalogRows || []).map((row) => [row.id, row]));

  for (const tid of testIds) {
    if (!catalogById.has(tid)) {
      throw httpError(400, `Lab test ${tid} not found in catalog`);
    }
  }

  const { data: order, error: orderError } = await supabase
    .from('lab_orders')
    .insert(orderData)
    .select()
    .single();

  if (orderError) throw orderError;

  // Insert items (with catalog fallback for test_name, unit, and reference range)
  const orderItems = items.map((it) => {
    const cat = catalogById.get(it.test_id)!;
    return {
      lab_order_id: order.id,
      test_id: it.test_id,
      test_name: it.test_name?.trim() || cat.test_name,
      result_unit: cat.default_unit || null,
      reference_range: cat.reference_range || null,
    };
  });

  const { error: itemsError } = await supabase
    .from('lab_order_items')
    .insert(orderItems);

  if (itemsError) {
    await supabase.from('lab_orders').delete().eq('id', order.id);
    throw itemsError;
  }

  return getLabOrderById(order.id);
};

export const listLabOrders = async (params: {
  patient_id?: string;
  status?: string;
  priority?: string;
  page?: number;
  limit?: number;
}) => {
  const page = Math.max(1, params.page || 1);
  const limit = Math.min(100, Math.max(1, params.limit || 20));
  const offset = (page - 1) * limit;

  let query = supabase
    .from('lab_orders')
    .select(
      '*, patient:patients(id, uhid, first_name, last_name), doctor:doctors!lab_orders_ordered_by_fkey(id, full_name), items:lab_order_items(*)',
      { count: 'exact' }
    )
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (params.patient_id) {
    assertValidUuid(params.patient_id, 'patient ID');
    query = query.eq('patient_id', params.patient_id);
  }
  if (params.status) query = query.eq('status', params.status);
  if (params.priority) query = query.eq('priority', params.priority);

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

export const getLabOrderById = async (id: string) => {
  assertValidUuid(id, 'lab order ID');
  const { data, error } = await supabase
    .from('lab_orders')
    .select(LAB_ORDER_SELECT)
    .eq('id', id)
    .single();

  return requireSingle(data, error, 'Lab order not found');
};

export const updateLabOrderStatus = async (id: string, input: UpdateLabOrderStatusInput) => {
  assertValidUuid(id, 'lab order ID');
  const { data, error } = await supabase
    .from('lab_orders')
    .update({ status: input.status })
    .eq('id', id)
    .select()
    .single();

  return requireSingle(data, error, 'Lab order not found');
};

export const updateLabItemResult = async (itemId: string, input: UpdateLabItemResultInput) => {
  assertValidUuid(itemId, 'lab order item ID');
  const { data, error } = await supabase
    .from('lab_order_items')
    .update({
      ...input,
      resulted_at: new Date().toISOString(),
    })
    .eq('id', itemId)
    .select()
    .single();

  return requireSingle(data, error, 'Lab order item not found');
};

// Report storage (replaces S3 presigned URL pattern)
export const attachReport = async (orderId: string, input: AttachReportInput) => {
  assertValidUuid(orderId, 'lab order ID');
  const { data, error } = await supabase
    .from('lab_orders')
    .update({
      report_path: input.report_path,
      report_file_name: input.report_file_name,
      report_uploaded_by: input.report_uploaded_by,
      report_uploaded_at: new Date().toISOString(),
      status: 'delivered',
    })
    .eq('id', orderId)
    .select()
    .single();

  return requireSingle(data, error, 'Lab order not found');
};

/**
 * Uploads a base64-encoded lab report PDF to Supabase Storage via service_role and attaches it.
 */
export const uploadReport = async (orderId: string, input: UploadReportInput) => {
  await getLabOrderById(orderId);

  const rawBase64 = input.file_base64.includes(',')
    ? input.file_base64.split(',').pop() || ''
    : input.file_base64;
  const buffer = Buffer.from(rawBase64, 'base64');

  if (buffer.length === 0) {
    throw httpError(400, 'Uploaded report file is empty');
  }
  if (buffer.length > 10 * 1024 * 1024) {
    throw httpError(400, 'Uploaded report exceeds 10 MB limit');
  }

  const now = new Date();
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const safeName = input.file_name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const objectPath = `${year}/${month}/${orderId}/${Date.now()}_${safeName}`;

  let { error: uploadError } = await supabase.storage
    .from('lab-reports')
    .upload(objectPath, buffer, {
      contentType: input.content_type || 'application/pdf',
      upsert: true,
    });

  // Auto-provision private bucket if missing in existing Supabase project
  if (uploadError && /bucket.*not.*found/i.test(uploadError.message)) {
    await supabase.storage.createBucket('lab-reports', { public: false });
    const retry = await supabase.storage.from('lab-reports').upload(objectPath, buffer, {
      contentType: input.content_type || 'application/pdf',
      upsert: true,
    });
    uploadError = retry.error;
  }

  if (uploadError) {
    throw httpError(400, `Storage upload failed: ${uploadError.message}`);
  }

  return attachReport(orderId, {
    report_path: objectPath,
    report_file_name: input.file_name,
    report_uploaded_by: input.report_uploaded_by,
  });
};

export const getReportDownloadUrl = async (orderId: string) => {
  const order = await getLabOrderById(orderId);
  if (!order.report_path) {
    throw httpError(404, 'No report attached to this order');
  }

  // Generates 5-minute signed URL from Supabase Storage (just like S3 getSignedUrlPromise)
  const { data, error } = await supabase.storage
    .from('lab-reports')
    .createSignedUrl(order.report_path, 300);

  if (error) throw error;
  return { signedUrl: data.signedUrl, fileName: order.report_file_name };
};
