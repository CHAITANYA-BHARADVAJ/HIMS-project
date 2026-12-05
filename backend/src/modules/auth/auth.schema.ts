import { z } from 'zod';

export const staffLoginSchema = z.object({
  identifier: z.string().trim().min(1, 'Username or email is required'),
  password: z.string().min(1, 'Password is required'),
});

export const patientLoginSchema = z.object({
  identifier: z.string().trim().min(1, 'Patient UHID or registered phone is required'),
  verification: z
    .string()
    .trim()
    .min(1, 'Date of birth (YYYY-MM-DD) or registered phone number is required'),
});

export type StaffLoginInput = z.infer<typeof staffLoginSchema>;
export type PatientLoginInput = z.infer<typeof patientLoginSchema>;
