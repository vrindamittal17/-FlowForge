import { Request, Response } from 'express';
import { Types } from 'mongoose';
import { Project } from '../models/Project';
import { Task } from '../models/Task';
import { User } from '../models/User';
import { asyncHandler } from '../utils/asyncHandler';

const DAY = 24 * 60 * 60 * 1000;

/**
 * GET /api/analytics/overview
 * Project, task and team analytics computed with MongoDB aggregation.
 */
export const getAnalytics = asyncHandler(async (req: Request, res: Response) => {
  const userId = new Types.ObjectId(req.user!.id);
  const workspaceId = new Types.ObjectId(req.user!.workspaceId);
  const isAdmin = req.user!.role === 'admin';
  const now = new Date();

  const projectFilter = isAdmin
    ? { workspaceId }
    : { workspaceId, $or: [{ members: userId }, { owner: userId }] };
  const projects = await Project.find(projectFilter)
    .select('_id name status dueDate priority owner members')
    .lean();
  const projectIds = projects.map((p) => p._id);
  const match = { $match: { workspaceId, project: { $in: projectIds } } };

  const [byStatus, byPriority, byAssignee, trendRaw, overdueCount] = await Promise.all([
    Task.aggregate([match, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    Task.aggregate([match, { $group: { _id: '$priority', count: { $sum: 1 } } }]),
    Task.aggregate([
      match,
      { $match: { assignee: { $ne: null } } },
      {
        $group: {
          _id: '$assignee',
          total: { $sum: 1 },
          completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
          inProgress: { $sum: { $cond: [{ $eq: ['$status', 'in_progress'] }, 1, 0] } },
          overdue: {
            $sum: {
              $cond: [
                { $and: [{ $ne: ['$status', 'completed'] }, { $ne: ['$dueDate', null] }, { $lt: ['$dueDate', now] }] },
                1,
                0,
              ],
            },
          },
        },
      },
      {
        $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user' },
      },
      { $unwind: { path: '$user', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          _id: 0,
          userId: '$_id',
          name: { $ifNull: ['$user.name', 'Removed user'] },
          role: { $ifNull: ['$user.role', 'member'] },
          total: 1,
          completed: 1,
          inProgress: 1,
          overdue: 1,
        },
      },
      { $sort: { completed: -1, total: -1 } },
    ]),
    Task.aggregate([
      match,
      { $match: { completedAt: { $ne: null, $gte: new Date(now.getTime() - 29 * DAY) } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$completedAt' } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Task.countDocuments({
      workspaceId,
      project: { $in: projectIds },
      status: { $ne: 'completed' },
      dueDate: { $ne: null, $lt: now },
    }),
  ]);

  // ---- Normalise task analytics ----
  const statusCounts: Record<string, number> = { todo: 0, in_progress: 0, in_review: 0, completed: 0 };
  for (const r of byStatus) statusCounts[r._id] = r.count;
  const totalTasks = Object.values(statusCounts).reduce((a, b) => a + b, 0);

  const priorityCounts: Record<string, number> = { low: 0, medium: 0, high: 0, urgent: 0 };
  for (const r of byPriority) priorityCounts[r._id] = r.count;

  // ---- Completion trend: fill the last 30 days so the chart has no gaps ----
  const trendMap = new Map(trendRaw.map((r: { _id: string; count: number }) => [r._id, r.count]));
  const completionTrend: { date: string; completed: number }[] = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(now.getTime() - i * DAY);
    const key = d.toISOString().slice(0, 10);
    completionTrend.push({ date: key, completed: trendMap.get(key) ?? 0 });
  }

  // ---- Project analytics ----
  const projectStatusCounts: Record<string, number> = {};
  for (const p of projects) projectStatusCounts[p.status] = (projectStatusCounts[p.status] ?? 0) + 1;
  const overdueProjects = projects.filter((p) => p.status !== 'completed' && p.status !== 'archived' && p.dueDate && new Date(p.dueDate) < now).length;
  const activeish = projects.filter((p) => p.status !== 'archived').length;

  // ---- Per-project completion table ----
  const perProject = await Task.aggregate([
    match,
    {
      $group: {
        _id: '$project',
        total: { $sum: 1 },
        completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
        overdue: {
          $sum: {
            $cond: [
              { $and: [{ $ne: ['$status', 'completed'] }, { $ne: ['$dueDate', null] }, { $lt: ['$dueDate', now] }] },
              1,
              0,
            ],
          },
        },
      },
    },
    { $lookup: { from: 'projects', localField: '_id', foreignField: '_id', as: 'project' } },
    { $unwind: '$project' },
    {
      $project: {
        _id: 0,
        projectId: '$_id',
        name: '$project.name',
        status: '$project.status',
        total: 1,
        completed: 1,
        overdue: 1,
        progress: {
          $cond: [{ $gt: ['$total', 0] }, { $round: [{ $multiply: [{ $divide: ['$completed', '$total'] }, 100] }, 0] }, 0],
        },
      },
    },
    { $sort: { total: -1 } },
    { $limit: 12 },
  ]);

  const teamSize = isAdmin
    ? await User.countDocuments({ workspaceId })
    : await User.countDocuments({
        workspaceId,
        _id: { $in: [...new Set(projects.flatMap((p) => [...p.members.map(String), String(p.owner)]))] },
      });

  res.json({
    success: true,
    data: {
      projects: {
        total: projects.length,
        active: projectStatusCounts.active ?? 0,
        completed: projectStatusCounts.completed ?? 0,
        planning: projectStatusCounts.planning ?? 0,
        onHold: projectStatusCounts.on_hold ?? 0,
        archived: projectStatusCounts.archived ?? 0,
        overdue: overdueProjects,
        completionRate: activeish === 0 ? 0 : Math.round(((projectStatusCounts.completed ?? 0) / activeish) * 100),
        byStatus: projectStatusCounts,
      },
      tasks: {
        total: totalTasks,
        completed: statusCounts.completed,
        pending: totalTasks - statusCounts.completed,
        overdue: overdueCount,
        byStatus: statusCounts,
        byPriority: priorityCounts,
        completionTrend,
      },
      team: {
        size: teamSize,
        members: byAssignee,
      },
      perProject,
    },
  });
});
