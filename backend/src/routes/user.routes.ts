import { Router } from 'express';
import {
  listUsers, inviteUser, updateRole, deleteUser, getUserProfile, updateProfile, changePassword,
} from '../controllers/user.controller';
import { requireAuth, requireRole } from '../middleware/auth';

const router = Router();
router.use(requireAuth);

/**
 * @openapi
 * /users:
 *   get:
 *     tags: [Users]
 *     summary: List workspace users
 *     responses: { 200: { description: User directory } }
 */
router.get('/', listUsers);

/**
 * @openapi
 * /users/invite:
 *   post:
 *     tags: [Users]
 *     summary: Add a user to the workspace (admin only)
 *     responses:
 *       201: { description: User created }
 *       403: { description: Forbidden }
 */
router.post('/invite', requireRole('admin'), inviteUser);

/**
 * @openapi
 * /users/me:
 *   patch:
 *     tags: [Users]
 *     summary: Update own profile (name, title)
 *     responses: { 200: { description: Updated } }
 */
router.patch('/me', updateProfile);

/**
 * @openapi
 * /users/me/change-password:
 *   post:
 *     tags: [Users]
 *     summary: Change own password (requires current password)
 *     responses:
 *       200: { description: Password changed }
 *       400: { description: INVALID_PASSWORD }
 */
router.post('/me/change-password', changePassword);

/**
 * @openapi
 * /users/{id}/role:
 *   patch:
 *     tags: [Users]
 *     summary: Change a user's role (admin only)
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     responses: { 200: { description: Role updated } }
 */
router.patch('/:id/role', requireRole('admin'), updateRole);

/**
 * @openapi
 * /users/{id}:
 *   delete:
 *     tags: [Users]
 *     summary: Remove a user from the workspace (admin only)
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     responses: { 200: { description: Removed } }
 */
router.delete('/:id', requireRole('admin'), deleteUser);

/**
 * @openapi
 * /users/{id}:
 *   get:
 *     tags: [Users]
 *     summary: User profile + contribution stats
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     responses: { 200: { description: Profile } }
 */
router.get('/:id', getUserProfile);

export default router;
