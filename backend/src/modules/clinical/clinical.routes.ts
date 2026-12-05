import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import {
  createConsultationSchema,
  updateConsultationSchema,
  addPrescriptionItemsSchema,
  updateDispensedSchema,
  referralInputSchema,
} from './clinical.schema';
import * as clinicalController from './clinical.controller';

const router = Router();

router.use(requireAuth);

router.post('/', requireRole(['admin', 'doctor']), validate(createConsultationSchema), clinicalController.createConsultation);
router.get('/', requireRole(['admin', 'doctor', 'nurse', 'patient']), clinicalController.listConsultations);
router.get('/appointment/:appointmentId', requireRole(['admin', 'doctor', 'nurse', 'patient']), clinicalController.getConsultationByAppointment);
router.get('/:id', requireRole(['admin', 'doctor', 'nurse', 'patient']), clinicalController.getConsultationById);
router.patch('/:id', requireRole(['admin', 'doctor']), validate(updateConsultationSchema), clinicalController.updateConsultation);

// Embedded sub-document operations
router.post('/:id/prescriptions', requireRole(['admin', 'doctor']), validate(addPrescriptionItemsSchema), clinicalController.addPrescriptions);
router.patch('/prescriptions/:itemId/dispensed', requireRole(['admin', 'doctor', 'pharmacist']), validate(updateDispensedSchema), clinicalController.updatePrescriptionDispensed);
router.post('/:id/referrals', requireRole(['admin', 'doctor']), validate(referralInputSchema), clinicalController.addReferral);

export default router;
