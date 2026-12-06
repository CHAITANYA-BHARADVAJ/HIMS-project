import { supabase } from '../../config/supabase';
import {
  assertValidUuid,
  httpError,
  requireSingle,
  sanitizePostgrestSearch,
} from '../../utils/helpers';
import { signInvoicePortalToken } from '../../utils/jwt';
import {
  CreateInvoiceInput,
  LineItemInput,
  PaymentInput,
} from './finance.schema';

const STATS_TIMEZONE = 'Asia/Kolkata';

function round2(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function toIstDateString(value: string | Date): string {
  const dt = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: STATS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(dt);
}

function withPortalToken<T extends { id?: string; patient_id?: string }>(invoice: T): T & {
  portal_token?: string;
} {
  if (invoice.id && invoice.patient_id) {
    return {
      ...invoice,
      portal_token: signInvoicePortalToken(invoice.id, invoice.patient_id),
    };
  }
  return invoice;
}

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
    .select('id, patient_id, status, discount_amount, tax_amount')
    .eq('id', invoiceId)
    .single();
  return requireSingle(data, error, 'Invoice not found');
}

export async function getInvoiceHeaderAndBalance(invoiceId: string) {
  const inv = await getInvoiceHeaderOrThrow(invoiceId);
  const { data: summary, error: summaryError } = await supabase
    .from('invoice_summary')
    .select('*')
    .eq('id', invoiceId)
    .single();
  if (summaryError && summaryError.code !== 'PGRST116') throw summaryError;

  const normalized = summary ? normalizeSummaryRow(summary) : null;
  const balanceDue =
    inv.status === 'cancelled' ? 0 : round2(Number(normalized?.balance_due ?? 0));
  return { ...inv, balanceDue };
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

  return withPortalToken({ ...invoice, line_items: insertedItems, payments: [] });
};

