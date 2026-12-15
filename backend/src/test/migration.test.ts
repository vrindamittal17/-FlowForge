import mongoose, { Types } from 'mongoose';
import type { Db } from 'mongodb';
import { beforeEach } from 'vitest';
import { migrateLegacyWorkspace } from '../migrations/legacyWorkspace';

let db: Db;
beforeEach(() => {
  db = mongoose.connection.db!;
});
const migrationOptions = { ownerEmail: 'legacy-admin@example.com', expectedDbName: 'flowforge_test' };

describe('non-destructive legacy workspace migration', () => {
  it('attaches existing records to one workspace without deleting them', async () => {
    const ownerId = new Types.ObjectId();
    const projectId = new Types.ObjectId();
    const taskId = new Types.ObjectId();
    const activityId = new Types.ObjectId();
    const notificationId = new Types.ObjectId();

    await db.collection('users').insertOne({ _id: ownerId, name: 'Legacy Admin', email: migrationOptions.ownerEmail, role: 'manager' });
    await db.collection('projects').insertOne({ _id: projectId, name: 'Existing project', owner: ownerId, members: [ownerId] });
    await db.collection('tasks').insertOne({ _id: taskId, title: 'Existing task', project: projectId, createdBy: ownerId });
    await db.collection('activities').insertOne({ _id: activityId, actor: ownerId, action: 'existing.activity' });
    await db.collection('notifications').insertOne({ _id: notificationId, user: ownerId, type: 'existing.notification' });

    const result = await migrateLegacyWorkspace(db, { ...migrationOptions, apply: true });
    expect(result.applied).toBe(true);
    expect(result.workspaceId).toMatch(/^[a-f\d]{24}$/i);

    const workspaceId = new Types.ObjectId(result.workspaceId!);
    const workspace = await db.collection('workspaces').findOne({ _id: workspaceId });
    expect(workspace?.name).toBe('Legacy FlowForge Workspace');
    expect(await db.collection('users').countDocuments({})).toBe(1);
    expect(await db.collection('projects').countDocuments({ _id: projectId, name: 'Existing project', workspaceId })).toBe(1);
    expect(await db.collection('tasks').countDocuments({ _id: taskId, title: 'Existing task', workspaceId })).toBe(1);
    expect(await db.collection('activities').countDocuments({ _id: activityId, workspaceId })).toBe(1);
    expect(await db.collection('notifications').countDocuments({ _id: notificationId, workspaceId })).toBe(1);
    expect(await db.collection('users').countDocuments({ _id: ownerId, workspaceId, role: 'admin' })).toBe(1);

    const rerun = await migrateLegacyWorkspace(db, { ...migrationOptions, apply: true });
    expect(rerun.applied).toBe(true);
    expect(rerun.resumed).toBe(true);
    expect(await db.collection('workspaces').countDocuments({ migrationKey: 'legacy-single-workspace-v1' })).toBe(1);
  });

  it('dry run does not create or alter records', async () => {
    const ownerId = new Types.ObjectId();
    await db.collection('users').insertOne({ _id: ownerId, email: migrationOptions.ownerEmail, role: 'manager' });

    const result = await migrateLegacyWorkspace(db, { ...migrationOptions, apply: false });
    expect(result.applied).toBe(false);
    expect(result.counts.users.pending).toBe(1);
    expect(await db.collection('workspaces').countDocuments({})).toBe(0);
    expect(await db.collection('users').countDocuments({ _id: ownerId, workspaceId: { $exists: false } })).toBe(1);
  });

  it('refuses to guess when an unmarked database already contains workspace records', async () => {
    const ownerId = new Types.ObjectId();
    await db.collection('users').insertOne({ _id: ownerId, email: migrationOptions.ownerEmail, role: 'admin' });
    await db.collection('workspaces').insertOne({ _id: new Types.ObjectId(), name: 'Existing tenant', owner: ownerId });

    await expect(migrateLegacyWorkspace(db, { ...migrationOptions, apply: true })).rejects.toThrow(/no legacy-migration marker/i);
    expect(await db.collection('users').countDocuments({ _id: ownerId, workspaceId: { $exists: false } })).toBe(1);
  });
});
