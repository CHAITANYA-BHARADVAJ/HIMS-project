import { Router } from 'express';
import { ALL_STAFF_ROLES, requireAuth, requireRole } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import {
  createDepartmentSchema,
  createDoctorSchema,
  updateDoctorSchema,
  createAppointmentSchema,
  rescheduleAppointmentSchema,
  updateAppointmentStatusSchema,
} from './opd.schema';
import * as opdController from './opd.controller';

const router = Router();

router.use(requireAuth);

// Departments
router.get('/departments', opdController.listDepartments);
router.post('/departments', requireRole(['admin']), validate(createDepartmentSchema), opdController.createDepartment);

// Doctors
router.get('/doctors', opdController.listDoctors);
router.get('/doctors/:id', opdController.getDoctorById);
router.post('/doctors', requireRole(['admin']), validate(createDoctorSchema), opdController.createDoctor);
router.patch('/doctors/:id', requireRole(['admin']), validate(updateDoctorSchema), opdController.updateDoctor);
router.delete('/doctors/:id', requireRole(['admin']), opdController.deleteDoctor);

// Appointments
router.post('/appointments', requireRole(['admin', 'receptionist', 'nurse', 'patient']), validate(createAppointmentSchema), opdController.createAppointment);
router.get('/appointments', opdController.listAppointments);
router.get('/appointments/queue/:departmentId/:date', requireRole(ALL_STAFF_ROLES), opdController.getDepartmentQueue);
router.get('/appointments/:id', opdController.getAppointmentById);
router.patch('/appointments/:id', requireRole(['admin', 'receptionist', 'nurse', 'doctor', 'patient']), validate(rescheduleAppointmentSchema), opdController.rescheduleAppointment);
router.patch('/appointments/:id/status', requireRole(['admin', 'receptionist', 'nurse', 'doctor', 'patient']), validate(updateAppointmentStatusSchema), opdController.updateAppointmentStatus);

export default router;
