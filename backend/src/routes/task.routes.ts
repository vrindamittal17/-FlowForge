import { Router } from 'express';
import { listTasks, createTask, getTask, updateTask, deleteTask } from '../controllers/task.controller';
import { requireAuth } from '../middleware/auth';

const router = Router();
router.use(requireAuth);

/**
 * @openapi
 * /tasks:
 *   get:
 *     tags: [Tasks]
 *     summary: List tasks visible to the user
 *     parameters:
 *       - { in: query, name: project, schema: { type: string } }
 *       - { in: query, name: status, schema: { type: string, enum: [todo, in_progress, in_review, completed] } }
 *       - { in: query, name: priority, schema: { type: string, enum: [low, medium, high, urgent] } }
 *       - { in: query, name: assignee, schema: { type: string, description: "me, unassigned, or a user id" } }
 *       - { in: query, name: search, schema: { type: string } }
 *       - { in: query, name: overdue, schema: { type: string, enum: ["true"] } }
 *       - { in: query, name: sort, schema: { type: string, enum: [created, due, priority, title] } }
 *     responses: { 200: { description: Tasks } }
 *   post:
 *     tags: [Tasks]
 *     summary: Create a task (manager+ and project member)
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [title, project]
 *             properties:
 *               title: { type: string }
 *               description: { type: string }
 *               project: { type: string }
 *               status: { type: string, enum: [todo, in_progress, in_review, completed] }
 *               priority: { type: string, enum: [low, medium, high, urgent] }
 *               assignee: { type: string, nullable: true }
 *               dueDate: { type: string, format: date, nullable: true }
 *               labels: { type: array, items: { type: string } }
 *     responses:
 *       201: { description: Created }
 *       403: { description: Forbidden }
 */
router.route('/').get(listTasks).post(createTask);

/**
 * @openapi
 * /tasks/{id}:
 *   get:
 *     tags: [Tasks]
 *     summary: Task details
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     responses: { 200: { description: Task } }
 *   patch:
 *     tags: [Tasks]
 *     summary: "Update a task. Managers can change any field; members can change status only on tasks assigned to them."
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     responses: { 200: { description: Updated } }
 *   delete:
 *     tags: [Tasks]
 *     summary: Delete a task (manager+ only)
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     responses: { 200: { description: Deleted } }
 */
router.route('/:id').get(getTask).patch(updateTask).delete(deleteTask);

export default router;
