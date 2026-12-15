import { Router } from 'express';
import {
  listProjects, createProject, getProject, updateProject, deleteProject, addMember, removeMember,
} from '../controllers/project.controller';
import { requireAuth, requireRole } from '../middleware/auth';

const router = Router();
router.use(requireAuth);

/**
 * @openapi
 * /projects:
 *   get:
 *     tags: [Projects]
 *     summary: List projects visible to the user
 *     parameters:
 *       - { in: query, name: status, schema: { type: string, enum: [planning, active, on_hold, completed, archived] } }
 *       - { in: query, name: priority, schema: { type: string, enum: [low, medium, high, urgent] } }
 *       - { in: query, name: search, schema: { type: string } }
 *       - { in: query, name: sort, schema: { type: string, enum: [newest, oldest, deadline, name, priority] } }
 *     responses: { 200: { description: Projects with task stats } }
 *   post:
 *     tags: [Projects]
 *     summary: Create a project (admin or manager)
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name]
 *             properties:
 *               name: { type: string }
 *               description: { type: string }
 *               status: { type: string, enum: [planning, active, on_hold, completed, archived] }
 *               priority: { type: string, enum: [low, medium, high, urgent] }
 *               startDate: { type: string, format: date }
 *               dueDate: { type: string, format: date }
 *               tags: { type: array, items: { type: string } }
 *               members: { type: array, items: { type: string } }
 *     responses:
 *       201: { description: Created }
 *       403: { description: Manager or admin only }
 */
router.route('/').get(listProjects).post(requireRole('admin', 'manager'), createProject);

/**
 * @openapi
 * /projects/{id}:
 *   get:
 *     tags: [Projects]
 *     summary: Project details with stats, tasks and activity
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     responses:
 *       200: { description: Project details }
 *       403: { description: Not a member }
 *   patch:
 *     tags: [Projects]
 *     summary: Update a project (admin, owner, or manager member)
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     responses: { 200: { description: Updated } }
 *   delete:
 *     tags: [Projects]
 *     summary: Delete a project (admin or owner)
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     responses: { 200: { description: Deleted } }
 */
router.route('/:id').get(getProject).patch(updateProject).delete(deleteProject);

/**
 * @openapi
 * /projects/{id}/members:
 *   post:
 *     tags: [Projects]
 *     summary: Add a member to the project
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { type: object, required: [userId], properties: { userId: { type: string } } }
 *     responses: { 200: { description: Member added } }
 */
router.post('/:id/members', addMember);

/**
 * @openapi
 * /projects/{id}/members/{userId}:
 *   delete:
 *     tags: [Projects]
 *     summary: Remove a member from the project
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *       - { in: path, name: userId, required: true, schema: { type: string } }
 *     responses: { 200: { description: Member removed } }
 */
router.delete('/:id/members/:userId', removeMember);

export default router;
