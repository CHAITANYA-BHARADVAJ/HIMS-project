import { supabase } from '../../config/supabase';
import { assertValidUuid, httpError, requireSingle } from '../../utils/helpers';
import {
  CreateInvoiceInput,
  LineItemInput,
  PaymentInput,
} from './finance.schema';

function normalizeSummaryRow<T extends { status?: string; balance_due?: number | string }>(
  row: T
): T {
  if (row.status === 'cancelled') {
    return { ...row, balance_due: 0 };
  }
  return row;
}

async function getInvoiceHeaderOrThrow(invoiceId: string) {
  assertValidUuid(invoiceId, 'invoice ID');
  const { data, error } = await supabase
    .from('invoices')
    .select('id, status, discount_amount, tax_amount')
    .eq('id', invoiceId)
    .single();
  return requireSingle(data, error, 'Invoice not found');
}

export const createInvoice = async (input: CreateInvoiceInput) => {
  const { line_items, ...invoiceData } = input;
  const subtotal = (line_items || []).reduce(
    (acc, it) => acc + Number(it.quantity) * Number(it.unit_price),
    0
  );
  const initialTotal =
    subtotal - Number(invoiceData.discount_amount || 0) + Number(invoiceData.tax_amount || 0);

  if (initialTotal < 0) {
    throw httpError(400, 'Discount cannot exceed subtotal plus tax');
  }

  const { data: invoice, error: invError } = await supabase
    .from('invoices')
    .insert({
      ...invoiceData,
      status: 'draft',
      total_amount: initialTotal,
    })
    .select()
    .single();

  if (invError) throw invError;

  let insertedItems: any[] = [];
  if (line_items && line_items.length > 0) {
    try {
      const rows = line_items.map((li) => ({
        ...li,
        invoice_id: invoice.id,
      }));
      const { data, error: itemError } = await supabase
        .from('invoice_line_items')
        .insert(rows)
        .select();
      if (itemError) throw itemError;
      insertedItems = data || [];
    } catch (err) {
      await supabase.from('invoices').delete().eq('id', invoice.id);
      throw err;
    }
  }

  return { ...invoice, line_items: insertedItems, payments: [] };
};

export const listInvoices = async (params: {
  patient_id?: string;
  status?: string;
  page?: number;
  limit?: number;
}) => {
  const page = Math.max(1, params.page || 1);
  const limit = Math.min(100, Math.max(1, params.limit || 20));
  const offset = (page - 1) * limit;

  let query = supabase
    .from('invoices')
    .select(
      '*, patient:patients(id, uhid, first_name, last_name), line_items:invoice_line_items(*), payments:invoice_payments(*)',
      { count: 'exact' }
    )
    .order('visit_date', { ascending: false })
    .range(offset, offset + limit - 1);

  if (params.patient_id) {
    assertValidUuid(params.patient_id, 'patient ID');
    query = query.eq('patient_id', params.patient_id);
  }
  if (params.status) query = query.eq('status', params.status);

  const { data, error, count } = await query;
  if (error) throw error;

  return {
    invoices: data,
    pagination: {
      page,
      limit,
      total: count ?? 0,
      total_pages: Math.ceil((count ?? 0) / limit),
    },
  };
};

export const getInvoiceById = async (id: string) => {
  assertValidUuid(id, 'invoice ID');
  const { data, error } = await supabase
    .from('invoices')
    .select(
      '*, patient:patients(*), line_items:invoice_line_items(*), payments:invoice_payments(*)'
    )
    .eq('id', id)
    .single();

  const invoice = requireSingle(data, error, 'Invoice not found');

  // Also query the summary view for this invoice
  const { data: summary, error: summaryError } = await supabase
    .from('invoice_summary')
    .select('*')
    .eq('id', id)
    .single();

  if (summaryError && summaryError.code !== 'PGRST116') throw summaryError;

  return { ...invoice, summary: summary ? normalizeSummaryRow(summary) : null };
};

