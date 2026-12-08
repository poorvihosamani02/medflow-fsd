import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { DatabaseConnectionError } from '../config/db.ts';

export class ApiHttpError extends Error {
  status: number;
  extra?: Record<string, unknown>;

  constructor(message: string, status = 400, extra?: Record<string, unknown>) {
    super(message);
    this.name = 'ApiHttpError';
    this.status = status;
    this.extra = extra;
  }
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void> | void,
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function notFoundApiHandler(req: Request, res: Response): void {
  res.status(404).json({
    error: `API endpoint not found: ${req.method} ${req.originalUrl}`,
  });
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (res.headersSent) {
    return;
  }

  if (err instanceof DatabaseConnectionError) {
    res.status(err.status).json({ error: err.message });
    return;
  }

  if (err instanceof ApiHttpError) {
    res.status(err.status).json({
      error: err.message,
      ...(err.extra ?? {}),
    });
    return;
  }

  if (err && typeof err === 'object') {
    const e = err as Record<string, unknown>;
    if (e.name === 'ValidationError') {
      res.status(400).json({
        error: 'Validation failed for database record.',
        details: e.message,
      });
      return;
    }
    if (e.code === 11000) {
      res.status(409).json({
        error: 'A record with the same unique identifier already exists.',
      });
      return;
    }
  }

  const message = err instanceof Error ? err.message : 'Internal server error.';
  console.error('[MedFlow Server Error]', err);
  res.status(500).json({ error: message });
}

