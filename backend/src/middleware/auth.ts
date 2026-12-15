import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { ApiError } from '../utils/ApiError';
import { User, Role } from '../models/User';

interface JwtPayload {
  sub: string;
  role: Role;
}

export function signToken(user: { _id: unknown; role: Role }): string {
  return jwt.sign({ sub: String(user._id), role: user.role }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn as jwt.SignOptions['expiresIn'],
  });
}

export function verifyToken(token: string): JwtPayload {
  return jwt.verify(token, env.jwtSecret) as JwtPayload;
}

/** Requires a valid JWT in `Authorization: Bearer <token>`. Loads fresh user from DB. */
export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const header = req.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) throw new ApiError(401, 'UNAUTHORIZED', 'You must be logged in to do that.');

    let payload: JwtPayload;
    try {
      payload = verifyToken(token);
    } catch {
      throw new ApiError(401, 'TOKEN_INVALID', 'Your session has expired. Please log in again.');
    }

    const user = await User.findById(payload.sub).populate('workspaceId', 'name');
    if (!user) throw new ApiError(401, 'UNAUTHORIZED', 'Account no longer exists.');
    if (!user.isVerified)
      throw new ApiError(403, 'EMAIL_NOT_VERIFIED', 'Please verify your email before continuing.');

    const workspace = user.workspaceId as unknown as { _id: unknown; name: string } | null;
    if (!workspace?._id) {
      throw new ApiError(403, 'WORKSPACE_REQUIRED', 'This account is not attached to a company workspace. Please register a new company workspace.');
    }

    req.user = {
      id: String(user._id),
      workspaceId: String(workspace._id),
      workspaceName: workspace.name,
      role: user.role,
      email: user.email,
      name: user.name,
    };
    next();
  } catch (err) {
    next(err);
  }
}

/** Role gate. Usage: requireRole('admin', 'manager') */
export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) return next(new ApiError(401, 'UNAUTHORIZED', 'You must be logged in.'));
    if (!roles.includes(req.user.role))
      return next(
        new ApiError(403, 'FORBIDDEN', 'Your role does not have permission to perform this action.')
      );
    next();
  };
}
