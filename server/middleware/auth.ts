import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { getConfig } from '../config/env.ts';
import { RevokedTokenModel } from '../models/index.ts';
import type { StateAccessScope } from '../services/hospitalStateService.ts';
import type { DoctorRoleType, UserRole } from '../../src/types/medflow.ts';

export interface AuthTokenPayload {
  sub: string;
  email: string;
  hospitalId: string;
  role: UserRole;
  displayName: string;
  doctorId?: string;
  doctorRoleType?: DoctorRoleType;
  departmentCode?: string;
  jti: string;
  exp?: number;
  iat?: number;
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthTokenPayload;
}

export function signAuthToken(
  payload: Omit<AuthTokenPayload, 'jti' | 'exp' | 'iat'>,
  expiresInOverride?: string | number,
): string {
  const config = getConfig();
  const fullPayload = {
    ...payload,
    jti: crypto.randomUUID(),
  };
  return jwt.sign(fullPayload, config.jwtSecret, {
    expiresIn: (expiresInOverride ?? config.jwtExpiresIn) as jwt.SignOptions['expiresIn'],
  });
}

export function verifyAuthToken(token: string): AuthTokenPayload {
  const config = getConfig();
  const decoded = jwt.verify(token, config.jwtSecret) as AuthTokenPayload;
  if (!decoded || !decoded.hospitalId || !decoded.role || !decoded.jti) {
    throw new Error('Invalid token payload');
  }
  return decoded;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.header('authorization') ?? '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);

  if (!match) {
    res.status(401).json({ error: 'Authentication required. Please sign in again.' });
    return;
  }

  let payload: AuthTokenPayload;
  try {
    payload = verifyAuthToken(match[1].trim());
  } catch {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }

  try {
    const isRevoked = await RevokedTokenModel.exists({ jti: payload.jti });
    if (isRevoked) {
      res.status(401).json({ error: 'Session has been signed out. Please sign in again.' });
      return;
    }

    const tokenHospitalId = payload.hospitalId.toUpperCase();
    const headerHospitalId = req.header('x-hospital-id')?.trim().toUpperCase();
    const queryHospitalId =
      typeof req.query.hospitalId === 'string'
        ? req.query.hospitalId.trim().toUpperCase()
        : undefined;
    const bodyHospitalId =
      req.body && typeof req.body === 'object' && typeof req.body.hospitalId === 'string'
        ? req.body.hospitalId.trim().toUpperCase()
        : undefined;

    for (const supplied of [headerHospitalId, queryHospitalId, bodyHospitalId]) {
      if (supplied && supplied !== tokenHospitalId) {
        res.status(403).json({
          error: 'Access denied: hospital scope mismatch with authenticated session.',
        });
        return;
      }
    }

    req.auth = {
      ...payload,
      hospitalId: tokenHospitalId,
      departmentCode: payload.departmentCode?.toUpperCase(),
    };
    next();
  } catch (err) {
    next(err);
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

export function canPhysicianAccessPatient(
  auth: AuthTokenPayload,
  patient: { departmentCode: string; assignedDoctorId: string },
): boolean {
  if (auth.role !== 'PHYSICIAN') return true;
  if (auth.doctorId && patient.assignedDoctorId === auth.doctorId) return true;
  if (auth.departmentCode && patient.departmentCode.toUpperCase() === auth.departmentCode.toUpperCase()) {
    return true;
  }
  return false;
}

export function getStateScopeFromRequest(req: AuthenticatedRequest): StateAccessScope | undefined {
  if (!req.auth) return undefined;
  return {
    role: req.auth.role,
    departmentCode: req.auth.departmentCode,
    doctorId: req.auth.doctorId,
  };
}

export function getRequestActor(req: AuthenticatedRequest): {
  actor: string;
  role: UserRole;
  hospitalId: string;
} {
  if (req.auth) {
    return {
      actor: (req.auth.displayName || 'Clinical Staff').slice(0, 80),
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
