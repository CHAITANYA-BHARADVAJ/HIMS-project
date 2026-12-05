import { z } from 'zod';
import { isValidCalendarDate } from '../../utils/helpers';

const bloodGroupEnum = z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']);
const genderEnum = z.enum(['male', 'female', 'other']);

const dateOfBirthSchema = z
  .string()
  .refine(isValidCalendarDate, 'Date must be a valid YYYY-MM-DD calendar date')
  .refine(
    (d) => d <= new Date(Date.now() + 14 * 3600 * 1000).toISOString().split('T')[0],
    'Date of birth cannot be in the future'
  );

const nullableEmailOnUpdate = z.preprocess(
  (v) => (v === '' ? null : v),
  z.string().email('Invalid email address').nullable().optional()
);

const nullableText = (max: number) =>
  z.preprocess((v) => (v === '' ? null : v), z.string().max(max).nullable().optional());

export const createPatientSchema = z.object({
  first_name: z.string().trim().min(1, 'First name is required').max(100),
  last_name: z.string().trim().min(1, 'Last name is required').max(100),
  date_of_birth: dateOfBirthSchema,
  gender: genderEnum.optional(),
  blood_group: bloodGroupEnum.optional(),
  phone: z.string().trim().min(1, 'Phone is required').regex(/^\+?[0-9]{10,15}$/, 'Invalid phone number format'),
  email: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.string().email('Invalid email address').optional()
  ),
  address: z.string().max(500).optional(),
  emergency_contact_name: z.string().max(100).optional(),
  emergency_contact_phone: z.string().max(20).optional(),
});

export const updatePatientSchema = z.object({
  first_name: z.string().trim().min(1).max(100).optional(),
  last_name: z.string().trim().min(1).max(100).optional(),
  date_of_birth: dateOfBirthSchema.optional(),
  gender: z.preprocess((v) => (v === '' ? null : v), genderEnum.nullable().optional()),
  blood_group: z.preprocess((v) => (v === '' ? null : v), bloodGroupEnum.nullable().optional()),
  phone: z.string().trim().min(1).regex(/^\+?[0-9]{10,15}$/, 'Invalid phone number format').optional(),
  email: nullableEmailOnUpdate,
  address: nullableText(500),
  emergency_contact_name: nullableText(100),
  emergency_contact_phone: nullableText(20),
  is_active: z.boolean().optional(),
}).refine((data) => Object.keys(data).length > 0, {
  message: 'At least one field must be provided for update',
});

export type CreatePatientInput = z.infer<typeof createPatientSchema>;
export type UpdatePatientInput = z.infer<typeof updatePatientSchema>;