export const listInvoices = async (params: {
  patient_id?: string;
  status?: string;
  search?: string;
  page?: number;
  limit?: number;
}) => {
  const page = Math.max(1, params.page || 1);
  const limit = Math.min(100, Math.max(1, params.limit || 20));
  const offset = (page - 1) * limit;

  if (params.patient_id) {
    assertValidUuid(params.patient_id, 'patient ID');
  }

  let matchedPatientIds: string[] = [];
  let matchedInvoiceIds: string[] = [];
  const rawSearch = (params.search || '').trim();
  const cleanedSearch = rawSearch ? sanitizePostgrestSearch(rawSearch) : '';
  const idSearchTerm = rawSearch.replace(/^#/, '').toLowerCase();

  if (cleanedSearch || idSearchTerm) {
    if (cleanedSearch) {
      let patientQuery = supabase.from('patients').select('id').limit(100);
      if (params.patient_id) {
        patientQuery = patientQuery.eq('id', params.patient_id);
      }
      const tokens = cleanedSearch.split(/\s+/).slice(0, 4);
      for (const token of tokens) {
        patientQuery = patientQuery.or(
          `first_name.ilike.%${token}%,last_name.ilike.%${token}%,phone.ilike.%${token}%,uhid.ilike.%${token}%`
        );
      }
      const { data: matchedPatients, error: patientErr } = await patientQuery;
      if (patientErr) throw patientErr;
      matchedPatientIds = (matchedPatients || []).map((p: { id: string }) => p.id);
    }

    if (idSearchTerm.length >= 2 || rawSearch.length >= 2) {
      let invLookup = supabase
        .from('invoices')
        .select('id, visit_date')
        .order('visit_date', { ascending: false })
        .limit(1000);
      if (params.patient_id) {
        invLookup = invLookup.eq('patient_id', params.patient_id);
      }
      if (params.status) {
        invLookup = invLookup.eq('status', params.status);
      }
      const { data: candidateInvoices, error: invLookupErr } = await invLookup;
      if (invLookupErr) throw invLookupErr;
      matchedInvoiceIds = (candidateInvoices || [])
        .filter((inv: { id: string; visit_date?: string }) => {
          const idMatch = idSearchTerm.length >= 2 && inv.id.toLowerCase().includes(idSearchTerm);
          const dateMatch = rawSearch.length >= 4 && String(inv.visit_date || '').includes(rawSearch);
          return idMatch || dateMatch;
        })
        .slice(0, 100)
        .map((inv: { id: string }) => inv.id);
    }

    if (matchedPatientIds.length === 0 && matchedInvoiceIds.length === 0) {
      return {
        invoices: [],
        pagination: {
          page,
          limit,
          total: 0,
          total_pages: 0,
        },
      };
    }
  }

  let query = supabase
    .from('invoices')
    .select(
      '*, patient:patients(id, uhid, first_name, last_name, phone), line_items:invoice_line_items(*), payments:invoice_payments(*)',
      { count: 'exact' }
    )
    .order('visit_date', { ascending: false })
    .range(offset, offset + limit - 1);

  if (params.patient_id) {
    query = query.eq('patient_id', params.patient_id);
  }
  if (params.status) query = query.eq('status', params.status);

  if (matchedPatientIds.length > 0 && matchedInvoiceIds.length > 0) {
    query = query.or(
      `patient_id.in.(${matchedPatientIds.join(',')}),id.in.(${matchedInvoiceIds.join(',')})`
    );
  } else if (matchedPatientIds.length > 0) {
    query = query.in('patient_id', matchedPatientIds);
  } else if (matchedInvoiceIds.length > 0) {
    query = query.in('id', matchedInvoiceIds);
  }

  const { data, error, count } = await query;
  if (error) throw error;

  return {
    invoices: (data || []).map(withPortalToken),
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

  return withPortalToken({
    ...invoice,
    summary: summary ? normalizeSummaryRow(summary) : null,
  });
};

export const getPatientInvoiceSummaries = async (patientId: string) => {
  assertValidUuid(patientId, 'patient ID');
  const { data, error } = await supabase
    .from('invoice_summary')
    .select('*')
    .eq('patient_id', patientId)
    .order('visit_date', { ascending: false });

  if (error) throw error;
  return (data || []).map((row) => withPortalToken(normalizeSummaryRow(row)));
};

export const getFinanceStats = async () => {
  const istToday = toIstDateString(new Date());
  const batchSize = 1000;
  let offset = 0;
  let totalBills = 0;
  const rows: any[] = [];

  while (true) {
    const { data, error, count } = await supabase
      .from('invoices')
      .select(
        'id, status, visit_date, created_at, discount_amount, tax_amount, total_amount, line_items:invoice_line_items(line_total), payments:invoice_payments(amount, paid_at)',
        { count: 'exact' }
      )
      .range(offset, offset + batchSize - 1);

    if (error) throw error;
    if (offset === 0) {
      totalBills = count ?? (data || []).length;
    }
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < batchSize) break;
    offset += batchSize;
  }

  let totalRevenue = 0;
  let totalInvoiced = 0;
  let totalPendingDue = 0;
  let todayRevenue = 0;
  let todayCount = 0;
  let totalCreatedToday = 0;

  let paidCount = 0;
  let finalizedCount = 0;
  let partiallyPaidCount = 0;
  let draftCount = 0;
  let cancelledCount = 0;

  for (const inv of rows) {
    const items = Array.isArray(inv.line_items) ? inv.line_items : [];
    const payments = Array.isArray(inv.payments) ? inv.payments : [];
    const discount = Number(inv.discount_amount || 0);
    const tax = Number(inv.tax_amount || 0);
    const subtotal = items.reduce((s: number, it: { line_total?: number | string }) => s + Number(it.line_total || 0), 0);
    const computedTotal =
      items.length > 0 || inv.total_amount == null
        ? subtotal - discount + tax
        : Number(inv.total_amount || 0);
    const paid = payments.reduce((s: number, p: { amount?: number | string }) => s + Number(p.amount || 0), 0);
    const cancelled = inv.status === 'cancelled';
    const balanceDue = cancelled ? 0 : Math.max(0, round2(computedTotal - paid));

    if (inv.status === 'paid') paidCount += 1;
    else if (inv.status === 'issued') finalizedCount += 1;
    else if (inv.status === 'partially_paid') partiallyPaidCount += 1;
    else if (inv.status === 'draft') draftCount += 1;
    else if (cancelled) cancelledCount += 1;

    totalRevenue += paid;
    if (!cancelled) {
      totalInvoiced += computedTotal;
      if (inv.status !== 'draft') {
        totalPendingDue += balanceDue;
      }
    }

    if (payments.length > 0) {
      let invTodayPaid = 0;
      for (const p of payments) {
        if (p.paid_at && toIstDateString(p.paid_at) === istToday) {
          invTodayPaid += Number(p.amount || 0);
        }
      }
      if (invTodayPaid > 0) {
        todayRevenue += invTodayPaid;
        todayCount += 1;
      }
    }

    const createdDate = String(inv.visit_date || inv.created_at || '').slice(0, 10);
    if (createdDate === istToday && !cancelled) {
      totalCreatedToday += 1;
    }
  }

  return {
    today: {
      revenue: round2(todayRevenue),
      count: todayCount,
      totalCreatedToday,
    },
    overall: {
      totalRevenue: round2(totalRevenue),
      totalInvoiced: round2(totalInvoiced),
      totalPendingDue: round2(totalPendingDue),
      totalBills: totalBills || rows.length,
    },
    byStatus: {
      paid: { count: paidCount },
      finalized: { count: finalizedCount },
      partially_paid: { count: partiallyPaidCount },
      draft: { count: draftCount },
      cancelled: { count: cancelledCount },
    },
  };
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

export const addPayment = async (
  invoiceId: string,
  input: PaymentInput,
  options?: { enforceBalanceCheck?: boolean }
) => {
  const inv = await getInvoiceHeaderOrThrow(invoiceId);
  if (inv.status !== 'issued' && inv.status !== 'partially_paid') {
    throw httpError(
      400,
      inv.status === 'draft'
        ? 'Draft invoices must be issued before recording payments'
        : `Cannot record payment on ${inv.status} invoice`
    );
  }

  if (options?.enforceBalanceCheck) {
    const { data: preSummary, error: preErr } = await supabase
      .from('invoice_summary')
      .select('balance_due')
      .eq('id', invoiceId)
      .single();
    if (preErr && preErr.code !== 'PGRST116') throw preErr;
    const currentDue = round2(Number(preSummary?.balance_due ?? 0));
    if (currentDue <= 0) {
      throw httpError(400, 'Invoice is already fully settled');
    }
    if (Number(input.amount) > currentDue + 0.01) {
      throw httpError(
        400,
        `Payment amount cannot exceed remaining balance due (₹${currentDue.toFixed(2)})`
      );
    }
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

  return withPortalToken(requireSingle(data, error, 'Invoice not found'));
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

  return withPortalToken(requireSingle(data, error, 'Invoice not found'));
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
