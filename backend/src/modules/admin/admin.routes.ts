import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { createStaffSchema, updateStaffSchema } from './admin.schema';
import * as adminController from './admin.controller';

const router = Router();

router.use(requireAuth, requireRole(['admin']));

router.get('/staff', adminController.listStaff);
router.post('/staff', validate(createStaffSchema), adminController.createStaff);
router.patch('/staff/:id', validate(updateStaffSchema), adminController.updateStaff);
router.delete('/staff/:id', adminController.deleteStaff);

export default router;
