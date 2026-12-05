import { NextFunction, Request, Response } from 'express';
import { AuthRole, AuthTokenPayload, verifyAuthToken } from '../utils/jwt';
import { httpError } from '../utils/helpers';

declare global {
  namespace Express {
    interface Request {
      user?: AuthTokenPayload;
    }
  }
}

export const ALL_STAFF_ROLES: AuthRole[] = [
  'admin',
  'doctor',
  'nurse',
  'receptionist',
  'lab_tech',
  'pharmacist',
  'billing',
];

export function isStaffRole(role: AuthRole): boolean {
  return role !== 'patient';
}

/**
 * Verifies Authorization: Bearer <jwt> and attaches req.user.
 */
export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next(httpError(401, 'Authentication required: missing Bearer token'));
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    next(httpError(401, 'Authentication required: empty Bearer token'));
    return;
  }

  try {
    req.user = verifyAuthToken(token);
    next();
  } catch (err) {
    next(httpError(401, err instanceof Error ? err.message : 'Invalid or expired token'));
  }
}

/**
 * Enforces role-based authorization on protected routes.
 */
export function requireRole(allowedRoles: AuthRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      next(httpError(401, 'Authentication required'));
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(httpError(403, `Forbidden: requires role [${allowedRoles.join(', ')}]`));
      return;
    }
    next();
  };
}
