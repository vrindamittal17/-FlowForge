import { NextFunction, Request, Response } from 'express';
import { ApiError } from '../utils/ApiError';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OBJECT_ID_RE = /^[a-f\d]{24}$/i;

export const isEmail = (v: unknown): boolean => typeof v === 'string' && EMAIL_RE.test(v);
export const isObjectId = (v: unknown): boolean => typeof v === 'string' && OBJECT_ID_RE.test(v);

export function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new ApiError(400, 'VALIDATION_ERROR', message);
}

/** Strips HTML tags/angle brackets from user-provided text. Good enough for plain-text fields. */
export function sanitizeText(v: unknown, maxLen = 500): string {
  if (typeof v !== 'string') return '';
  return v
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/** Express middleware: ensures req.body exists and is a plain object. */
export function ensureBody(req: Request, _res: Response, next: NextFunction): void {
  if (req.body === undefined || req.body === null || typeof req.body !== 'object') {
    return next(new ApiError(400, 'VALIDATION_ERROR', 'Request body is required.'));
  }
  next();
}
