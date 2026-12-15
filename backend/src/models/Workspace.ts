import mongoose, { Schema, Types } from 'mongoose';

export interface IWorkspace {
  _id: Types.ObjectId;
  name: string;
  owner: Types.ObjectId;
  migrationKey?: string;
  createdAt: Date;
  updatedAt: Date;
}

const workspaceSchema = new Schema<IWorkspace>(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    migrationKey: { type: String, select: false },
  },
  { timestamps: true }
);

workspaceSchema.index({ name: 1, createdAt: -1 });
workspaceSchema.index({ migrationKey: 1 }, { unique: true, sparse: true });

export const Workspace = mongoose.model<IWorkspace>('Workspace', workspaceSchema);
