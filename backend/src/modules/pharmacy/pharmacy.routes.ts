import { Router } from 'express';
import { ALL_STAFF_ROLES, requireAuth, requireRole } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import {
  createDrugSchema,
  updateDrugSchema,
  addStockSchema,
  dispenseDrugsSchema,
} from './pharmacy.schema';
import * as pharmacyController from './pharmacy.controller';

const router = Router();

router.use(requireAuth);

// Drugs
router.get('/drugs', requireRole(ALL_STAFF_ROLES), pharmacyController.listDrugs);
router.get('/drugs/alerts/low-stock', requireRole(ALL_STAFF_ROLES), pharmacyController.getLowStockAlerts);
router.get('/drugs/:id', requireRole(ALL_STAFF_ROLES), pharmacyController.getDrugById);
router.post('/drugs', requireRole(['admin', 'pharmacist']), validate(createDrugSchema), pharmacyController.createDrug);
router.patch('/drugs/:id', requireRole(['admin', 'pharmacist']), validate(updateDrugSchema), pharmacyController.updateDrug);

// Stock
router.post('/stock', requireRole(['admin', 'pharmacist']), validate(addStockSchema), pharmacyController.addStock);

// Dispense
router.post('/dispense', requireRole(['admin', 'pharmacist']), validate(dispenseDrugsSchema), pharmacyController.dispenseDrugs);
router.get('/dispense', requireRole([...ALL_STAFF_ROLES, 'patient']), pharmacyController.listDispenseOrders);
router.get('/dispense/:id', requireRole([...ALL_STAFF_ROLES, 'patient']), pharmacyController.getDispenseOrderById);

export default router;
