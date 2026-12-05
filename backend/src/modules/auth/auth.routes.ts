import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { patientLoginSchema, staffLoginSchema } from './auth.schema';
import * as authController from './auth.controller';

const router = Router();

router.post('/login', validate(staffLoginSchema), authController.staffLogin);
router.post('/patient-login', validate(patientLoginSchema), authController.patientLogin);
router.get('/me', requireAuth, authController.getMe);

export default router;
