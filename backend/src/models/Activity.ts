import mongoose, { Schema, Types } from 'mongoose';

export interface IActivity {
  _id: Types.ObjectId;
  actor: Types.ObjectId;
  workspaceId: Types.ObjectId;
  action: string;
  entityType: 'project' | 'task' | 'member' | 'user';
  entityId: Types.ObjectId | null;
  entityName: string;
  project: Types.ObjectId | null;
  meta: Record<string, unknown>;
  createdAt: Date;
}

const activitySchema = new Schema<IActivity>(
  {
    actor: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    workspaceId: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
    action: { type: String, required: true },
    entityType: { type: String, enum: ['project', 'task', 'member', 'user'], required: true },
    entityId: { type: Schema.Types.ObjectId, default: null },
    entityName: { type: String, default: '' },
    project: { type: Schema.Types.ObjectId, ref: 'Project', default: null, index: true },
    meta: { type: Object, default: {} },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

activitySchema.index({ workspaceId: 1, createdAt: -1 });
activitySchema.index({ workspaceId: 1, project: 1, createdAt: -1 });

export const Activity = mongoose.model<IActivity>('Activity', activitySchema);
