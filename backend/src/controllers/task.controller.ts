import { Request, Response } from 'express';
import { HydratedDocument, Types } from 'mongoose';
import { Task, ITask, TaskStatus, TaskPriority } from '../models/Task';
import { Project, IProject } from '../models/Project';
import { User } from '../models/User';
import { ApiError } from '../utils/ApiError';
import { asyncHandler } from '../utils/asyncHandler';
import { assert, isObjectId, sanitizeText } from '../middleware/validate';
import { logActivity } from '../services/activity.service';
import { notifyUser } from '../services/notification.service';
import { emitToProject } from '../sockets/realtime';

const STATUSES: TaskStatus[] = ['todo', 'in_progress', 'in_review', 'completed'];
const PRIORITIES: TaskPriority[] = ['low', 'medium', 'high', 'urgent'];
const STATUS_LABEL: Record<TaskStatus, string> = {
  todo: 'To Do',
  in_progress: 'In Progress',
  in_review: 'In Review',
  completed: 'Completed',
};

type TaskDoc = HydratedDocument<ITask>;
type ProjectDoc = HydratedDocument<IProject>;

/** Membership check for project-scoped task access. */
async function getProjectForMember(req: Request, projectId: string): Promise<ProjectDoc> {
  assert(isObjectId(projectId), 'Invalid project id.');
  const project = await Project.findOne({ _id: projectId, workspaceId: req.user!.workspaceId });
  if (!project) throw new ApiError(404, 'NOT_FOUND', 'Project not found.');
  const userId = req.user!.id;
  const isMember = project.members.some((m) => String(m) === userId) || String(project.owner) === userId;
  if (req.user!.role !== 'admin' && !isMember) {
    throw new ApiError(403, 'FORBIDDEN', 'You do not have access to this project.');
  }
  return project;
}

/** Manager+ (or owner/admin) can create/edit/delete/assign tasks. Members can only move status on tasks assigned to them. */
function canManageTasks(req: Request, project: ProjectDoc): boolean {
  const userId = req.user!.id;
  return (
    req.user!.role === 'admin' ||
    String(project.owner) === userId ||
    (req.user!.role === 'manager' && project.members.some((m) => String(m) === userId))
  );
}

async function getTaskWithAccess(req: Request, taskId: string): Promise<{ task: TaskDoc; project: ProjectDoc; canManage: boolean }> {
  assert(isObjectId(taskId), 'Invalid task id.');
  const task = await Task.findOne({ _id: taskId, workspaceId: req.user!.workspaceId });
  if (!task) throw new ApiError(404, 'NOT_FOUND', 'Task not found.');
  const project = await getProjectForMember(req, String(task.project));
  return { task, project, canManage: canManageTasks(req, project) };
}

function parseDate(v: unknown): Date | null {
  if (v === null || v === '' || v === undefined) return null;
  const d = new Date(String(v));
  if (Number.isNaN(d.getTime())) throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid date value.');
  return d;
}

function parseLabels(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.map((t) => sanitizeText(String(t), 30)).filter(Boolean))].slice(0, 10);
}

/** Validates that an assignee is a project member (or null to unassign). */
async function validateAssignee(assignee: unknown, project: ProjectDoc, workspaceId: string): Promise<string | null> {
  if (assignee === null || assignee === undefined || assignee === '') return null;
  assert(isObjectId(assignee), 'Invalid assignee id.');
  const isMember =
    project.members.some((m) => String(m) === assignee) || String(project.owner) === assignee;
  if (!isMember) throw new ApiError(400, 'VALIDATION_ERROR', 'The assignee must be a member of this project.');
  const user = await User.exists({ _id: assignee, workspaceId });
  if (!user) throw new ApiError(400, 'VALIDATION_ERROR', 'The assignee must belong to this company workspace.');
  return String(assignee);
}

/**
 * GET /api/tasks — cross-project task list for the user.
 * Query: project, status, priority, assignee(me|userId), search, overdue=true, sort(created|due|priority|title)
 */
