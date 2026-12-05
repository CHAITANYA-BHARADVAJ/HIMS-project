import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import {
  createInvoiceSchema,
  addLineItemsSchema,
  paymentInputSchema,
} from './finance.schema';
import * as financeController from './finance.controller';

const router = Router();

router.use(requireAuth);

router.post('/', requireRole(['admin', 'billing']), validate(createInvoiceSchema), financeController.createInvoice);
router.get('/', requireRole(['admin', 'receptionist', 'doctor', 'billing', 'patient']), financeController.listInvoices);
router.get('/summary/patient/:patientId', requireRole(['admin', 'receptionist', 'doctor', 'billing', 'patient']), financeController.getPatientInvoiceSummaries);
router.get('/:id', requireRole(['admin', 'receptionist', 'doctor', 'billing', 'patient']), financeController.getInvoiceById);
router.post('/:id/items', requireRole(['admin', 'billing']), validate(addLineItemsSchema), financeController.addLineItems);
router.post('/:id/payments', requireRole(['admin', 'billing', 'patient']), validate(paymentInputSchema), financeController.addPayment);
router.patch('/:id/issue', requireRole(['admin', 'billing']), financeController.issueInvoice);
router.patch('/:id/cancel', requireRole(['admin', 'billing']), financeController.cancelInvoice);

export default router;
