import { Request, Response } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler';
import * as authService from './auth.service';

export const staffLogin = asyncHandler(async (req: Request, res: Response) => {
  const result = await authService.loginStaff(req.body);
  res.json({ success: true, data: result });
});

export const patientLogin = asyncHandler(async (req: Request, res: Response) => {
  const result = await authService.loginPatient(req.body);
  res.json({ success: true, data: result });
});

export const getMe = asyncHandler(async (req: Request, res: Response) => {
  const user = await authService.getCurrentUser(req.user!);
  res.json({ success: true, data: user });
});
