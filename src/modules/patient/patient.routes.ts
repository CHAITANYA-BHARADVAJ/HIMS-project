import { Router } from 'express';
import { validate } from '../../middleware/validate';
import { createPatientSchema, updatePatientSchema } from './patient.schema';
import * as patientController from './patient.controller';

const router = Router();

router.post('/', validate(createPatientSchema), patientController.createPatient);
router.get('/', patientController.listPatients);
router.get('/uhid/:uhid', patientController.getPatientByUhid);
router.get('/:id', patientController.getPatientById);
router.patch('/:id', validate(updatePatientSchema), patientController.updatePatient);
router.delete('/:id', patientController.deletePatient);

export default router;
