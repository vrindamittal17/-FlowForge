import { Request, Response } from 'express';
import { HydratedDocument, Types } from 'mongoose';
import { Project, IProject, ProjectStatus, Priority } from '../models/Project';
import { Activity } from '../models/Activity';
import { Notification } from '../models/Notification';
import { Task } from '../models/Task';
import { User } from '../models/User';
import { ApiError } from '../utils/ApiError';
import { asyncHandler } from '../utils/asyncHandler';
import { assert, isObjectId, sanitizeText } from '../middleware/validate';
import { logActivity } from '../services/activity.service';
import { notifyUser } from '../services/notification.service';
import { emitToProject, removeUserFromProjectRoom } from '../sockets/realtime';

const STATUSES: ProjectStatus[] = ['planning', 'active', 'on_hold', 'completed', 'archived'];
const PRIORITIES: Priority[] = ['low', 'medium', 'high', 'urgent'];

type ProjectDoc = HydratedDocument<IProject>;

/**
 * Loads a project and checks access.
 * - view: admin, or member/owner of the project
 * - manage: admin, or the project owner, or a manager who is a member
 */
async function getProjectAccess(req: Request, projectId: string): Promise<{ project: ProjectDoc; isMember: boolean; canManage: boolean }> {
  assert(isObjectId(projectId), 'Invalid project id.');
  const project = await Project.findOne({ _id: projectId, workspaceId: req.user!.workspaceId });
  if (!project) throw new ApiError(404, 'NOT_FOUND', 'Project not found.');

  const userId = req.user!.id;
  const isMember = project.members.some((m) => String(m) === userId);
  const isOwner = String(project.owner) === userId;
  const isAdmin = req.user!.role === 'admin';

  if (!isAdmin && !isMember && !isOwner) {
    throw new ApiError(403, 'FORBIDDEN', 'You do not have access to this project.');
  }
  const canManage = isAdmin || isOwner || (req.user!.role === 'manager' && isMember);
  return { project, isMember, canManage };
}

function parseDate(v: unknown): Date | null {
  if (v === null || v === '' || v === undefined) return null;
  const d = new Date(String(v));
  if (Number.isNaN(d.getTime())) throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid date value.');
  return d;
}

function parseTags(v: unknown): string[] {
  if (v === undefined) return [];
  if (!Array.isArray(v)) return [];
  return [...new Set(v.map((t) => sanitizeText(String(t), 30)).filter(Boolean))].slice(0, 10);
}

/** GET /api/projects — list projects visible to the user, with stats. Filters: status, priority, search, sort. */
export const listProjects = asyncHandler(async (req: Request, res: Response) => {
  const { status, priority, search, sort = 'newest', archived } = req.query as Record<string, string>;

  const filter: Record<string, unknown> = { workspaceId: new Types.ObjectId(req.user!.workspaceId) };
  if (req.user!.role !== 'admin') {
    filter.$or = [{ members: new Types.ObjectId(req.user!.id) }, { owner: new Types.ObjectId(req.user!.id) }];
  }
  if (status && STATUSES.includes(status as ProjectStatus)) filter.status = status;
  if (priority && PRIORITIES.includes(priority as Priority)) filter.priority = priority;
  if (search && search.trim()) {
    const rx = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$and = [...(Array.isArray(filter.$and) ? filter.$and : []), { $or: [{ name: rx }, { tags: rx }] }];
  }

  const sortMap: Record<string, Record<string, 1 | -1>> = {
    newest: { createdAt: -1 },
    oldest: { createdAt: 1 },
    deadline: { dueDate: 1 },
    name: { name: 1 },
    priority: { priority: 1 },
  };
  const sortBy = sortMap[sort] ?? sortMap.newest;

  const projects = await Project.find(filter)
    .sort(sortBy)
    .populate('owner', 'name email role')
    .populate('members', 'name email role title')
    .lean();

  const ids = projects.map((p) => p._id);
  const stats = await Task.aggregate([
    { $match: { workspaceId: new Types.ObjectId(req.user!.workspaceId), project: { $in: ids } } },
    {
      $group: {
        _id: '$project',
        total: { $sum: 1 },
        completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
        overdue: {
          $sum: {
            $cond: [
              { $and: [{ $ne: ['$status', 'completed'] }, { $ne: ['$dueDate', null] }, { $lt: ['$dueDate', new Date()] }] },
              1,
              0,
            ],
          },
        },
      },
    },
  ]);
  const statMap = new Map(stats.map((s) => [String(s._id), s]));

  const data = projects
    .filter((p) => (archived === 'true' ? p.status === 'archived' : archived === 'false' ? p.status !== 'archived' : true))
    .map((p) => {
      const s = statMap.get(String(p._id));
      const total = s?.total ?? 0;
      const completed = s?.completed ?? 0;
      return {
        ...p,
        stats: {
          total,
          completed,
          overdue: s?.overdue ?? 0,
          progress: total === 0 ? 0 : Math.round((completed / total) * 100),
        },
      };
    });

  res.json({ success: true, data });
});

