import { createHmac, timingSafeEqual } from 'crypto';
import { supabase } from '../../config/supabase';
import { httpError } from '../../utils/helpers';
import * as financeService from './finance.service';

export const DEFAULT_PORTAL_COLLECTOR_UUID = 'b0000000-0000-0000-0000-000000000001';

const RAZORPAY_API_BASE = 'https://api.razorpay.com/v1';

interface RazorpayConfig {
  keyId: string;
  keySecret: string;
  serverVerified: boolean;
}

function getRazorpayConfig(): RazorpayConfig {
  const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  return {
    keyId,
    keySecret,
    serverVerified: Boolean(keyId && keySecret),
  };
}

function requireRazorpayConfigured(): RazorpayConfig {
  const cfg = getRazorpayConfig();
  if (!cfg.serverVerified) {
    throw httpError(
      503,
      'Razorpay server credentials (RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET) are not configured on the backend'
    );
  }
  return cfg;
}

function buildRazorpayAuthHeader(keyId: string, keySecret: string): string {
  return `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
}

async function callRazorpayApi<T>(
  path: string,
  cfg: RazorpayConfig,
  init: RequestInit = {}
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', buildRazorpayAuthHeader(cfg.keyId, cfg.keySecret));
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let res: Response;
  try {
    res = await fetch(`${RAZORPAY_API_BASE}${path}`, { ...init, headers });
  } catch (err) {
    throw httpError(
      502,
      `Failed to contact Razorpay API: ${err instanceof Error ? err.message : 'network error'}`
    );
  }

  const text = await res.text();
  let json: any = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = { raw: text };
    }
  }

  if (!res.ok) {
    const desc =
      json?.error?.description ||
      json?.error?.reason ||
      json?.message ||
      `Razorpay API error (HTTP ${res.status})`;
    throw httpError(502, desc);
  }

  return json as T;
}

export function getRazorpayGatewayStatus() {
  const cfg = getRazorpayConfig();
  const isLive = cfg.keyId.startsWith('rzp_live_');
  const isTestKey = cfg.keyId.startsWith('rzp_test_');
  const mode = cfg.serverVerified ? (isLive ? 'live' : 'verified-test') : 'test-demo';

  return {
    mode,
    isLive,
    serverVerified: cfg.serverVerified,
    isConfigured: Boolean(cfg.keyId && (cfg.serverVerified || isTestKey)),
    keyId: cfg.keyId,
  };
}

export async function createRazorpayOrder(
  invoice: { id: string; status: string; balanceDue: number },
  amount: number
) {
  const cfg = requireRazorpayConfigured();

  if (invoice.status !== 'issued' && invoice.status !== 'partially_paid') {
    throw httpError(
      400,
      invoice.status === 'draft'
        ? 'Draft invoices must be issued before initiating online payment'
        : `Cannot create payment order for ${invoice.status} invoice`
    );
  }

  if (invoice.balanceDue <= 0) {
    throw httpError(400, 'Invoice is already fully settled');
  }

  const normalizedAmount = Math.round(Number(amount) * 100) / 100;
  if (normalizedAmount > invoice.balanceDue + 0.01) {
    throw httpError(
      400,
      `Order amount cannot exceed remaining balance due (₹${invoice.balanceDue.toFixed(2)})`
    );
  }

  const amountInPaise = Math.round(normalizedAmount * 100);
  if (amountInPaise < 100) {
    throw httpError(400, 'Razorpay minimum payable amount is ₹1.00 (100 paise)');
  }

  const receipt = `inv_${invoice.id.replace(/-/g, '').slice(0, 12)}_${Date.now().toString().slice(-6)}`;

  const order = await callRazorpayApi<{
    id: string;
    amount: number;
    currency: string;
  }>('/orders', cfg, {
    method: 'POST',
    body: JSON.stringify({
      amount: amountInPaise,
      currency: 'INR',
      receipt,
      notes: {
        invoice_id: invoice.id,
      },
    }),
  });

  return {
    orderId: order.id,
    amount: Math.round((Number(order.amount) / 100) * 100) / 100,
    amountInPaise: order.amount,
    currency: order.currency || 'INR',
    keyId: cfg.keyId,
  };
}

export async function verifyRazorpayPayment(
  invoiceId: string,
  params: {
    orderId: string;
    paymentId: string;
    signature: string;
    collectedBy: string;
  }
) {
  const cfg = requireRazorpayConfigured();

  const expectedSig = createHmac('sha256', cfg.keySecret)
    .update(`${params.orderId}|${params.paymentId}`)
    .digest('hex');

  const actualBuf = Buffer.from(params.signature, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (actualBuf.length !== expectedBuf.length || !timingSafeEqual(actualBuf, expectedBuf)) {
    throw httpError(400, 'Invalid Razorpay payment signature');
  }

  // Idempotency guard: avoid double-crediting the same Razorpay payment ID
  const { data: existing, error: existingErr } = await supabase
    .from('invoice_payments')
    .select('*')
    .eq('invoice_id', invoiceId)
    .eq('reference_no', params.paymentId)
    .maybeSingle();

  if (existingErr) throw existingErr;
  if (existing) {
    return { payment: existing, alreadyRecorded: true };
  }

  const [rzpOrder, rzpPayment] = await Promise.all([
    callRazorpayApi<{ id: string; amount: number; notes?: Record<string, string> }>(
      `/orders/${encodeURIComponent(params.orderId)}`,
      cfg
    ),
    callRazorpayApi<{
      id: string;
      order_id?: string;
      amount: number;
      status: string;
      method?: string;
    }>(`/payments/${encodeURIComponent(params.paymentId)}`, cfg),
  ]);

  if (rzpOrder.notes?.invoice_id && rzpOrder.notes.invoice_id !== invoiceId) {
    throw httpError(400, 'Razorpay order does not belong to this invoice');
  }
  if (rzpPayment.order_id && rzpPayment.order_id !== params.orderId) {
    throw httpError(400, 'Razorpay payment does not match order ID');
  }
  if (rzpPayment.status !== 'captured' && rzpPayment.status !== 'authorized') {
    throw httpError(400, `Razorpay payment is in '${rzpPayment.status}' state and cannot be settled`);
  }

  const amount = Math.round((Number(rzpPayment.amount || rzpOrder.amount || 0) / 100) * 100) / 100;
  if (amount < 0.01) {
    throw httpError(400, 'Invalid Razorpay settlement amount');
  }

  const method = rzpPayment.method === 'upi' ? 'upi' : 'card';
  const payment = await financeService.addPayment(
    invoiceId,
    {
      amount,
      method,
      reference_no: params.paymentId,
      collected_by: params.collectedBy,
    },
    { enforceBalanceCheck: true }
  );

  return { payment, alreadyRecorded: false };
}
