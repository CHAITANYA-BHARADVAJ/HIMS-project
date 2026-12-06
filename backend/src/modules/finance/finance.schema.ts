import { z } from 'zod';
import { isValidCalendarDate } from '../../utils/helpers';

export const invoiceStatusEnum = z.enum([
  'draft',
  'issued',
  'partially_paid',
  'paid',
  'cancelled',
]);

export const chargeTypeEnum = z.enum([
  'consultation',
  'lab',
  'pharmacy',
  'procedure',
  'misc',
]);

export const paymentMethodEnum = z.enum([
  'cash',
  'card',
  'upi',
  'insurance',
  'waiver',
]);

export const lineItemInputSchema = z.object({
  charge_type: chargeTypeEnum,
  description: z.string().min(1, 'Description is required'),
  source_id: z.string().uuid().optional().nullable(),
  quantity: z.number().int().min(1).default(1),
  unit_price: z.number().min(0, 'Unit price must be non-negative'),
});

export const paymentInputSchema = z.object({
  amount: z.number().min(0.01, 'Payment amount must be at least 0.01'),
  method: paymentMethodEnum,
  reference_no: z.string().optional().nullable(),
  collected_by: z.string().uuid('Invalid collector UUID'),
});

export const createInvoiceSchema = z.object({
  patient_id: z.string().uuid('Invalid patient UUID'),
  visit_date: z.string().refine(isValidCalendarDate, 'Valid YYYY-MM-DD visit date required'),
  discount_amount: z.number().min(0).default(0),
  tax_amount: z.number().min(0).default(0),
  line_items: z.array(lineItemInputSchema).optional(),
});

export const addLineItemsSchema = z.object({
  items: z.array(lineItemInputSchema).min(1, 'At least one item required'),
});

export const razorpayOrderSchema = z.object({
  amount: z.coerce.number().min(0.01, 'Order amount must be at least 0.01'),
});

export const razorpayVerifySchema = z
  .object({
    razorpayOrderId: z.string().min(1).optional(),
    razorpayPaymentId: z.string().min(1).optional(),
    razorpaySignature: z.string().min(1).optional(),
    razorpay_order_id: z.string().min(1).optional(),
    razorpay_payment_id: z.string().min(1).optional(),
    razorpay_signature: z.string().min(1).optional(),
    collected_by: z.string().uuid('Invalid collector UUID').optional(),
  })
  .transform((val) => ({
    orderId: (val.razorpayOrderId || val.razorpay_order_id || '').trim(),
    paymentId: (val.razorpayPaymentId || val.razorpay_payment_id || '').trim(),
    signature: (val.razorpaySignature || val.razorpay_signature || '').trim(),
    collected_by: val.collected_by,
  }))
  .refine((val) => Boolean(val.orderId && val.paymentId && val.signature), {
    message: 'razorpayOrderId, razorpayPaymentId, and razorpaySignature are required',
  });

export type CreateInvoiceInput = z.infer<typeof createInvoiceSchema>;
export type LineItemInput = z.infer<typeof lineItemInputSchema>;
export type PaymentInput = z.infer<typeof paymentInputSchema>;
export type RazorpayOrderInput = z.infer<typeof razorpayOrderSchema>;
export type RazorpayVerifyInput = z.infer<typeof razorpayVerifySchema>;
