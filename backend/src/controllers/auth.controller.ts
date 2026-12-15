import { Request, Response } from 'express';
import { HydratedDocument, Types } from 'mongoose';
import bcrypt from 'bcryptjs';
import { User, IUser } from '../models/User';
import { Workspace } from '../models/Workspace';
import { ApiError } from '../utils/ApiError';
import { asyncHandler } from '../utils/asyncHandler';
import { assert, isEmail, sanitizeText } from '../middleware/validate';
import { signToken } from '../middleware/auth';
import { generateVerificationCode, hashCode, codeExpiry } from '../utils/verificationCode';
import { sendVerificationEmail, sendPasswordResetEmail } from '../services/email.service';
import { env } from '../config/env';

const PASSWORD_MIN = 8;

/**
 * Re-issues a fresh verification code on the user document and emails it.
 * Used by both `register` (existing unverified account) and `resendVerification`.
 * This is what repairs "stuck" accounts whose code/expiry are null.
 */
async function issueAndSendCode(user: HydratedDocument<IUser>): Promise<string> {
  const code = generateVerificationCode();
  user.verificationCode = hashCode(code);
  user.verificationCodeExpiry = codeExpiry();
  user.lastVerificationSentAt = new Date();
  await user.save();

  if (env.devAutoVerify && !env.isProd) {
    // Dev convenience: explicitly bypass verification in local development only.
    user.isVerified = true;
    user.verificationCode = null;
    user.verificationCodeExpiry = null;
    await user.save();
    console.log(`[auth:dev] auto-verified ${user.email} (code was ${code})`);
    return code;
  }
  const sent = await sendVerificationEmail(user.email, user.name, code);
  // Dev-only safety net: if email delivery is not configured or fails, show the 6-digit
  // code in the backend console so a developer can still verify the account.
  if (!sent && !env.isProd) {
    console.log(`[auth:dev] verification code for ${user.email}: ${code}`);
  }
  return code;
}

/**
 * POST /api/auth/register
 *
 * Four email states:
 *  1. New email              -> 201, create user, send code
 *  3. Unverified (any code state, incl. null/expired) -> 409 EMAIL_UNVERIFIED, re-issue code + email
 *  2. Verified               -> 409 EMAIL_IN_USE ("log in")
 * Never deletes users, never bypasses verification.
 */
export const register = asyncHandler(async (req: Request, res: Response) => {
  const name = sanitizeText(req.body?.name, 80);
  const companyName = sanitizeText(req.body?.companyName, 100);
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  // ---- 1. Validation (400 only for malformed input) ----
  assert(name.length >= 2, 'Please enter your name (at least 2 characters).');
  assert(companyName.length >= 2, 'Please enter a company or workspace name (at least 2 characters).');
  assert(email.length > 0, 'Email is required.');
  assert(isEmail(email), 'Please enter a valid email address.');
  assert(password.length >= PASSWORD_MIN, `Password must be at least ${PASSWORD_MIN} characters long.`);
  assert(password.length <= 128, 'Password is too long.');

  // ---- 2. Existing account? Handle every state ----
  const existing = await User.findOne({ email }).select('+password');
  if (existing) {
    if (existing.isVerified) {
      throw new ApiError(
        409,
        'EMAIL_IN_USE',
        'This email is already registered. Please log in instead.'
      );
    }
    // Unverified — healthy or "stuck" (null/expired code). Repair path: new code + email.
    await issueAndSendCode(existing);
    throw new ApiError(
      409,
      'EMAIL_UNVERIFIED',
      'This email is registered but not verified yet. We have sent you a fresh verification code — check your inbox.'
    );
  }

  // ---- 3. Company self-onboarding ----
  // Every public signup creates an isolated company workspace; its first user is
  // that company's admin. There is no shared/global admin across customer companies.
  const hashed = await bcrypt.hash(password, 10);
  const code = generateVerificationCode();
  const userId = new Types.ObjectId();
  const workspace = await Workspace.create({ name: companyName, owner: userId });
  const user = await User.create({
    _id: userId,
    name,
    email,
    password: hashed,
    workspaceId: workspace._id,
    role: 'admin',
    isVerified: false,
    verificationCode: hashCode(code),
    verificationCodeExpiry: codeExpiry(),
    lastVerificationSentAt: new Date(),
  }).catch(async (err) => {
    await Workspace.deleteOne({ _id: workspace._id });
    throw err;
  });

  if (env.devAutoVerify && !env.isProd) {
    user.isVerified = true;
    user.verificationCode = null;
    user.verificationCodeExpiry = null;
    await user.save();
    console.log(`[auth:dev] auto-verified new user ${user.email} (code was ${code})`);
  } else {
    const sent = await sendVerificationEmail(user.email, user.name, code);
    if (sent) {
      console.log(`[auth] verification email sent to ${user.email}`);
    } else if (!env.isProd) {
      // Dev fallback so local testing never gets blocked by email configuration.
      console.log(`[auth:dev] verification code for ${user.email}: ${code}`);
    } else {
      console.warn('[auth] verification email was not delivered (email provider rejected or not configured). Check the [email] error above.');
    }
  }

  res.status(201).json({
    success: true,
    code: env.devAutoVerify && !env.isProd ? 'REGISTERED_AUTO_VERIFIED' : 'REGISTERED_NEEDS_VERIFICATION',
    message: env.devAutoVerify && !env.isProd
      ? 'Account created and verified (development mode). You can log in now.'
      : 'Account created. Please check your email for the 6-digit verification code.',
    data: { email: user.email, workspaceName: workspace.name, role: user.role },
  });
});

