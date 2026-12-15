import mongoose from 'mongoose';
import { env } from './config/env';
import { migrateLegacyWorkspace } from './migrations/legacyWorkspace';

function flagValue(name: string): string {
  const inline = process.argv.find((arg) => arg.startsWith(`${name}=`));
  if (inline) return inline.slice(name.length + 1);
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] ?? '' : '';
}

async function main(): Promise<void> {
  const ownerEmail = flagValue('--owner');
  const expectedDbName = flagValue('--expect-db');
  const apply = process.argv.includes('--apply');

  if (!ownerEmail || !expectedDbName) {
    console.error('Usage: npm run migrate:legacy -- --owner <existing-admin-email> --expect-db <exact-db-name> [--apply]');
    console.error('Without --apply this is a read-only dry run. No credentials or database URI are printed.');
    process.exitCode = 2;
    return;
  }

  await mongoose.connect(env.mongoUri);
  const db = mongoose.connection.db;
  if (!db) throw new Error('MongoDB connection did not expose a database handle.');

  const result = await migrateLegacyWorkspace(db, { ownerEmail, expectedDbName, apply });
  console.log(`[legacy-migration] database=${result.database}`);
  console.log(`[legacy-migration] mode=${apply ? 'APPLY' : 'DRY RUN'} resumed=${result.resumed}`);
  if (result.workspaceId) console.log(`[legacy-migration] workspaceId=${result.workspaceId}`);
  for (const [collection, counts] of Object.entries(result.counts)) {
    console.log(`[legacy-migration] ${collection}: total=${counts.total}, alreadyScoped=${counts.alreadyScoped}, pending=${counts.pending}`);
  }
  if (apply) {
    console.log('[legacy-migration] complete. No records were deleted; the selected owner is an Admin.');
  } else {
    console.log('[legacy-migration] dry run only. Review counts, back up the database, stop app writes, then re-run with --apply.');
  }
}

main()
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Unknown migration error.';
    console.error(`[legacy-migration] ${message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
