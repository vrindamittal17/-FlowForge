import type { Db, Document, Filter, Collection } from 'mongodb';
import { Types } from 'mongoose';

const MIGRATION_KEY = 'legacy-single-workspace-v1';
const DATA_COLLECTIONS = ['users', 'projects', 'tasks', 'activities', 'notifications'] as const;

type DataCollection = (typeof DATA_COLLECTIONS)[number];

export interface LegacyMigrationOptions {
  ownerEmail: string;
  expectedDbName: string;
  apply: boolean;
}

export interface LegacyMigrationResult {
  applied: boolean;
  resumed: boolean;
  workspaceId?: string;
  database: string;
  counts: Record<DataCollection, { total: number; alreadyScoped: number; pending: number }>;
}

const isNullWorkspace = { workspaceId: null } as Filter<Document>;
const scopedWorkspace = { workspaceId: { $exists: true, $ne: null } } as Filter<Document>;

function getCollection(db: Db, name: string): Collection<Document> {
  return db.collection<Document>(name);
}

/**
 * Safely attach an old single-workspace FlowForge database to one Workspace.
 * It never deletes records. Apply only after backing up the database and stopping
 * old app writes. A mixed/new multi-workspace database without the migration marker
 * is refused rather than guessed at.
 */
export async function migrateLegacyWorkspace(
  db: Db,
  options: LegacyMigrationOptions
): Promise<LegacyMigrationResult> {
  const ownerEmail = options.ownerEmail.trim().toLowerCase();
  if (!ownerEmail || !ownerEmail.includes('@')) throw new Error('A valid --owner email is required.');
  if (!options.expectedDbName) throw new Error('An explicit --expect-db value is required.');
  if (db.databaseName !== options.expectedDbName) {
    throw new Error(`Connected to database "${db.databaseName}", not expected "${options.expectedDbName}". No data was changed.`);
  }

  const workspaces = getCollection(db, 'workspaces');
  const users = getCollection(db, 'users');
  const existingMarker = await workspaces.findOne({ migrationKey: MIGRATION_KEY });
  const counts = {} as LegacyMigrationResult['counts'];

  for (const name of DATA_COLLECTIONS) {
    const collection = getCollection(db, name);
    const [total, alreadyScoped, pending] = await Promise.all([
      collection.countDocuments({}),
      collection.countDocuments(scopedWorkspace),
      collection.countDocuments(isNullWorkspace),
    ]);
    counts[name] = { total, alreadyScoped, pending };
  }

  const totalUsers = counts.users.total;
  if (totalUsers === 0) throw new Error('No users found. Nothing to migrate. No data was changed.');

  let workspaceId: Types.ObjectId | undefined;
  let resumed = false;

  if (existingMarker) {
    if (!existingMarker._id || !existingMarker.owner) {
      throw new Error('The legacy workspace migration marker is incomplete. Stop and inspect the database manually.');
    }
    workspaceId = new Types.ObjectId(String(existingMarker._id));
    resumed = true;
    const owner = await users.findOne({ _id: existingMarker.owner });
    if (!owner || String(owner.email).toLowerCase() !== ownerEmail) {
      throw new Error('The supplied --owner email does not match the existing legacy workspace owner. No data was changed.');
    }
  } else {
    const existingWorkspaceCount = await workspaces.countDocuments({});
    const assignedRecords = Object.values(counts).reduce((n, count) => n + count.alreadyScoped, 0);
    if (existingWorkspaceCount > 0 || assignedRecords > 0) {
      throw new Error(
        'This database already contains workspace records or scoped data but has no legacy-migration marker. ' +
        'No data was changed; do not merge tenants automatically. Back up the database and review it manually.'
      );
    }
    const owner = await users.findOne({ email: ownerEmail, workspaceId: null });
    if (!owner) throw new Error('The --owner email must belong to an existing unscoped user in this database. No data was changed.');
    workspaceId = new Types.ObjectId();
  }

  const result: LegacyMigrationResult = {
    applied: false,
    resumed,
    workspaceId: options.apply ? String(workspaceId) : undefined,
    database: db.databaseName,
    counts,
  };

  if (!options.apply) return result;

  const now = new Date();
  if (!existingMarker) {
    // A sparse unique marker makes an interrupted migration safe to resume without
    // creating duplicate workspaces. Existing customer workspaces omit this field.
    await workspaces.createIndex({ migrationKey: 1 }, { unique: true, sparse: true });
    const owner = await users.findOne({ email: ownerEmail, workspaceId: null });
    if (!owner) throw new Error('The selected legacy owner changed during migration. No data was changed.');
    try {
      await workspaces.insertOne({
        _id: workspaceId,
        name: 'Legacy FlowForge Workspace',
        owner: owner._id,
        migrationKey: MIGRATION_KEY,
        createdAt: now,
        updatedAt: now,
      });
    } catch (error) {
      const marker = await workspaces.findOne({ migrationKey: MIGRATION_KEY });
      if (!marker?.owner) throw error;
      const raceOwner = await users.findOne({ _id: marker.owner });
      if (!raceOwner || String(raceOwner.email).toLowerCase() !== ownerEmail) {
        throw new Error('A legacy migration was started concurrently for a different owner. Stop and inspect the database.');
      }
      workspaceId = new Types.ObjectId(String(marker._id));
      result.workspaceId = String(workspaceId);
      result.resumed = true;
    }
  }

  // Only records with no workspace are touched. Existing tenants are left unchanged.
  for (const name of DATA_COLLECTIONS) {
    await getCollection(db, name).updateMany(isNullWorkspace, { $set: { workspaceId } });
  }

  const migrationMarker = await workspaces.findOne({ migrationKey: MIGRATION_KEY });
  if (!migrationMarker?.owner) throw new Error('The legacy workspace marker is missing; stop and inspect the database.');
  const ownerResult = await users.updateOne(
    { _id: migrationMarker.owner },
    { $set: { workspaceId, role: 'admin' } }
  );
  if (ownerResult.matchedCount !== 1) {
    throw new Error('Could not confirm the legacy owner account. The migration marker remains so the operation can be reviewed safely.');
  }

  const remaining: string[] = [];
  for (const name of DATA_COLLECTIONS) {
    const pending = await getCollection(db, name).countDocuments(isNullWorkspace);
    if (pending > 0) remaining.push(`${name}=${pending}`);
  }
  if (remaining.length > 0) {
    throw new Error(`Migration incomplete (${remaining.join(', ')}); re-run the same command to resume. No records were deleted.`);
  }

  result.applied = true;
  result.workspaceId = String(workspaceId);
  result.resumed = resumed || result.resumed;
  return result;
}