/**
 * POST /api/auth/verify   { email, code }
 * Handles: already verified, code missing (stuck account), expired, incorrect.
 */
export const verifyEmail = asyncHandler(async (req: Request, res: Response) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : String(req.body?.code ?? '').trim();

  assert(email.length > 0 && isEmail(email), 'Please enter a valid email address.');
  assert(/^\d{6}$/.test(code), 'The verification code is a 6-digit number.');

  const user = await User.findOne({ email });
  if (!user) throw new ApiError(404, 'NOT_FOUND', 'No account found for this email.');

  if (user.isVerified) {
    res.json({ success: true, code: 'ALREADY_VERIFIED', message: 'Email is already verified. You can log in.' });
    return;
  }

  if (!user.verificationCode || !user.verificationCodeExpiry) {
    throw new ApiError(400, 'CODE_MISSING', 'No active verification code. Please request a new code.');
  }
  if (user.verificationCodeExpiry.getTime() < Date.now()) {
    throw new ApiError(400, 'CODE_EXPIRED', 'This code has expired. Please request a new code.');
  }
  if (user.verificationCode !== hashCode(code)) {
    throw new ApiError(400, 'CODE_INVALID', 'Incorrect verification code. Please check and try again.');
  }

  user.isVerified = true;
  user.verificationCode = null;
  user.verificationCodeExpiry = null;
  await user.save();

  res.json({ success: true, code: 'VERIFIED', message: 'Email verified successfully. You can now log in.' });
});

/**
 * POST /api/auth/resend-verification   { email }
 * Always answers 200 for unknown emails (no account enumeration).
 * Repairs null/expired codes. 60-second cooldown per account.
 */
export const resendVerification = asyncHandler(async (req: Request, res: Response) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  assert(email.length > 0 && isEmail(email), 'Please enter a valid email address.');

  const user = await User.findOne({ email });

  if (!user) {
    res.json({ success: true, message: 'If that email is registered, a new code has been sent.' });
    return;
  }
  if (user.isVerified) {
    throw new ApiError(400, 'ALREADY_VERIFIED', 'This account is already verified. You can log in.');
  }
  if (user.lastVerificationSentAt && Date.now() - user.lastVerificationSentAt.getTime() < 60_000) {
    throw new ApiError(429, 'COOLDOWN', 'Please wait a minute before requesting another code.');
  }

  await issueAndSendCode(user);
  res.json({ success: true, code: 'CODE_RESENT', message: 'A new verification code has been sent to your email.' });
});

/**
 * POST /api/auth/login   { email, password }
 * Unverified users get 403 EMAIL_NOT_VERIFIED + a fresh code is re-sent so they are never stuck.
 */
