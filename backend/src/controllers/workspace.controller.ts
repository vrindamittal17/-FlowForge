import { Request, Response } from 'express';
import { Workspace } from '../models/Workspace';
import { User } from '../models/User';
import { ApiError } from '../utils/ApiError';
import { asyncHandler } from '../utils/asyncHandler';
import { assert, sanitizeText } from '../middleware/validate';

/** GET /api/workspace — current company's workspace details. */
export const getWorkspace = asyncHandler(async (req: Request, res: Response) => {
  const workspace = await Workspace.findById(req.user!.workspaceId).select('name owner createdAt updatedAt').lean();
  if (!workspace) throw new ApiError(404, 'WORKSPACE_NOT_FOUND', 'Company workspace not found.');
  const memberCount = await User.countDocuments({ workspaceId: workspace._id });
  res.json({ success: true, data: { ...workspace, memberCount } });
});

/** PATCH /api/workspace — company admin can rename only their own workspace. */
export const updateWorkspace = asyncHandler(async (req: Request, res: Response) => {
  const name = sanitizeText(req.body?.name, 100);
  assert(name.length >= 2, 'Company name is required (at least 2 characters).');
  const workspace = await Workspace.findByIdAndUpdate(
    req.user!.workspaceId,
    { name },
    { new: true, runValidators: true }
  ).select('name owner createdAt updatedAt');
  if (!workspace) throw new ApiError(404, 'WORKSPACE_NOT_FOUND', 'Company workspace not found.');
  res.json({ success: true, message: 'Company name updated.', data: workspace });
});
