import { Router } from 'express';
import { ALL_STAFF_ROLES, requireAuth, requireRole } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import {
  createLabTestSchema,
  createLabOrderSchema,
  updateLabOrderStatusSchema,
  updateLabItemResultSchema,
  attachReportSchema,
  uploadReportSchema,
} from './lims.schema';
import * as limsController from './lims.controller';

const router = Router();

router.use(requireAuth);

// Test Catalog
router.get('/tests', limsController.listLabTests);
router.post('/tests', requireRole(['admin', 'lab_tech']), validate(createLabTestSchema), limsController.createLabTest);

// Orders
router.post('/orders', requireRole(['admin', 'doctor']), validate(createLabOrderSchema), limsController.createLabOrder);
router.get('/orders', requireRole([...ALL_STAFF_ROLES, 'patient']), limsController.listLabOrders);
router.get('/orders/:id', requireRole([...ALL_STAFF_ROLES, 'patient']), limsController.getLabOrderById);
router.patch('/orders/:id/status', requireRole(['admin', 'lab_tech']), validate(updateLabOrderStatusSchema), limsController.updateLabOrderStatus);

// Item Results
router.patch('/orders/items/:itemId/result', requireRole(['admin', 'lab_tech']), validate(updateLabItemResultSchema), limsController.updateLabItemResult);

// Reports
router.post('/orders/:id/report', requireRole(['admin', 'lab_tech', 'doctor']), validate(attachReportSchema), limsController.attachReport);
router.post('/orders/:id/report/upload', requireRole(['admin', 'lab_tech', 'doctor']), validate(uploadReportSchema), limsController.uploadReport);
router.get('/orders/:id/report/download', requireRole([...ALL_STAFF_ROLES, 'patient']), limsController.getReportDownloadUrl);

export default router;