export const login = asyncHandler(async (req: Request, res: Response) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  assert(email.length > 0 && isEmail(email), 'Please enter a valid email address.');
  assert(password.length > 0, 'Password is required.');

  const user = await User.findOne({ email }).select('+password');
  // Same generic message for unknown email and wrong password (no account enumeration).
  if (!user) throw new ApiError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password.');

  const ok = await bcrypt.compare(password, user.password);
  if (!ok) throw new ApiError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password.');

  if (!user.isVerified) {
    // Give the unverified user a fresh code so they are never stuck (incl. null/expired codes).
    // Respect the 60s cooldown so repeated login attempts don't spam their inbox.
    const canResend =
      !user.lastVerificationSentAt || Date.now() - user.lastVerificationSentAt.getTime() >= 60_000;
    if (canResend) await issueAndSendCode(user);
    throw new ApiError(
      403,
      'EMAIL_NOT_VERIFIED',
      canResend
        ? 'Your email is not verified yet. We have resent your verification code — check your inbox.'
        : 'Your email is not verified yet. Please use the code from your most recent email.'
    );
  }

  const workspace = user.workspaceId ? await Workspace.findById(user.workspaceId).select('name') : null;
  if (!workspace) throw new ApiError(403, 'WORKSPACE_REQUIRED', 'This account is not attached to a company workspace.');

  user.lastSeenAt = new Date();
  await user.save();

  const token = signToken(user);
  res.json({
    success: true,
    message: 'Logged in successfully.',
    data: {
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        title: user.title,
        workspaceId: String(workspace._id),
        workspaceName: workspace.name,
      },
    },
  });
});

/** GET /api/auth/me — current user from token. */
export const me = asyncHandler(async (req: Request, res: Response) => {
  const user = await User.findById(req.user!.id)
    .select('-password -verificationCode -verificationCodeExpiry -resetPasswordCode -resetPasswordExpiry')
    .populate('workspaceId', 'name');
  if (!user) throw new ApiError(404, 'NOT_FOUND', 'User not found.');
  const workspace = user.workspaceId as unknown as { _id: unknown; name: string } | null;
  res.json({
    success: true,
    data: {
      ...user.toObject(),
      workspaceId: workspace?._id ? String(workspace._id) : null,
      workspaceName: workspace?.name ?? '',
    },
  });
});

/**
 * POST /api/auth/forgot-password   { email }
 * Always 200 for unknown emails. Sends 6-digit reset code (15 min expiry).
 */
export const forgotPassword = asyncHandler(async (req: Request, res: Response) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  assert(email.length > 0 && isEmail(email), 'Please enter a valid email address.');

  const user = await User.findOne({ email });
  if (user) {
    const code = generateVerificationCode();
    user.resetPasswordCode = hashCode(code);
    user.resetPasswordExpiry = codeExpiry();
    await user.save();
    await sendPasswordResetEmail(user.email, user.name, code);
  }
  res.json({ success: true, message: 'If that email is registered, a password reset code has been sent.' });
});

/**
 * POST /api/auth/reset-password   { email, code, password }
 */
export const resetPassword = asyncHandler(async (req: Request, res: Response) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const code = String(req.body?.code ?? '').trim();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  assert(email.length > 0 && isEmail(email), 'Please enter a valid email address.');
  assert(/^\d{6}$/.test(code), 'The reset code is a 6-digit number.');
  assert(password.length >= PASSWORD_MIN, `Password must be at least ${PASSWORD_MIN} characters long.`);

  const user = await User.findOne({ email });
  if (!user || !user.resetPasswordCode || !user.resetPasswordExpiry) {
    throw new ApiError(400, 'CODE_INVALID', 'Invalid or expired reset code.');
  }
  if (user.resetPasswordExpiry.getTime() < Date.now()) {
    throw new ApiError(400, 'CODE_EXPIRED', 'This reset code has expired. Please request a new one.');
  }
  if (user.resetPasswordCode !== hashCode(code)) {
    throw new ApiError(400, 'CODE_INVALID', 'Invalid or expired reset code.');
  }

  user.password = await bcrypt.hash(password, 10);
  // A valid reset code proves access to this email; this also completes invited-member onboarding.
  user.isVerified = true;
  user.verificationCode = null;
  user.verificationCodeExpiry = null;
  user.resetPasswordCode = null;
  user.resetPasswordExpiry = null;
  await user.save();

  res.json({ success: true, message: 'Password reset successfully. You can now log in with your new password.' });
});
