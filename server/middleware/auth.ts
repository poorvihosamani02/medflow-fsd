import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { getConfig } from '../config/env.ts';
import type { UserRole } from '../../src/types/medflow.ts';

export interface AuthTokenPayload {
  hospitalId: string;
  role: UserRole;
  displayName: string;
  doctorId?: string;
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthTokenPayload;
}

export function signAuthToken(payload: AuthTokenPayload): string {
  const config = getConfig();
  return jwt.sign(payload, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn as jwt.SignOptions['expiresIn'],
  });
}

export function verifyAuthToken(token: string): AuthTokenPayload {
  const config = getConfig();
  const decoded = jwt.verify(token, config.jwtSecret) as AuthTokenPayload;
  if (!decoded || !decoded.hospitalId || !decoded.role) {
    throw new Error('Invalid token payload');
  }
  return decoded;
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.header('authorization') ?? '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);

  if (!match) {
    res.status(401).json({ error: 'Authentication required. Please sign in again.' });
    return;
  }

  try {
    const payload = verifyAuthToken(match[1].trim());
    const headerHospitalId = req.header('x-hospital-id')?.trim().toUpperCase();
    if (headerHospitalId && headerHospitalId !== payload.hospitalId.toUpperCase()) {
      res.status(403).json({
        error: 'Access denied: hospital scope mismatch with authenticated session.',
      });
      return;
    }

    req.auth = {
      hospitalId: payload.hospitalId.toUpperCase(),
      role: payload.role,
      displayName: payload.displayName,
      doctorId: payload.doctorId,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.auth.role)) {
      res.status(403).json({
        error: `Access restricted. Required role: ${allowedRoles.join(' or ')}.`,
      });
      return;
    }
    next();
  };
}

export function getRequestActor(req: AuthenticatedRequest): {
  actor: string;
  role: UserRole;
  hospitalId: string;
} {
  if (req.auth) {
    const headerActor = req.header('x-actor-name')?.trim();
    return {
      actor: (headerActor || req.auth.displayName || 'Clinical Staff').slice(0, 80),
      role: req.auth.role,
      hospitalId: req.auth.hospitalId,
    };
  }
  const actor = String(req.header('x-actor-name') ?? 'Clinical Staff').slice(0, 80);
  const rawRole = String(req.header('x-actor-role') ?? 'RECEPTIONIST').toUpperCase();
  const role: UserRole =
    rawRole === 'PHYSICIAN' || rawRole === 'ADMIN' ? rawRole : 'RECEPTIONIST';
  const hospitalId = String(req.header('x-hospital-id') ?? 'HOSP-701').trim().toUpperCase();
  return { actor, role, hospitalId };
}

