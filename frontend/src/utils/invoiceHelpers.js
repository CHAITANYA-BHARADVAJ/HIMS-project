// Shared invoice, patient, money, and validation utilities for Module 6.

export const DEFAULT_CASHIER_UUID = 'b0000000-0000-0000-0000-000000000001';

// HIMS Backend Guide (Section 2.3): validate 8-4-4-4-12 hex UUIDs (do not enforce strict v4 bits)
export const UUID_HEX_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value) {
  if (typeof value !== 'string') return false;
  return UUID_HEX_REGEX.test(value.trim());
}

export function toPaise(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function fromPaise(paise) {
  const num = Number(paise);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num) / 100;
}

export function roundRupees(amount) {
  return fromPaise(toPaise(amount));
}

export function computeInvoiceSummaryPaise({
  items = [],
  discountAmount = 0,
  taxAmount = 0,
} = {}) {
  const subtotalPaise = (Array.isArray(items) ? items : []).reduce((acc, item) => {
    const qty = Math.max(0, parseInt(item.quantity, 10) || 0);
    const unitPricePaise = Math.max(0, toPaise(item.unit_price ?? item.unitPrice ?? 0));
    const explicitLinePaise =
      item.line_total !== undefined || item.lineTotal !== undefined
        ? toPaise(item.line_total ?? item.lineTotal)
        : null;
    const linePaise =
      explicitLinePaise !== null && Number.isFinite(explicitLinePaise)
        ? Math.max(0, explicitLinePaise)
        : qty * unitPricePaise;
    return acc + linePaise;
  }, 0);

  const discountPaise = Math.max(0, toPaise(discountAmount));
  const taxPaise = Math.max(0, toPaise(taxAmount));
  const netPaise = subtotalPaise - discountPaise + taxPaise;

  return {
    subtotalPaise,
    discountPaise,
    taxPaise,
    netPaise,
    grandTotalPaise: Math.max(0, netPaise),
    subtotal: fromPaise(subtotalPaise),
    discountAmount: fromPaise(discountPaise),
    taxAmount: fromPaise(taxPaise),
    grandTotal: fromPaise(Math.max(0, netPaise)),
  };
}

export function stripEmptyOptionalFields(obj) {
  if (Array.isArray(obj)) {
    return obj.map((item) => stripEmptyOptionalFields(item));
  }
  if (!obj || typeof obj !== 'object') {
    return obj;
  }

  const cleaned = {};
  for (const [key, val] of Object.entries(obj)) {
    if (val === undefined) continue;
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (trimmed === '') continue;
      cleaned[key] = trimmed;
    } else if (Array.isArray(val) || (val && typeof val === 'object')) {
      cleaned[key] = stripEmptyOptionalFields(val);
    } else {
      cleaned[key] = val;
    }
  }
  return cleaned;
}

export function clampPagination({ page = 1, limit = 20, maxLimit = 100 } = {}) {
  const parsedPage = parseInt(page, 10);
  const parsedLimit = parseInt(limit, 10);

  const safePage = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;
  const safeLimit =
    Number.isFinite(parsedLimit) && parsedLimit >= 1
      ? Math.min(parsedLimit, maxLimit)
      : Math.min(20, maxLimit);

  return { page: safePage, limit: safeLimit };
}

