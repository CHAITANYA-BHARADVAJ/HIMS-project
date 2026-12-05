import { Router } from 'express';
import { ALL_STAFF_ROLES, requireAuth, requireRole } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { createPatientSchema, updatePatientSchema } from './patient.schema';
import * as patientController from './patient.controller';

const router = Router();

router.use(requireAuth);

router.post('/', requireRole(['admin', 'receptionist']), validate(createPatientSchema), patientController.createPatient);
router.get('/', requireRole(ALL_STAFF_ROLES), patientController.listPatients);
router.get('/uhid/:uhid', requireRole(ALL_STAFF_ROLES), patientController.getPatientByUhid);
router.get('/:id', requireRole([...ALL_STAFF_ROLES, 'patient']), patientController.getPatientById);
router.patch('/:id', requireRole(['admin', 'receptionist']), validate(updatePatientSchema), patientController.updatePatient);
router.delete('/:id', requireRole(['admin']), patientController.deletePatient);

export default router;
