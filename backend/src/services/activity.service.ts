import { Activity } from '../models/Activity';
import { emitToProject } from '../sockets/realtime';

interface LogArgs {
  actor: string;
  workspaceId: string;
  action: string;
  entityType: 'project' | 'task' | 'member' | 'user';
  entityId?: string | null;
  entityName?: string;
  project?: string | null;
  meta?: Record<string, unknown>;
}

/** Records an activity entry and broadcasts it to the project room in real time. */
export async function logActivity(args: LogArgs): Promise<void> {
  try {
    const doc = await Activity.create({
      actor: args.actor,
      workspaceId: args.workspaceId,
      action: args.action,
      entityType: args.entityType,
      entityId: args.entityId ?? null,
      entityName: args.entityName ?? '',
      project: args.project ?? null,
      meta: args.meta ?? {},
    });
    const populated = await doc.populate('actor', 'name email role');
    if (args.project) {
      emitToProject(String(args.project), 'activity:new', populated.toObject());
    }
  } catch (err) {
    // Activity logging must never break the main request.
    console.error('[activity] failed to log:', (err as Error).message);
  }
}
