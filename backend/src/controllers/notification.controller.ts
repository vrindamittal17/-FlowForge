import { Request, Response } from 'express';
import { Notification } from '../models/Notification';
import { asyncHandler } from '../utils/asyncHandler';
import { ApiError } from '../utils/ApiError';

/** GET /api/notifications — latest 50 for the current user + unread count. */
export const listNotifications = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const workspaceId = req.user!.workspaceId;
  const [notifications, unread] = await Promise.all([
    Notification.find({ workspaceId, user: userId }).sort({ createdAt: -1 }).limit(50).lean(),
    Notification.countDocuments({ workspaceId, user: userId, read: false }),
  ]);
  res.json({ success: true, data: { notifications, unread } });
});

/** GET /api/notifications/unread-count */
export const unreadCount = asyncHandler(async (req: Request, res: Response) => {
  const unread = await Notification.countDocuments({ workspaceId: req.user!.workspaceId, user: req.user!.id, read: false });
  res.json({ success: true, data: { unread } });
});

/** PATCH /api/notifications/:id/read */
export const markRead = asyncHandler(async (req: Request, res: Response) => {
  const n = await Notification.findOneAndUpdate(
    { _id: req.params.id, workspaceId: req.user!.workspaceId, user: req.user!.id },
    { read: true },
    { new: true }
  );
  if (!n) throw new ApiError(404, 'NOT_FOUND', 'Notification not found.');
  res.json({ success: true, data: n });
});

/** POST /api/notifications/read-all */
export const markAllRead = asyncHandler(async (req: Request, res: Response) => {
  await Notification.updateMany({ workspaceId: req.user!.workspaceId, user: req.user!.id, read: false }, { read: true });
  res.json({ success: true, message: 'All notifications marked as read.' });
});
