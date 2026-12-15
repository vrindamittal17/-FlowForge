import mongoose, { Schema, Types } from 'mongoose';

export type Role = 'admin' | 'manager' | 'member';

export interface IUser {
  _id: Types.ObjectId;
  name: string;
  email: string;
  password: string;
  role: Role;
  workspaceId: Types.ObjectId;
  title?: string;
  isVerified: boolean;
  verificationCode: string | null;
  verificationCodeExpiry: Date | null;
  lastVerificationSentAt: Date | null;
  resetPasswordCode: string | null;
  resetPasswordExpiry: Date | null;
  lastSeenAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    password: { type: String, required: true, select: false },
    role: { type: String, enum: ['admin', 'manager', 'member'], default: 'member' },
    workspaceId: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
    title: { type: String, trim: true, maxlength: 80, default: '' },
    isVerified: { type: Boolean, default: false },
    verificationCode: { type: String, default: null },
    verificationCodeExpiry: { type: Date, default: null },
    lastVerificationSentAt: { type: Date, default: null },
    resetPasswordCode: { type: String, default: null },
    resetPasswordExpiry: { type: Date, default: null },
    lastSeenAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export const User = mongoose.model<IUser>('User', userSchema);
