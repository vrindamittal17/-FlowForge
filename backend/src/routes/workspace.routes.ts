import { Router } from 'express';
import { getWorkspace, updateWorkspace } from '../controllers/workspace.controller';
import { requireAuth, requireRole } from '../middleware/auth';

const router = Router();
router.use(requireAuth);
router.get('/', getWorkspace);
router.patch('/', requireRole('admin'), updateWorkspace);
export default router;
