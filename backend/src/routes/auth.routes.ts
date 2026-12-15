import { Router } from 'express';
import {
  register, verifyEmail, resendVerification, login, me, forgotPassword, resetPassword,
} from '../controllers/auth.controller';
import { requireAuth } from '../middleware/auth';
import { authLimiter } from '../middleware/rateLimit';

const router = Router();

/**
 * @openapi
 * /auth/register:
 *   post:
 *     tags: [Auth]
 *     summary: Create a new company workspace and its first admin account
 *     description: |
 *       Each new signup creates a tenant-isolated company workspace; the first user is its workspace admin. Handles four email states:
 *       - new email -> 201 + verification code sent
 *       - unverified existing email (incl. null/expired code) -> 409 EMAIL_UNVERIFIED + fresh code sent (repairs stuck accounts)
 *       - verified email -> 409 EMAIL_IN_USE
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, companyName, email, password]
 *             properties:
 *               name: { type: string, example: Ravi Kumar }
 *               companyName: { type: string, example: Acme Studio }
 *               email: { type: string, example: ravi@example.com }
 *               password: { type: string, minLength: 8, example: StrongPass123 }
 *     responses:
 *       201: { description: Account created, verification code sent }
 *       400: { description: Validation error, content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } } }
 *       409: { description: EMAIL_IN_USE or EMAIL_UNVERIFIED (code resent), content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } } }
 */
router.post('/register', authLimiter, register);

/**
 * @openapi
 * /auth/verify:
 *   post:
 *     tags: [Auth]
 *     summary: Verify email with 6-digit code
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, code]
 *             properties:
 *               email: { type: string, example: ravi@example.com }
 *               code: { type: string, example: "123456" }
 *     responses:
 *       200: { description: Verified (or already verified) }
 *       400: { description: CODE_MISSING / CODE_EXPIRED / CODE_INVALID }
 */
router.post('/verify', authLimiter, verifyEmail);

/**
 * @openapi
 * /auth/resend-verification:
 *   post:
 *     tags: [Auth]
 *     summary: Resend verification code (also repairs stuck accounts with null/expired codes)
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email]
 *             properties:
 *               email: { type: string, example: ravi@example.com }
 *     responses:
 *       200: { description: Code resent (or email unknown - same response) }
 *       429: { description: COOLDOWN - wait one minute }
 */
router.post('/resend-verification', authLimiter, resendVerification);

/**
 * @openapi
 * /auth/login:
 *   post:
 *     tags: [Auth]
 *     summary: Login with email and password
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, password]
 *             properties:
 *               email: { type: string, example: ravi@example.com }
 *               password: { type: string, example: StrongPass123 }
 *     responses:
 *       200: { description: Returns JWT token and user }
 *       401: { description: INVALID_CREDENTIALS }
 *       403: { description: EMAIL_NOT_VERIFIED - fresh code resent }
 */
router.post('/login', authLimiter, login);

/**
 * @openapi
 * /auth/me:
 *   get:
 *     tags: [Auth]
 *     summary: Current authenticated user
 *     responses:
 *       200: { description: Current user }
 *       401: { description: Unauthorized }
 */
router.get('/me', requireAuth, me);

/**
 * @openapi
 * /auth/forgot-password:
 *   post:
 *     tags: [Auth]
 *     summary: Request password reset code
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email]
 *             properties:
 *               email: { type: string, example: ravi@example.com }
 *     responses:
 *       200: { description: Always 200 (no account enumeration) }
 */
router.post('/forgot-password', authLimiter, forgotPassword);

/**
 * @openapi
 * /auth/reset-password:
 *   post:
 *     tags: [Auth]
 *     summary: Reset password with emailed code
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, code, password]
 *             properties:
 *               email: { type: string }
 *               code: { type: string, example: "123456" }
 *               password: { type: string, minLength: 8 }
 *     responses:
 *       200: { description: Password reset }
 *       400: { description: CODE_INVALID / CODE_EXPIRED }
 */
router.post('/reset-password', authLimiter, resetPassword);

export default router;
