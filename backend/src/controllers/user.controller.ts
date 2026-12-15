import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { User, Role } from '../models/User';
import { Project } from '../models/Project';
import { Task } from '../models/Task';
import { Workspace } from '../models/Workspace';
import { ApiError } from '../utils/ApiError';
import { asyncHandler } from '../utils/asyncHandler';
import { assert, isObjectId, sanitizeText, isEmail } from '../middleware/validate';
import { sendTeamInviteEmail } from '../services/email.service';
import { disconnectUserSockets } from '../sockets/realtime';

const SAFE_FIELDS = 'name email role title isVerified lastSeenAt createdAt';

/** GET /api/users — only members of the caller's company workspace. */
export const listUsers = asyncHandler(async (req: Request, res: Response) => {
  const users = await User.find({ workspaceId: req.user!.workspaceId }).select(SAFE_FIELDS).sort({ name: 1 }).lean();
  res.json({ success: true, data: users });
});

/** POST /api/users/invite — a company admin adds a person to this company only. */
export const inviteUser = asyncHandler(async (req: Request, res: Response) => {
  const name = sanitizeText(req.body?.name, 80);
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const role: Role = ['admin', 'manager', 'member'].includes(req.body?.role) ? req.body.role : 'member';

  assert(name.length >= 2, 'Please enter a valid name.');
  assert(isEmail(email), 'Please enter a valid email address.');

  // Emails are unique account-wide in this first version. Never reveal which other company owns an email.
  if (await User.exists({ email })) {
    throw new ApiError(409, 'EMAIL_IN_USE', 'This email already has a FlowForge account. A person can belong to one company workspace in this version.');
  }

  const workspace = await Workspace.findById(req.user!.workspaceId).select('name').lean();
  if (!workspace) throw new ApiError(404, 'WORKSPACE_NOT_FOUND', 'Company workspace not found.');

  const temporaryPassword = randomBytes(32).toString('hex');
  const user = await User.create({
    name,
    email,
    password: await bcrypt.hash(temporaryPassword, 10),
    workspaceId: req.user!.workspaceId,
    role,
    isVerified: false,
    title: sanitizeText(req.body?.title, 80),
  });

  const sent = await sendTeamInviteEmail(user.email, user.name, workspace.name, req.user!.name);
  res.status(201).json({
    success: true,
    message: sent
      ? `${name} was invited to ${workspace.name}. They should use “Forgot password” to set their password and verify their email.`
      : `${name} was added to ${workspace.name}. Email delivery is not configured; ask them to use “Forgot password” after email is configured.`,
    data: { id: user._id, name: user.name, email: user.email, role: user.role, isVerified: user.isVerified },
  });
});

/** PATCH /api/users/:id/role — admin can change roles inside their own workspace only. */
export const updateRole = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  assert(isObjectId(id), 'Invalid user id.');
  const role = req.body?.role;
  assert(['admin', 'manager', 'member'].includes(role), 'Role must be admin, manager or member.');

  if (id === req.user!.id && role !== 'admin') {
    throw new ApiError(400, 'VALIDATION_ERROR', 'You cannot demote yourself.');
  }

  const user = await User.findOne({ _id: id, workspaceId: req.user!.workspaceId });
  if (!user) throw new ApiError(404, 'NOT_FOUND', 'User not found in this company workspace.');
  const workspace = await Workspace.findById(req.user!.workspaceId).select('owner').lean();
  if (String(workspace?.owner) === id && role !== 'admin') {
    throw new ApiError(400, 'VALIDATION_ERROR', 'The original workspace owner must remain an admin.');
  }
  if (user.role === 'admin' && role !== 'admin') {
    const adminCount = await User.countDocuments({ workspaceId: req.user!.workspaceId, role: 'admin' });
    if (adminCount <= 1) throw new ApiError(400, 'LAST_ADMIN', 'A company workspace must have at least one admin.');
  }

  const roleChanged = user.role !== role;
  user.role = role;
  await user.save();
  if (roleChanged) disconnectUserSockets(id);
  const safeUser = await User.findById(user._id).select(SAFE_FIELDS).lean();
  res.json({ success: true, message: `${user.name} is now ${role}.`, data: safeUser });
});

