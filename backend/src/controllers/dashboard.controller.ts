import { Request, Response } from 'express';
import { Types } from 'mongoose';
import { Project } from '../models/Project';
import { Task } from '../models/Task';
import { User } from '../models/User';
import { Activity } from '../models/Activity';
import { asyncHandler } from '../utils/asyncHandler';

const DAY = 24 * 60 * 60 * 1000;

/**
 * GET /api/dashboard
 * All stats come from MongoDB aggregations scoped to what the user can see.
 * Admin sees the whole workspace; everyone else sees their projects.
 */
export const getDashboard = asyncHandler(async (req: Request, res: Response) => {
  const userId = new Types.ObjectId(req.user!.id);
  const isAdmin = req.user!.role === 'admin';
  const workspaceId = new Types.ObjectId(req.user!.workspaceId);

  const projectScope = isAdmin
    ? { workspaceId }
    : { workspaceId, $or: [{ members: userId }, { owner: userId }] };
  const projects = await Project.find(projectScope).select('_id name status dueDate priority updatedAt').lean();
  const projectIds = projects.map((p) => p._id);
  const now = new Date();

  const [
    totalProjects,
    activeProjects,
    completedProjects,
    overdueProjects,
    taskAgg,
    overdueTasks,
    teamMembers,
    recentProjects,
    upcomingTasks,
    myTasks,
    taskDistribution,
    recentActivity,
  ] = await Promise.all([
    projects.length,
    projects.filter((p) => p.status === 'active').length,
    projects.filter((p) => p.status === 'completed').length,
    projects.filter((p) => p.status !== 'completed' && p.dueDate && new Date(p.dueDate) < now).length,
    Task.aggregate([
      { $match: { workspaceId, project: { $in: projectIds } } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    Task.countDocuments({
      workspaceId,
      project: { $in: projectIds },
      status: { $ne: 'completed' },
      dueDate: { $ne: null, $lt: now },
    }),
    isAdmin
      ? User.countDocuments({ workspaceId })
      : User.countDocuments({ workspaceId, _id: { $in: await memberIdsOf(projectIds, String(workspaceId)) } }),
    Project.find({ workspaceId, _id: { $in: projectIds } })
      .sort({ updatedAt: -1 })
      .limit(5)
      .populate('owner', 'name')
      .populate('members', 'name')
      .lean(),
    Task.find({
      workspaceId,
      project: { $in: projectIds },
      status: { $ne: 'completed' },
      dueDate: { $ne: null, $gte: now, $lte: new Date(now.getTime() + 7 * DAY) },
    })
      .sort({ dueDate: 1 })
      .limit(6)
      .populate('assignee', 'name')
      .populate('project', 'name')
      .lean(),
    Task.find({ workspaceId, assignee: userId, status: { $ne: 'completed' } })
      .sort({ dueDate: 1, priority: -1 })
      .limit(8)
      .populate('project', 'name')
      .lean(),
    Task.aggregate([
      { $match: { workspaceId, project: { $in: projectIds } } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    Activity.find(isAdmin ? { workspaceId } : { workspaceId, project: { $in: projectIds } })
      .sort({ createdAt: -1 })
      .limit(12)
      .populate('actor', 'name role')
      .populate('project', 'name')
      .lean(),
  ]);

  const byStatus: Record<string, number> = { todo: 0, in_progress: 0, in_review: 0, completed: 0 };
  for (const row of taskAgg) byStatus[row._id] = row.count;
  const totalTasks = Object.values(byStatus).reduce((a, b) => a + b, 0);
  const completedTasks = byStatus.completed;
  const pendingTasks = totalTasks - completedTasks;

  // Project progress for the cards/chart (first 6 projects)
  const progressRows = await Task.aggregate([
    { $match: { workspaceId, project: { $in: projectIds } } },
    {
      $group: {
        _id: '$project',
        total: { $sum: 1 },
        completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
      },
    },
  ]);
  const progressMap = new Map(progressRows.map((r) => [String(r._id), r]));
  const projectProgress = projects.slice(0, 6).map((p) => {
    const r = progressMap.get(String(p._id));
    return {
      _id: p._id,
      name: p.name,
      status: p.status,
      progress: r && r.total > 0 ? Math.round((r.completed / r.total) * 100) : 0,
      tasks: r?.total ?? 0,
    };
  });

  res.json({
    success: true,
    data: {
      summary: {
        totalProjects,
        activeProjects,
        completedProjects,
        overdueProjects,
        totalTasks,
        completedTasks,
        pendingTasks,
        overdueTasks,
        teamMembers,
        completionRate: totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100),
      },
      taskDistribution: taskDistribution.map((r) => ({ status: r._id, count: r.count })),
      recentProjects,
      upcomingTasks,
      myTasks,
      projectProgress,
      recentActivity,
    },
  });
});

async function memberIdsOf(projectIds: unknown[], workspaceId: string): Promise<Types.ObjectId[]> {
  const rows = await Project.find({ workspaceId, _id: { $in: projectIds } }).select('members owner').lean();
  const set = new Set<string>();
  for (const r of rows) {
    for (const m of r.members ?? []) set.add(String(m));
    if (r.owner) set.add(String(r.owner));
  }
  return [...set].map((id) => new Types.ObjectId(id));
}

/**
 * GET /api/dashboard/activity?limit=30 — recent activity feed for the user.
 */
export const activityFeed = asyncHandler(async (req: Request, res: Response) => {
  const limit = Math.min(Number(req.query.limit) || 30, 100);
  const userId = new Types.ObjectId(req.user!.id);
  const isAdmin = req.user!.role === 'admin';

  let filter: Record<string, unknown> = { workspaceId: req.user!.workspaceId };
  if (!isAdmin) {
    const projects = await Project.find({ workspaceId: req.user!.workspaceId, $or: [{ members: userId }, { owner: userId }] }).select('_id').lean();
    filter = { workspaceId: req.user!.workspaceId, project: { $in: projects.map((p) => p._id) } };
  }

  const activities = await Activity.find(filter)
    .sort({ createdAt: -1 })
    .limit(limit)
    .populate('actor', 'name role')
    .populate('project', 'name')
    .lean();

  res.json({ success: true, data: activities });
});
