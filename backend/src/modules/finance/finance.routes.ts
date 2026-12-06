import { Router } from 'express';
import { optionalAuth, requireAuth, requireRole } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import {
  createInvoiceSchema,
  addLineItemsSchema,
  paymentInputSchema,
  razorpayOrderSchema,
  razorpayVerifySchema,
} from './finance.schema';
import * as financeController from './finance.controller';

const router = Router();

router.get('/gateway/status', financeController.getGatewayStatus);
router.get(
  '/stats',
  requireAuth,
  requireRole(['admin', 'receptionist', 'doctor', 'billing']),
  financeController.getFinanceStats
);

router.post('/', requireAuth, requireRole(['admin', 'billing']), validate(createInvoiceSchema), financeController.createInvoice);
router.get('/', requireAuth, requireRole(['admin', 'receptionist', 'doctor', 'billing', 'patient']), financeController.listInvoices);
router.get('/summary/patient/:patientId', requireAuth, requireRole(['admin', 'receptionist', 'doctor', 'billing', 'patient']), financeController.getPatientInvoiceSummaries);
router.get('/:id', optionalAuth, financeController.getInvoiceById);
router.post('/:id/items', requireAuth, requireRole(['admin', 'billing']), validate(addLineItemsSchema), financeController.addLineItems);
router.post('/:id/payments', optionalAuth, validate(paymentInputSchema), financeController.addPayment);
router.post('/:id/razorpay/order', optionalAuth, validate(razorpayOrderSchema), financeController.createRazorpayOrder);
router.post('/:id/razorpay/verify', optionalAuth, validate(razorpayVerifySchema), financeController.verifyRazorpayPayment);
router.patch('/:id/issue', requireAuth, requireRole(['admin', 'billing']), financeController.issueInvoice);
router.patch('/:id/cancel', requireAuth, requireRole(['admin', 'billing']), financeController.cancelInvoice);

export default router;