export const listTasks = asyncHandler(async (req: Request, res: Response) => {
  const { project, status, priority, assignee, search, overdue, sort = 'created' } = req.query as Record<string, string>;

  const filter: Record<string, unknown> = { workspaceId: new Types.ObjectId(req.user!.workspaceId) };

  if (project) {
    assert(isObjectId(project), 'Invalid project id.');
    await getProjectForMember(req, project);
    filter.project = new Types.ObjectId(project);
  } else if (req.user!.role !== 'admin') {
    // Restrict to tasks in projects the user belongs to.
    const myProjects = await Project.find({
      workspaceId: req.user!.workspaceId,
      $or: [{ members: req.user!.id }, { owner: req.user!.id }],
    })
      .select('_id')
      .lean();
    filter.project = { $in: myProjects.map((p) => p._id) };
  }

  if (status && STATUSES.includes(status as TaskStatus)) filter.status = status;
  if (priority && PRIORITIES.includes(priority as TaskPriority)) filter.priority = priority;
  if (assignee === 'me') filter.assignee = new Types.ObjectId(req.user!.id);
  else if (assignee && isObjectId(assignee)) filter.assignee = new Types.ObjectId(assignee);
  else if (assignee === 'unassigned') filter.assignee = null;
  if (search && search.trim()) {
    const rx = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.title = rx;
  }
  if (overdue === 'true') {
    filter.dueDate = { $ne: null, $lt: new Date() };
    filter.status = { $ne: 'completed' };
  }

  const sortMap: Record<string, Record<string, 1 | -1>> = {
    created: { createdAt: -1 },
    due: { dueDate: 1 },
    priority: { priority: -1 },
    title: { title: 1 },
  };

  const tasks = await Task.find(filter)
    .sort(sortMap[sort] ?? sortMap.created)
    .limit(500)
    .populate('assignee', 'name email')
    .populate('createdBy', 'name email')
    .populate('project', 'name status')
    .lean();

  res.json({ success: true, data: tasks });
});

/** POST /api/tasks — manager+ only. Body: { title, description, project, status, priority, labels, assignee, dueDate } */
export const createTask = asyncHandler(async (req: Request, res: Response) => {
  const title = sanitizeText(req.body?.title, 160);
  assert(title.length >= 2, 'Task title is required (at least 2 characters).');
  assert(isObjectId(req.body?.project), 'A valid project is required.');

  const project = await getProjectForMember(req, req.body.project);
  if (!canManageTasks(req, project)) {
    throw new ApiError(403, 'FORBIDDEN', 'Only admins, project owners or managers can create tasks.');
  }

  const status: TaskStatus = STATUSES.includes(req.body?.status) ? req.body.status : 'todo';
  const priority: TaskPriority = PRIORITIES.includes(req.body?.priority) ? req.body.priority : 'medium';
  const assignee = await validateAssignee(req.body?.assignee, project, req.user!.workspaceId);

  const lastTask = await Task.findOne({ workspaceId: req.user!.workspaceId, project: project._id, status }).sort({ order: -1 }).select('order').lean();

  const task = await Task.create({
    title,
    description: sanitizeText(req.body?.description, 2000),
    project: project._id,
    workspaceId: req.user!.workspaceId,
    status,
    priority,
    labels: parseLabels(req.body?.labels),
    assignee: assignee ? new Types.ObjectId(assignee) : null,
    createdBy: req.user!.id,
    dueDate: parseDate(req.body?.dueDate),
    completedAt: status === 'completed' ? new Date() : null,
    order: (lastTask?.order ?? 0) + 1,
  });

  await logActivity({
    actor: req.user!.id,
    workspaceId: req.user!.workspaceId,
    action: 'task.created',
    entityType: 'task',
    entityId: String(task._id),
    entityName: task.title,
    project: String(project._id),
    meta: { status, priority },
  });

  if (assignee && assignee !== req.user!.id) {
    await logActivity({
      actor: req.user!.id,
      workspaceId: req.user!.workspaceId,
      action: 'task.assigned',
      entityType: 'task',
      entityId: String(task._id),
      entityName: task.title,
      project: String(project._id),
    });
    await notifyUser({
      user: assignee,
      workspaceId: req.user!.workspaceId,
      type: 'task_assigned',
      title: `New task assigned: "${task.title}"`,
      message: `${req.user!.name} assigned you a task in "${project.name}".`,
      project: String(project._id),
      task: String(task._id),
    });
  }

  const populated = await Task.findOne({ _id: task._id, workspaceId: req.user!.workspaceId })
    .populate('assignee', 'name email')
    .populate('createdBy', 'name email')
    .populate('project', 'name status');
  emitToProject(String(project._id), 'task:created', populated!.toObject());

  res.status(201).json({ success: true, message: 'Task created.', data: populated });
});

/** GET /api/tasks/:id */
export const getTask = asyncHandler(async (req: Request, res: Response) => {
  const { task } = await getTaskWithAccess(req, req.params.id);
  const populated = await Task.findOne({ _id: task._id, workspaceId: req.user!.workspaceId })
    .populate('assignee', 'name email')
    .populate('createdBy', 'name email')
    .populate('project', 'name status owner members');
  res.json({ success: true, data: populated });
});

/**
 * PATCH /api/tasks/:id — partial update.
 * - manager+: any field
 * - member: only status, and only on tasks assigned to them
 */
