import { Router } from 'express';
import { getAnalytics } from '../controllers/analytics.controller';
import { requireAuth } from '../middleware/auth';

const router = Router();
router.use(requireAuth);

/**
 * @openapi
 * /analytics/overview:
 *   get:
 *     tags: [Analytics]
 *     summary: Project, task and team analytics from real aggregation queries
 *     responses: { 200: { description: Analytics data } }
 */
router.get('/overview', getAnalytics);

export default router;