/** POST /api/projects — admin or manager. */
export const createProject = asyncHandler(async (req: Request, res: Response) => {
  const name = sanitizeText(req.body?.name, 120);
  assert(name.length >= 2, 'Project name is required (at least 2 characters).');

  const status: ProjectStatus = STATUSES.includes(req.body?.status) ? req.body.status : 'planning';
  const priority: Priority = PRIORITIES.includes(req.body?.priority) ? req.body.priority : 'medium';

  const requestedMembers: unknown[] = Array.isArray(req.body?.members) ? req.body.members : [];
  assert(requestedMembers.every((member) => isObjectId(member)), 'Every project member id must be valid.');
  const memberIds = requestedMembers as string[];
  const uniqueMembers = [...new Set<string>([req.user!.id, ...memberIds])];
  const validUsers = await User.find({ _id: { $in: uniqueMembers }, workspaceId: req.user!.workspaceId }).select('_id').lean();
  if (validUsers.length !== uniqueMembers.length) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'All project members must belong to your company workspace.');
  }
  const validIds = validUsers.map((u) => String(u._id));

  const project = await Project.create({
    name,
    description: sanitizeText(req.body?.description, 2000),
    status,
    priority,
    startDate: parseDate(req.body?.startDate),
    dueDate: parseDate(req.body?.dueDate),
    tags: parseTags(req.body?.tags),
    owner: req.user!.id,
    workspaceId: req.user!.workspaceId,
    members: validIds,
  });

  await logActivity({
    actor: req.user!.id,
    workspaceId: req.user!.workspaceId,
    action: 'project.created',
    entityType: 'project',
    entityId: String(project._id),
    entityName: project.name,
    project: String(project._id),
  });
  emitToProject(String(project._id), 'project:created', { _id: project._id, name: project.name });

  const populated = await Project.findOne({ _id: project._id, workspaceId: req.user!.workspaceId })
    .populate('owner', 'name email role')
    .populate('members', 'name email role title');
  res.status(201).json({ success: true, message: 'Project created.', data: populated });
});

/** GET /api/projects/:id — project details with stats, members, tasks, activity. */
export const getProject = asyncHandler(async (req: Request, res: Response) => {
  const { project } = await getProjectAccess(req, req.params.id);

  const [populated, tasks, activity] = await Promise.all([
    Project.findOne({ _id: project._id, workspaceId: req.user!.workspaceId })
      .populate('owner', 'name email role title')
      .populate('members', 'name email role title')
      .lean(),
    Task.find({ workspaceId: req.user!.workspaceId, project: project._id })
      .populate('assignee', 'name email')
      .populate('createdBy', 'name email')
      .sort({ order: 1, createdAt: -1 })
      .lean(),
    Activity.find({ workspaceId: req.user!.workspaceId, project: project._id })
      .populate('actor', 'name email role')
      .sort({ createdAt: -1 })
      .limit(30)
      .lean(),
  ]);

  const now = new Date();
  const total = tasks.length;
  const completed = tasks.filter((t) => t.status === 'completed').length;
  const overdue = tasks.filter((t) => t.status !== 'completed' && t.dueDate && new Date(t.dueDate) < now).length;
  const byStatus = { todo: 0, in_progress: 0, in_review: 0, completed: 0 };
  for (const t of tasks) byStatus[t.status as keyof typeof byStatus]++;

  res.json({
    success: true,
    data: {
      project: populated,
      stats: { total, completed, overdue, pending: total - completed, progress: total === 0 ? 0 : Math.round((completed / total) * 100), byStatus },
      tasks,
      activity,
    },
  });
});

/** PATCH /api/projects/:id — admin, owner, or manager member. */
export const updateProject = asyncHandler(async (req: Request, res: Response) => {
  const { project, canManage } = await getProjectAccess(req, req.params.id);
  if (!canManage) throw new ApiError(403, 'FORBIDDEN', 'Only admins, project owners or managers can edit this project.');

  const updates: Record<string, unknown> = {};
  if (req.body?.name !== undefined) {
    const name = sanitizeText(req.body.name, 120);
    assert(name.length >= 2, 'Project name must be at least 2 characters.');
    updates.name = name;
  }
  if (req.body?.description !== undefined) updates.description = sanitizeText(req.body.description, 2000);
  if (req.body?.status !== undefined) {
    assert(STATUSES.includes(req.body.status), 'Invalid project status.');
    updates.status = req.body.status;
  }
  if (req.body?.priority !== undefined) {
    assert(PRIORITIES.includes(req.body.priority), 'Invalid priority.');
    updates.priority = req.body.priority;
  }
  if (req.body?.startDate !== undefined) updates.startDate = parseDate(req.body.startDate);
  if (req.body?.dueDate !== undefined) updates.dueDate = parseDate(req.body.dueDate);
  if (req.body?.tags !== undefined) updates.tags = parseTags(req.body.tags);

  if (Object.keys(updates).length === 0) throw new ApiError(400, 'VALIDATION_ERROR', 'Nothing to update.');

  const updated = await Project.findOneAndUpdate({ _id: project._id, workspaceId: req.user!.workspaceId }, updates, { new: true, runValidators: true })
    .populate('owner', 'name email role')
    .populate('members', 'name email role title');

  await logActivity({
    actor: req.user!.id,
    workspaceId: req.user!.workspaceId,
    action: 'project.updated',
    entityType: 'project',
    entityId: String(project._id),
    entityName: updated!.name,
    project: String(project._id),
    meta: { fields: Object.keys(updates) },
  });
  emitToProject(String(project._id), 'project:updated', { _id: project._id });

  res.json({ success: true, message: 'Project updated.', data: updated });
});

