import { Notification } from '../models/Notification';
import { emitToUser } from '../sockets/realtime';

interface NotifyArgs {
  user: string;
  workspaceId: string;
  type: string;
  title: string;
  message?: string;
  project?: string | null;
  task?: string | null;
}

/** Creates an in-app notification and pushes it to the user's room in real time. */
export async function notifyUser(args: NotifyArgs): Promise<void> {
  try {
    const doc = await Notification.create({
      user: args.user,
      workspaceId: args.workspaceId,
      type: args.type,
      title: args.title,
      message: args.message ?? '',
      project: args.project ?? null,
      task: args.task ?? null,
    });
    emitToUser(args.user, 'notification:new', doc.toObject());
  } catch (err) {
    console.error('[notification] failed:', (err as Error).message);
  }
}
