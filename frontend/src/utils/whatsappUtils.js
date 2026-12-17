// =============================================================================
// HIMS WhatsApp Invoice & PDF Dispatch Service
// Automated delivery of medical invoices, receipts, and online payment links.
// =============================================================================

import { getInvoiceAmounts, getPatientName, getPatientUhid } from './invoiceHelpers.js';
import { appendPortalToken, getPublicAppOrigin } from './authSession.js';

/**
 * Format and sanitize phone number to international format without '+'.
 * Returns empty string if no usable digits exist.
 */
export function normalizePhoneNumber(rawPhone) {
  if (!rawPhone) return '';
  const digits = String(rawPhone).replace(/\D/g, '');
  if (!digits || digits.length < 10) return '';
  if (digits.length === 10) {
    return `91${digits}`;
  }
  if (digits.startsWith('0') && digits.length === 11) {
    return `91${digits.slice(1)}`;
  }
  return digits;
}

/**
 * Construct professional hospital medical invoice message for WhatsApp.
 */
export function buildWhatsAppInvoiceMessage(
  invoice,
  origin = getPublicAppOrigin()
) {
  if (!invoice) return '';

  const invoiceId = invoice.id || invoice._id || 'N/A';
  const shortId = String(invoiceId).slice(0, 8);
  const patient = invoice.patient || {};
  const patientName = getPatientName(patient, 'Valued Patient');
  const uhid = getPatientUhid(patient, 'UHID Pending');
  const visitDate = invoice.visit_date || new Date().toISOString().split('T')[0];
  const portalToken = invoice.portal_token || invoice.portalToken || '';

  const { totalAmount, paidAmount, balanceDue } = getInvoiceAmounts(invoice);
  const isPaid = invoice.status === 'paid' || balanceDue <= 0.01;
  const isCancelled = invoice.status === 'cancelled';
  const statusStr = isCancelled
    ? '❌ CANCELLED'
    : isPaid
    ? '✅ FULLY SETTLED'
    : `⏳ BALANCE DUE: ₹${balanceDue.toFixed(2)}`;

  const lineItems = invoice.line_items || invoice.items || [];
  const topItems = lineItems
    .slice(0, 4)
    .map((it) => {
      const qty = it.quantity || 1;
      const lineTotal = Number(it.line_total ?? it.lineTotal ?? (qty * (it.unit_price ?? it.unitPrice ?? 0))).toFixed(2);
      return `• ${it.description} (x${qty}) - ₹${lineTotal}`;
    })
    .join('\n');
  const moreCount = lineItems.length > 4 ? `\n_...and ${lineItems.length - 4} more item(s)_` : '';

  const receiptUrl = appendPortalToken(`${origin}/bills/${invoiceId}/receipt`, portalToken);
  const paymentUrl = appendPortalToken(`${origin}/pay/${invoiceId}`, portalToken);

  return (
`🏥 *HIMS HEALTHCARE & HOSPITAL*
*Medical Tax Invoice & Billing Statement*
━━━━━━━━━━━━━━━━━━━━━━
Dear *${patientName}*,

Your medical encounter charges and orders have been processed.

🧾 *Invoice ID:* #${shortId}
🆔 *Patient UHID:* ${uhid}
📅 *Visit Date:* ${visitDate}
📊 *Status:* ${statusStr}

💰 *Total Amount:* ₹${totalAmount.toFixed(2)}
💵 *Amount Settled:* ₹${paidAmount.toFixed(2)}
${!isCancelled && balanceDue > 0.01 ? `⚠️ *Current Balance Due:* ₹${balanceDue.toFixed(2)}\n` : ''}
📋 *Itemized Services:*
${topItems || '• General Healthcare Services'}${moreCount}

📄 *View & Print Official Receipt:*
${receiptUrl}

${!isPaid && !isCancelled ? `💳 *Instant Online Settlement via Razorpay / UPI:*\n${paymentUrl}\n` : ''}
━━━━━━━━━━━━━━━━━━━━━━
Thank you for choosing HIMS Healthcare.
For Billing & Hospital Assistance, call *+91 11 2345 6789*.`
  );
}

/**
 * Generate click-to-chat URL for WhatsApp Web / App.
 */
export function getWhatsAppUrl(phone, text) {
  const cleanPhone = normalizePhoneNumber(phone);
  if (!cleanPhone) return '';
  const encodedText = encodeURIComponent(text);
  return `https://api.whatsapp.com/send?phone=${cleanPhone}&text=${encodedText}`;
}

/**
 * Directly open WhatsApp in a new window with formatted message.
 * Refuses to silently route to a placeholder number when patient phone is missing.
 */
export function dispatchBillViaWhatsApp(invoice, autoOpen = true) {
  const cleanPhone = normalizePhoneNumber(invoice?.patient?.phone);
  const message = buildWhatsAppInvoiceMessage(invoice);

  if (!cleanPhone) {
    return {
      success: false,
      reason: 'missing_phone',
      url: '',
      phone: '',
      message,
    };
  }

  const url = getWhatsAppUrl(cleanPhone, message);
  let popupOpened = true;

  if (autoOpen && typeof window !== 'undefined') {
    const win = window.open(url, '_blank', 'noopener,noreferrer');
    popupOpened = Boolean(win);
  }

  return {
    success: true,
    popupOpened,
    url,
    phone: cleanPhone,
    message,
  };
}