/** DELETE /api/projects/:id — admin or owner. Tasks removed by model hook. */
export const deleteProject = asyncHandler(async (req: Request, res: Response) => {
  const { project } = await getProjectAccess(req, req.params.id);
  const isOwner = String(project.owner) === req.user!.id;
  if (req.user!.role !== 'admin' && !isOwner) {
    throw new ApiError(403, 'FORBIDDEN', 'Only the project owner or an admin can delete this project.');
  }
  // Cascade: remove the project's tasks and project-scoped notifications first,
  // so no orphaned documents are left behind.
  await Promise.all([
    Task.deleteMany({ workspaceId: req.user!.workspaceId, project: project._id }),
    Notification.deleteMany({ workspaceId: req.user!.workspaceId, project: project._id }),
  ]);
  await project.deleteOne();
  emitToProject(String(project._id), 'project:deleted', { _id: String(project._id) });
  res.json({ success: true, message: `Project "${project.name}" deleted.` });
});

/** POST /api/projects/:id/members — add a member { userId }. */
export const addMember = asyncHandler(async (req: Request, res: Response) => {
  const { project, canManage } = await getProjectAccess(req, req.params.id);
  if (!canManage) throw new ApiError(403, 'FORBIDDEN', 'You do not have permission to manage this project\'s members.');

  const userId = req.body?.userId;
  assert(isObjectId(userId), 'Invalid user id.');
  if (project.members.some((m) => String(m) === userId)) {
    throw new ApiError(409, 'ALREADY_MEMBER', 'This user is already a member of the project.');
  }
  const user = await User.findOne({ _id: userId, workspaceId: req.user!.workspaceId });
  if (!user) throw new ApiError(404, 'NOT_FOUND', 'User not found.');

  project.members.push(user._id as Types.ObjectId);
  await project.save();

  await logActivity({
    actor: req.user!.id,
    workspaceId: req.user!.workspaceId,
    action: 'member.added',
    entityType: 'member',
    entityId: String(user._id),
    entityName: user.name,
    project: String(project._id),
  });
  emitToProject(String(project._id), 'project:updated', { _id: project._id });

  if (String(user._id) !== req.user!.id) {
    await notifyUser({
      user: String(user._id),
      workspaceId: req.user!.workspaceId,
      type: 'member_added',
      title: `Added to project "${project.name}"`,
      message: `${req.user!.name} added you to the project.`,
      project: String(project._id),
    });
  }

  const populated = await Project.findOne({ _id: project._id, workspaceId: req.user!.workspaceId }).populate('members', 'name email role title');
  res.json({ success: true, message: `${user.name} added to the project.`, data: populated!.members });
});

/** DELETE /api/projects/:id/members/:userId — remove a member. */
export const removeMember = asyncHandler(async (req: Request, res: Response) => {
  const { project, canManage } = await getProjectAccess(req, req.params.id);
  if (!canManage) throw new ApiError(403, 'FORBIDDEN', 'You do not have permission to manage this project\'s members.');

  const { userId } = req.params;
  assert(isObjectId(userId), 'Invalid user id.');
  if (String(project.owner) === userId) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'The project owner cannot be removed.');
  }
  if (!project.members.some((m) => String(m) === userId)) {
    throw new ApiError(404, 'NOT_FOUND', 'This user is not a member of the project.');
  }

  project.members = project.members.filter((m) => String(m) !== userId) as Types.ObjectId[];
  await project.save();
  removeUserFromProjectRoom(userId, String(project._id));
  await Task.updateMany({ workspaceId: req.user!.workspaceId, project: project._id, assignee: userId }, { $set: { assignee: null } });

  const user = await User.findOne({ _id: userId, workspaceId: req.user!.workspaceId }).select('name').lean();
  await logActivity({
    actor: req.user!.id,
    workspaceId: req.user!.workspaceId,
    action: 'member.removed',
    entityType: 'member',
    entityId: userId,
    entityName: user?.name ?? 'Unknown user',
    project: String(project._id),
  });
  emitToProject(String(project._id), 'project:updated', { _id: project._id });

  const populated = await Project.findOne({ _id: project._id, workspaceId: req.user!.workspaceId }).populate('members', 'name email role title');
  res.json({ success: true, message: `${user?.name ?? 'User'} removed from the project.`, data: populated!.members });
});
