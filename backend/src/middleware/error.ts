import { NextFunction, Request, Response } from 'express';
import { ApiError } from '../utils/ApiError';
import { env } from '../config/env';

export function notFound(_req: Request, res: Response): void {
  res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Route not found.' });
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof ApiError) {
    res.status(err.status).json({ success: false, code: err.code, message: err.message });
    return;
  }

  // Mongoose validation errors -> 400 with first readable message
  const anyErr = err as { name?: string; code?: number; errors?: Record<string, { message?: string }>; keyValue?: Record<string, unknown>; message?: string };
  if (anyErr?.name === 'ValidationError' && anyErr.errors) {
    const first = Object.values(anyErr.errors)[0];
    res.status(400).json({
      success: false,
      code: 'VALIDATION_ERROR',
      message: first?.message ?? 'Invalid input.',
    });
    return;
  }
  if (anyErr?.name === 'CastError') {
    res.status(400).json({ success: false, code: 'INVALID_ID', message: 'Invalid identifier.' });
    return;
  }
  if (anyErr?.code === 11000) {
    res.status(409).json({
      success: false,
      code: 'DUPLICATE_KEY',
      message: 'A record with that value already exists.',
    });
    return;
  }

  // Unknown error: log details server-side, send generic message to client.
  console.error('[error]', err);
  res.status(500).json({
    success: false,
    code: 'SERVER_ERROR',
    message: 'Something went wrong on our side. Please try again.',
  });
}