export const getPatientInvoiceSummaries = async (patientId: string) => {
  assertValidUuid(patientId, 'patient ID');
  const { data, error } = await supabase
    .from('invoice_summary')
    .select('*')
    .eq('patient_id', patientId)
    .order('visit_date', { ascending: false });

  if (error) throw error;
  return (data || []).map(normalizeSummaryRow);
};

export const addLineItems = async (invoiceId: string, items: LineItemInput[]) => {
  const inv = await getInvoiceHeaderOrThrow(invoiceId);
  if (inv.status !== 'draft' && inv.status !== 'issued') {
    throw httpError(
      400,
      `Line items can only be added to draft or issued invoices (current status: ${inv.status})`
    );
  }

  const rows = items.map((i) => ({ ...i, invoice_id: invoiceId }));
  const { data: inserted, error } = await supabase
    .from('invoice_line_items')
    .insert(rows)
    .select();

  if (error) throw error;

  // Recalculate total_amount on invoice
  await recalculateInvoiceTotal(invoiceId);

  return inserted;
};

export const addPayment = async (invoiceId: string, input: PaymentInput) => {
  const inv = await getInvoiceHeaderOrThrow(invoiceId);
  if (inv.status !== 'issued' && inv.status !== 'partially_paid') {
    throw httpError(
      400,
      inv.status === 'draft'
        ? 'Draft invoices must be issued before recording payments'
        : `Cannot record payment on ${inv.status} invoice`
    );
  }

  // Insert payment
  const { data: payment, error } = await supabase
    .from('invoice_payments')
    .insert({ ...input, invoice_id: invoiceId })
    .select()
    .single();

  if (error) throw error;

  // Check new balance due via invoice_summary
  const { data: summary, error: summaryError } = await supabase
    .from('invoice_summary')
    .select('*')
    .eq('id', invoiceId)
    .single();

  if (summaryError) throw summaryError;

  if (summary) {
    const newStatus = Number(summary.balance_due) <= 0 ? 'paid' : 'partially_paid';
    const { error: statusError } = await supabase
      .from('invoices')
      .update({ status: newStatus })
      .eq('id', invoiceId);
    if (statusError) throw statusError;
  }

  return payment;
};

export const issueInvoice = async (invoiceId: string) => {
  const inv = await getInvoiceHeaderOrThrow(invoiceId);
  if (inv.status !== 'draft') {
    throw httpError(400, `Only draft invoices can be issued (current status: ${inv.status})`);
  }

  const total = await recalculateInvoiceTotal(invoiceId);
  if (total < 0) {
    throw httpError(400, 'Cannot issue invoice with negative total');
  }

  const { data, error } = await supabase
    .from('invoices')
    .update({ status: 'issued' })
    .eq('id', invoiceId)
    .select()
    .single();

  return requireSingle(data, error, 'Invoice not found');
};

export const cancelInvoice = async (invoiceId: string) => {
  const inv = await getInvoiceHeaderOrThrow(invoiceId);
  if (inv.status === 'paid' || inv.status === 'cancelled') {
    throw httpError(400, `Cannot cancel a ${inv.status} invoice`);
  }

  const { data, error } = await supabase
    .from('invoices')
    .update({ status: 'cancelled' })
    .eq('id', invoiceId)
    .select()
    .single();

  return requireSingle(data, error, 'Invoice not found');
};

async function recalculateInvoiceTotal(invoiceId: string): Promise<number> {
  const { data: inv, error: invError } = await supabase
    .from('invoices')
    .select('discount_amount, tax_amount')
    .eq('id', invoiceId)
    .single();
  if (invError) throw invError;

  const { data: items, error: itemsError } = await supabase
    .from('invoice_line_items')
    .select('line_total')
    .eq('invoice_id', invoiceId);
  if (itemsError) throw itemsError;

  const subtotal = (items || []).reduce((sum, it) => sum + Number(it.line_total), 0);
  const total = subtotal - Number(inv?.discount_amount || 0) + Number(inv?.tax_amount || 0);

  const { error: updateError } = await supabase
    .from('invoices')
    .update({ total_amount: total })
    .eq('id', invoiceId);
  if (updateError) throw updateError;

  return total;
}