/** DELETE /api/users/:id — remove a person from this company, not another tenant. */
export const deleteUser = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  assert(isObjectId(id), 'Invalid user id.');
  if (id === req.user!.id) throw new ApiError(400, 'VALIDATION_ERROR', 'You cannot remove your own account.');

  const user = await User.findOne({ _id: id, workspaceId: req.user!.workspaceId });
  if (!user) throw new ApiError(404, 'NOT_FOUND', 'User not found in this company workspace.');
  const workspace = await Workspace.findById(req.user!.workspaceId).select('owner').lean();
  if (String(workspace?.owner) === id) {
    throw new ApiError(400, 'WORKSPACE_OWNER', 'Transfer workspace ownership before removing the original owner.');
  }

  await Project.updateMany(
    { workspaceId: req.user!.workspaceId, members: id },
    { $pull: { members: id } }
  );
  // Preserve projects owned by this member by transferring them to the acting Admin.
  await Project.updateMany(
    { workspaceId: req.user!.workspaceId, owner: id },
    { $set: { owner: req.user!.id } }
  );
  await Task.updateMany(
    { workspaceId: req.user!.workspaceId, assignee: id },
    { $set: { assignee: null } }
  );
  await user.deleteOne();
  disconnectUserSockets(id);

  res.json({ success: true, message: `${user.name} was removed from this company workspace.` });
});

/** GET /api/users/:id — company-local profile and contribution stats. */
export const getUserProfile = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  assert(isObjectId(id), 'Invalid user id.');

  const user = await User.findOne({ _id: id, workspaceId: req.user!.workspaceId }).select(SAFE_FIELDS).lean();
  if (!user) throw new ApiError(404, 'NOT_FOUND', 'User not found in this company workspace.');

  const [projectCount, taskStats] = await Promise.all([
    Project.countDocuments({ workspaceId: req.user!.workspaceId, members: id }),
    Task.aggregate([
      { $match: { workspaceId: req.user!.workspaceId, assignee: user._id } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
  ]);

  const byStatus: Record<string, number> = { todo: 0, in_progress: 0, in_review: 0, completed: 0 };
  for (const row of taskStats) byStatus[row._id] = row.count;
  const totalTasks = Object.values(byStatus).reduce((a, b) => a + b, 0);

  res.json({ success: true, data: { user, stats: { projectCount, totalTasks, byStatus } } });
});

/** PATCH /api/users/me — update own profile (name, title). */
export const updateProfile = asyncHandler(async (req: Request, res: Response) => {
  const name = sanitizeText(req.body?.name, 80);
  const title = sanitizeText(req.body?.title, 80);
  const updates: Record<string, string> = {};
  if (name.length >= 2) updates.name = name;
  if (req.body?.title !== undefined) updates.title = title;
  if (Object.keys(updates).length === 0)
    throw new ApiError(400, 'VALIDATION_ERROR', 'Nothing to update. Provide a name or title.');

  const user = await User.findOneAndUpdate(
    { _id: req.user!.id, workspaceId: req.user!.workspaceId },
    updates,
    { new: true }
  ).select(SAFE_FIELDS);
  res.json({ success: true, message: 'Profile updated.', data: user });
});

/** POST /api/users/me/change-password — requires current password. */
export const changePassword = asyncHandler(async (req: Request, res: Response) => {
  const current = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const next = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

  assert(current.length > 0, 'Please enter your current password.');
  assert(next.length >= 8, 'New password must be at least 8 characters long.');

  const user = await User.findOne({ _id: req.user!.id, workspaceId: req.user!.workspaceId }).select('+password');
  if (!user) throw new ApiError(404, 'NOT_FOUND', 'User not found.');

  const ok = await bcrypt.compare(current, user.password);
  if (!ok) throw new ApiError(400, 'INVALID_PASSWORD', 'Your current password is incorrect.');

  user.password = await bcrypt.hash(next, 10);
  await user.save();

  res.json({ success: true, message: 'Password changed successfully.' });
});