export function getClinicDateKey(dateInput = new Date(), timeZone = 'Asia/Kolkata') {
  try {
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('en-CA', { timeZone }).format(d);
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function getPatientName(patient, fallback = 'Unknown Patient') {
  if (!patient) return fallback;
  if (patient.first_name) {
    return `${patient.first_name} ${patient.last_name || ''}`.trim();
  }
  return patient.name || fallback;
}

export function getPatientUhid(patient, fallback = 'UHID Pending') {
  if (!patient) return fallback;
  return patient.uhid || patient.patientId || fallback;
}

export function getInvoiceAmounts(invoice = {}) {
  const payments = Array.isArray(invoice.payments) ? invoice.payments : [];
  const lineItems = invoice.line_items || invoice.items || [];

  const computedSubtotalPaise = lineItems.reduce((acc, item) => {
    const qty = Math.max(0, parseFloat(item.quantity) || 0);
    const pricePaise = Math.max(0, toPaise(item.unit_price ?? item.unitPrice ?? 0));
    const explicitLine = item.line_total ?? item.lineTotal;
    const linePaise =
      explicitLine !== undefined && explicitLine !== null && Number.isFinite(Number(explicitLine))
        ? toPaise(explicitLine)
        : Math.round(qty * pricePaise);
    return acc + linePaise;
  }, 0);

  const explicitSubtotal = invoice.subtotal ?? invoice.summary?.subtotal;
  const subtotalPaise =
    explicitSubtotal !== undefined && explicitSubtotal !== null
      ? toPaise(explicitSubtotal)
      : computedSubtotalPaise;

  const discountPaise = toPaise(
    invoice.discount_amount ?? invoice.discountTotal ?? invoice.summary?.discount_amount ?? 0
  );
  const taxPaise = toPaise(
    invoice.tax_amount ?? invoice.taxTotal ?? invoice.summary?.tax_amount ?? 0
  );

  const explicitTotal =
    invoice.total_amount ?? invoice.grandTotal ?? invoice.summary?.total ?? invoice.total;
  const totalPaise =
    explicitTotal !== undefined && explicitTotal !== null
      ? toPaise(explicitTotal)
      : Math.max(0, subtotalPaise - discountPaise + taxPaise);

  const sumPaymentsPaise = payments.reduce((sum, p) => sum + toPaise(p.amount), 0);
  const explicitPaid =
    invoice.paid ??
    invoice.amount_paid ??
    invoice.amountPaid ??
    invoice.summary?.amount_paid;
  const paidPaise =
    explicitPaid !== undefined && explicitPaid !== null
      ? toPaise(explicitPaid)
      : sumPaymentsPaise;

  const explicitBalance =
    invoice.balance_due ??
    invoice.balanceDue ??
    invoice.summary?.balance_due;
  const balancePaise =
    explicitBalance !== undefined && explicitBalance !== null
      ? Math.max(0, toPaise(explicitBalance))
      : Math.max(0, totalPaise - paidPaise);

  return {
    subtotal: fromPaise(subtotalPaise),
    discountAmount: fromPaise(discountPaise),
    taxAmount: fromPaise(taxPaise),
    totalAmount: fromPaise(totalPaise),
    paidAmount: fromPaise(paidPaise),
    balanceDue: fromPaise(balancePaise),
  };
}

// HIMS Backend Guide v1.2.2 (Section 5 & 6.2): Adding line items (POST /:id/items) is allowed on 'draft' or 'issued' invoices
export function canAddLineItemsToInvoice(invoice) {
  return ['draft', 'issued'].includes(invoice?.status);
}

/**
 * Aggregates GET /api/finance/summary/patient/:patientId (which returns InvoiceSummary[] in v1.2.2)
 * while safely supporting legacy object payloads.
 */
export function aggregatePatientAccountSummary(summaryPayload) {
  if (!summaryPayload) return null;

  if (!Array.isArray(summaryPayload)) {
    return {
      totalVisits: Number(summaryPayload.total_visits || 0),
      totalInvoiced: roundRupees(summaryPayload.total_invoiced || 0),
      totalPaid: roundRupees(summaryPayload.total_paid || 0),
      totalBalanceDue: roundRupees(summaryPayload.total_balance_due || 0),
    };
  }

  if (summaryPayload.length === 0) return null;

  let totalInvoicedPaise = 0;
  let totalPaidPaise = 0;
  let totalBalancePaise = 0;
  let activeVisits = 0;

  for (const row of summaryPayload) {
    if (!row) continue;
    const isCancelled = row.status === 'cancelled';
    const total = row.total ?? row.total_amount ?? 0;
    const paid = row.amount_paid ?? row.paid ?? 0;
    const due = isCancelled ? 0 : (row.balance_due ?? 0);

    if (!isCancelled) {
      activeVisits += 1;
      totalInvoicedPaise += toPaise(total);
    }
    totalPaidPaise += toPaise(paid);
    totalBalancePaise += Math.max(0, toPaise(due));
  }

  return {
    totalVisits: activeVisits || summaryPayload.length,
    totalInvoiced: fromPaise(totalInvoicedPaise),
    totalPaid: fromPaise(totalPaidPaise),
    totalBalanceDue: fromPaise(totalBalancePaise),
  };
}

export function canCancelInvoice(invoice) {
  if (!invoice) return false;
  if (['paid', 'cancelled', 'refunded'].includes(invoice.status)) {
    return false;
  }
  const { paidAmount } = getInvoiceAmounts(invoice);
  // Protect collected settlements: invoices with existing payments require an explicit refund/adjustment flow
  if (toPaise(paidAmount) > 0) {
    return false;
  }
  return true;
}

export function formatCurrency(amount) {
  const num = Number(amount) || 0;
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatShortId(id, length = 8) {
  if (!id) return 'N/A';
  const str = String(id);
  return str.length > length ? `${str.slice(0, length)}…` : str;
}
