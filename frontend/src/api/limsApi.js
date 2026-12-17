import { limsApi } from './httpClient.js';
import {
  clampPagination,
  isValidUuid,
  roundRupees,
  stripEmptyOptionalFields,
} from '../utils/invoiceHelpers.js';

export async function getLabTests() {
  const res = await limsApi.get('/tests');
  return res.data?.data || [];
}

export async function createLabTest(input) {
  const testName = String(input?.test_name || '').trim();
  const testCode = String(input?.test_code || '').trim().toUpperCase();
  if (!testName) throw new Error('Lab test name is required.');
  if (!testCode) throw new Error('Lab test code is required.');

  const price = roundRupees(input?.price ?? 0);
  if (!Number.isFinite(price) || price < 0) {
    throw new Error('Test price must be zero or greater.');
  }

  const payload = stripEmptyOptionalFields({
    test_name: testName,
    test_code: testCode,
    category: input.category,
    default_unit: input.default_unit,
    reference_range: input.reference_range,
    price,
  });

  const res = await limsApi.post('/tests', payload);
  return res.data?.data || res.data;
}

export async function createLabOrder(input) {
  if (!isValidUuid(input?.patient_id)) throw new Error('Valid patient UUID is required.');
  if (!isValidUuid(input?.ordered_by)) throw new Error('Ordering doctor UUID is required.');
  if (input?.consultation_id && !isValidUuid(input.consultation_id)) {
    throw new Error('Consultation ID must be a valid UUID.');
  }
  const items = Array.isArray(input?.items) ? input.items : [];
  if (items.length === 0) {
    throw new Error('Select at least one lab test to place an order.');
  }
  const cleanItems = items.map((it) => {
    if (!isValidUuid(it?.test_id)) {
      throw new Error('Each lab order item requires a valid test_id UUID.');
    }
    return {
      test_id: it.test_id.trim(),
      ...(it.test_name ? { test_name: String(it.test_name).trim() } : {}),
    };
  });

  const payload = stripEmptyOptionalFields({
    patient_id: input.patient_id.trim(),
    consultation_id: input.consultation_id || undefined,
    ordered_by: input.ordered_by.trim(),
    priority: input.priority || 'routine',
    items: cleanItems,
  });

  const res = await limsApi.post('/orders', payload);
  return res.data?.data || res.data;
}

export async function getLabOrders({
  patientId = '',
  status = '',
  priority = '',
  page = 1,
  limit = 20,
} = {}) {
  const safePaging = clampPagination({ page, limit, maxLimit: 100 });
  const params = stripEmptyOptionalFields({
    patientId: patientId || undefined,
    status: status || undefined,
    priority: priority || undefined,
    page: safePaging.page,
    limit: safePaging.limit,
  });
  const res = await limsApi.get('/orders', { params });
  const orders = res.data?.data || [];
  return {
    orders,
    pagination: res.data?.pagination || {
      total: orders.length,
      total_pages: 1,
      page: safePaging.page,
      limit: safePaging.limit,
    },
  };
}

export async function getLabOrderById(orderId) {
  if (!isValidUuid(orderId)) throw new Error('Invalid lab order UUID.');
  const res = await limsApi.get(`/orders/${orderId.trim()}`);
  return res.data?.data || res.data;
}

export async function updateLabOrderStatus(orderId, status) {
  if (!isValidUuid(orderId)) throw new Error('Invalid lab order UUID.');
  const valid = ['pending', 'sample_collected', 'processing', 'resulted', 'delivered'];
  if (!valid.includes(status)) {
    throw new Error(`Invalid lab order status: ${status}`);
  }
  const res = await limsApi.patch(`/orders/${orderId.trim()}/status`, { status });
  return res.data?.data || res.data;
}

export async function updateLabOrderItemResult(itemId, input) {
  if (!isValidUuid(itemId)) throw new Error('Invalid lab order item UUID.');
  const resultValue = String(input?.result_value || '').trim();
  if (!resultValue) throw new Error('Result value is required.');

  const payload = stripEmptyOptionalFields({
    result_value: resultValue,
    result_unit: input.result_unit,
    reference_range: input.reference_range,
    is_abnormal: Boolean(input.is_abnormal),
  });

  const res = await limsApi.patch(`/orders/items/${itemId.trim()}/result`, payload);
  return res.data?.data || res.data;
}

export async function attachLabOrderReport(orderId, input) {
  if (!isValidUuid(orderId)) throw new Error('Invalid lab order UUID.');
  if (!isValidUuid(input?.report_uploaded_by)) {
    throw new Error('Uploader staff UUID is required.');
  }
  const res = await limsApi.post(`/orders/${orderId.trim()}/report`, {
    report_path: String(input.report_path || '').trim(),
    report_file_name: String(input.report_file_name || '').trim(),
    report_uploaded_by: input.report_uploaded_by.trim(),
  });
  return res.data?.data || res.data;
}

export async function uploadLabOrderReport(orderId, input) {
  if (!isValidUuid(orderId)) throw new Error('Invalid lab order UUID.');
  if (!isValidUuid(input?.report_uploaded_by)) {
    throw new Error('Uploader staff UUID is required.');
  }
  if (!input?.file_name || !input?.file_base64) {
    throw new Error('Report file name and base64 content are required.');
  }

  const res = await limsApi.post(`/orders/${orderId.trim()}/report/upload`, {
    file_name: String(input.file_name).trim(),
    content_type: String(input.content_type || 'application/pdf').trim(),
    file_base64: input.file_base64,
    report_uploaded_by: input.report_uploaded_by.trim(),
  });
  return res.data?.data || res.data;
}

export async function getLabReportDownloadUrl(orderId) {
  if (!isValidUuid(orderId)) throw new Error('Invalid lab order UUID.');
  const res = await limsApi.get(`/orders/${orderId.trim()}/report/download`);
  return res.data?.data || res.data;
}
