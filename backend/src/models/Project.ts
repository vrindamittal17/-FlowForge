import mongoose, { Schema, Types } from 'mongoose';

export type ProjectStatus = 'planning' | 'active' | 'on_hold' | 'completed' | 'archived';
export type Priority = 'low' | 'medium' | 'high' | 'urgent';

export interface IProject {
  _id: Types.ObjectId;
  name: string;
  description: string;
  status: ProjectStatus;
  priority: Priority;
  startDate: Date | null;
  dueDate: Date | null;
  tags: string[];
  owner: Types.ObjectId;
  workspaceId: Types.ObjectId;
  members: Types.ObjectId[];
  archived: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const projectSchema = new Schema<IProject>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, default: '', trim: true, maxlength: 2000 },
    status: {
      type: String,
      enum: ['planning', 'active', 'on_hold', 'completed', 'archived'],
      default: 'planning',
    },
    priority: { type: String, enum: ['low', 'medium', 'high', 'urgent'], default: 'medium' },
    startDate: { type: Date, default: null },
    dueDate: { type: Date, default: null },
    tags: { type: [String], default: [], validate: [(v: string[]) => v.length <= 10, 'Max 10 tags'] },
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    workspaceId: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
    members: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], default: [], index: true },
  },
  { timestamps: true }
);

projectSchema.index({ workspaceId: 1, status: 1, dueDate: 1 });
projectSchema.index({ workspaceId: 1, createdAt: -1 });
projectSchema.index({ name: 'text', description: 'text' });

export const Project = mongoose.model<IProject>('Project', projectSchema);
