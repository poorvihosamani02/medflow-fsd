import type { NextFunction, Request, Response } from 'express';
import { DatabaseConnectionError, getDatabaseStatus } from '../config/db.ts';

export function requireDatabase(_req: Request, _res: Response, next: NextFunction): void {
  const status = getDatabaseStatus();
  if (!status.connected) {
    next(
      new DatabaseConnectionError(
        `MongoDB is not connected (state: ${status.stateLabel}). Verify MONGODB_URI and database availability.`,
        503,
      ),
    );
    return;
  }
  next();
}

