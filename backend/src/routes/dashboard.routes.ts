import { Router } from 'express';
import { getDashboard, activityFeed } from '../controllers/dashboard.controller';
import { requireAuth } from '../middleware/auth';

const router = Router();
router.use(requireAuth);

/**
 * @openapi
 * /dashboard:
 *   get:
 *     tags: [Dashboard]
 *     summary: Dashboard summary cards, recent projects, my tasks, upcoming deadlines, activity
 *     responses: { 200: { description: Dashboard data } }
 */
router.get('/', getDashboard);

/**
 * @openapi
 * /dashboard/activity:
 *   get:
 *     tags: [Dashboard]
 *     summary: Recent activity feed
 *     parameters:
 *       - { in: query, name: limit, schema: { type: integer, default: 30 } }
 *     responses: { 200: { description: Activities } }
 */
router.get('/activity', activityFeed);

export default router;
