import { Request, Response } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler';
import * as adminService from './admin.service';

export const listStaff = asyncHandler(async (req: Request, res: Response) => {
  const role = req.query.role as string | undefined;
  const includeInactive = req.query.includeInactive === 'true';
  const staff = await adminService.listStaff({ role, includeInactive });
  res.json({ success: true, data: staff });
});

export const createStaff = asyncHandler(async (req: Request, res: Response) => {
  const staff = await adminService.createStaff(req.body);
  res.status(201).json({ success: true, data: staff });
});

export const updateStaff = asyncHandler(async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const staff = await adminService.updateStaff(id, req.body);
  res.json({ success: true, data: staff });
});

export const deleteStaff = asyncHandler(async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const staff = await adminService.softDeleteStaff(id, req.user!.sub);
  res.json({ success: true, message: 'Staff account deactivated', data: staff });
});
