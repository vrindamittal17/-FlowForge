import { Router } from 'express';
import { listNotifications, unreadCount, markRead, markAllRead } from '../controllers/notification.controller';
import { requireAuth } from '../middleware/auth';

const router = Router();
router.use(requireAuth);

/**
 * @openapi
 * /notifications:
 *   get:
 *     tags: [Notifications]
 *     summary: List my notifications + unread count
 *     responses: { 200: { description: Notifications } }
 */
router.get('/', listNotifications);

/**
 * @openapi
 * /notifications/unread-count:
 *   get:
 *     tags: [Notifications]
 *     summary: Unread notification count
 *     responses: { 200: { description: Count } }
 */
router.get('/unread-count', unreadCount);

/**
 * @openapi
 * /notifications/read-all:
 *   post:
 *     tags: [Notifications]
 *     summary: Mark all notifications read
 *     responses: { 200: { description: Done } }
 */
router.post('/read-all', markAllRead);

/**
 * @openapi
 * /notifications/{id}/read:
 *   patch:
 *     tags: [Notifications]
 *     summary: Mark one notification read
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     responses: { 200: { description: Done } }
 */
router.patch('/:id/read', markRead);

export default router;
