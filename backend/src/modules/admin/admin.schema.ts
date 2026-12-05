import { z } from 'zod';

export const staffRoleEnum = z.enum([
  'admin',
  'doctor',
  'nurse',
  'receptionist',
  'lab_tech',
  'pharmacist',
  'billing',
]);

const nullableUuid = z.preprocess(
  (v) => (v === '' ? null : v),
  z.string().uuid('Invalid UUID format').nullable().optional()
);

const nullableEmail = z.preprocess(
  (v) => (v === '' ? null : v),
  z.string().trim().email('Invalid email address').nullable().optional()
);

export const createStaffSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(60)
    .regex(/^[A-Za-z0-9._-]+$/, 'Username may contain letters, numbers, ., _, or -'),
  email: nullableEmail,
  full_name: z.string().trim().min(1, 'Full name is required').max(150),
  role: staffRoleEnum,
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
  doctor_id: nullableUuid,
  department_id: nullableUuid,
  is_active: z.boolean().optional(),
});

export const updateStaffSchema = z
  .object({
    email: nullableEmail,
    full_name: z.string().trim().min(1).max(150).optional(),
    role: staffRoleEnum.optional(),
    password: z.string().min(6).max(128).optional(),
    doctor_id: nullableUuid,
    department_id: nullableUuid,
    is_active: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: 'At least one field must be provided for update',
  });

export type CreateStaffInput = z.infer<typeof createStaffSchema>;
export type UpdateStaffInput = z.infer<typeof updateStaffSchema>;