export const updateTask = asyncHandler(async (req: Request, res: Response) => {
  const { task, project, canManage } = await getTaskWithAccess(req, req.params.id);
  const isAssignee = String(task.assignee) === req.user!.id;

  if (!canManage && !(isAssignee && req.body?.status !== undefined)) {
    throw new ApiError(403, 'FORBIDDEN', 'You can only update the status of tasks assigned to you.');
  }
  if (!canManage && req.body?.status === undefined) {
    throw new ApiError(403, 'FORBIDDEN', 'You can only update the status of tasks assigned to you.');
  }

  const updates: Record<string, unknown> = {};
  const allowedForMember = new Set(['status']);

  const setIf = (key: string, fn: () => unknown) => {
    if (req.body?.[key] === undefined) return;
    if (!canManage && !allowedForMember.has(key)) {
      throw new ApiError(403, 'FORBIDDEN', `You do not have permission to change "${key}".`);
    }
    updates[key] = fn();
  };

  setIf('title', () => {
    const v = sanitizeText(req.body.title, 160);
    assert(v.length >= 2, 'Task title must be at least 2 characters.');
    return v;
  });
  setIf('description', () => sanitizeText(req.body.description, 2000));
  setIf('status', () => {
    assert(STATUSES.includes(req.body.status), 'Invalid task status.');
    return req.body.status;
  });
  setIf('priority', () => {
    assert(PRIORITIES.includes(req.body.priority), 'Invalid priority.');
    return req.body.priority;
  });
  setIf('labels', () => parseLabels(req.body.labels));
  setIf('dueDate', () => parseDate(req.body.dueDate));
  setIf('order', () => Number(req.body.order) || 0);
  // assignee needs async validation, handled below
  if (req.body?.assignee !== undefined && canManage) {
    updates.assignee = await validateAssignee(req.body.assignee, project, req.user!.workspaceId);
  }

  if (Object.keys(updates).length === 0) throw new ApiError(400, 'VALIDATION_ERROR', 'Nothing to update.');
  if (updates.status === 'completed' && task.status !== 'completed') updates.completedAt = new Date();
  if (updates.status && updates.status !== 'completed') updates.completedAt = null;

  const oldStatus = task.status;
  const oldAssignee = task.assignee ? String(task.assignee) : null;

  const updated = await Task.findOneAndUpdate({ _id: task._id, workspaceId: req.user!.workspaceId }, updates, { new: true, runValidators: true })
    .populate('assignee', 'name email')
    .populate('createdBy', 'name email')
    .populate('project', 'name status');

  // ---- Activity + notifications ----
  if (updates.status && updates.status !== oldStatus) {
    await logActivity({
      actor: req.user!.id,
      workspaceId: req.user!.workspaceId,
      action: updates.status === 'completed' ? 'task.completed' : 'task.status_changed',
      entityType: 'task',
      entityId: String(task._id),
      entityName: updated!.title,
      project: String(project._id),
      meta: { from: oldStatus, to: updates.status, fromLabel: STATUS_LABEL[oldStatus], toLabel: STATUS_LABEL[updates.status as TaskStatus] },
    });
  }
  if (updates.assignee !== undefined && updates.assignee !== oldAssignee) {
    await logActivity({
      actor: req.user!.id,
      workspaceId: req.user!.workspaceId,
      action: updates.assignee ? 'task.assigned' : 'task.unassigned',
      entityType: 'task',
      entityId: String(task._id),
      entityName: updated!.title,
      project: String(project._id),
    });
    if (updates.assignee && updates.assignee !== req.user!.id) {
      await notifyUser({
        user: String(updates.assignee),
        workspaceId: req.user!.workspaceId,
        type: 'task_assigned',
        title: `Task assigned: "${updated!.title}"`,
        message: `${req.user!.name} assigned you this task in "${project.name}".`,
        project: String(project._id),
        task: String(task._id),
      });
    }
  }
  const otherFields = Object.keys(updates).filter((k) => !['status', 'assignee', 'order'].includes(k));
  if (otherFields.length > 0) {
    await logActivity({
      actor: req.user!.id,
      workspaceId: req.user!.workspaceId,
      action: 'task.updated',
      entityType: 'task',
      entityId: String(task._id),
      entityName: updated!.title,
      project: String(project._id),
      meta: { fields: otherFields },
    });
  }

  emitToProject(String(project._id), 'task:updated', updated!.toObject());
  res.json({ success: true, message: 'Task updated.', data: updated });
});

/** DELETE /api/tasks/:id — manager+ only. */
export const deleteTask = asyncHandler(async (req: Request, res: Response) => {
  const { task, project, canManage } = await getTaskWithAccess(req, req.params.id);
  if (!canManage) throw new ApiError(403, 'FORBIDDEN', 'Only admins, project owners or managers can delete tasks.');

  await task.deleteOne();
  await logActivity({
    actor: req.user!.id,
    workspaceId: req.user!.workspaceId,
    action: 'task.deleted',
    entityType: 'task',
    entityId: String(task._id),
    entityName: task.title,
    project: String(project._id),
  });
  emitToProject(String(project._id), 'task:deleted', { _id: task._id, project: String(project._id) });

  res.json({ success: true, message: 'Task deleted.' });
});
