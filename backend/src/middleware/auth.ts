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

function parseBearerToken(req: Request): AuthTokenPayload | null {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    return null;
  }
  if (!authHeader.startsWith('Bearer ')) {
    throw httpError(401, 'Authentication required: invalid Authorization scheme');
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    throw httpError(401, 'Authentication required: empty Bearer token');
  }

  try {
    return verifyAuthToken(token);
  } catch (err) {
    throw httpError(401, err instanceof Error ? err.message : 'Invalid or expired token');
  }
}

/**
 * Verifies Authorization: Bearer <jwt> and attaches req.user.
 */
export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const user = parseBearerToken(req);
    if (!user) {
      next(httpError(401, 'Authentication required: missing Bearer token'));
      return;
    }
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Attaches req.user when a valid Bearer JWT is present; rejects malformed/invalid
 * Bearer headers with 401, and leaves req.user undefined when no Authorization header is sent.
 */
export function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const user = parseBearerToken(req);
    if (user) {
      req.user = user;
    }
    next();
  } catch (err) {
    next(err);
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
