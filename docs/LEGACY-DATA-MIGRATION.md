# Preserving data from the older single-workspace database

New installs use `flowforge_saas` and leave the older `flowforge` database untouched. No demo records are inserted by the new app, and the seed command is a no-op.

If you want to keep using records from an older FlowForge database, the migration below adds one **Legacy FlowForge Workspace** and attaches existing unscoped users, projects, tasks, activity and notifications to it. It does not delete documents. The selected existing user is promoted to that workspace's Admin.

## Important limits

The older database had no company/tenant field, so this migration can only put all old records into **one** company workspace. Do not run it if the database contains information for multiple companies, if you are unsure which records belong together, or if the database already contains workspaces/scoped records. The script refuses an unmarked mixed database instead of guessing.

## Steps (PowerShell)

1. **Back up MongoDB first.** Use your normal Atlas backup/export or local MongoDB backup process. Keep the backup private.
2. **Stop the old FlowForge backend** so registrations and other writes cannot race the migration.
3. Open `backend\.env` in Notepad. Temporarily set `MONGO_URI` to the exact older database you intend to migrate (for a legacy local DB, the database name was commonly `flowforge`). Do not paste the URI into chat or commit it. The `.env.example` is a template; this file is private.
4. From the extracted project root (the folder containing the root `package.json`), run a read-only dry run. Replace the sample email with an existing user who should be the company's Admin; replace `flowforge` with the exact database name in your URI:

   ```powershell
   npm run migrate:legacy --workspace backend -- --owner existing-admin@example.com --expect-db flowforge
   ```

   The command prints only the database name and record counts, not the MongoDB URI. Without `--apply`, it does not modify records.
5. Review the counts. Continue only if the old records all belong to one company and the selected owner exists in the old database. Then apply:

   ```powershell
   npm run migrate:legacy --workspace backend -- --owner existing-admin@example.com --expect-db flowforge --apply
   ```

6. Keep `MONGO_URI` pointed at this same database when you run the updated FlowForge app. The old accounts still need valid email verification; the existing verification/resend and password-reset flows remain available.

## Safety properties

- The script requires an exact `--expect-db` match and explicit `--apply` to write.
- It creates a migration marker so an interrupted migration can be safely resumed by repeating the same command.
- It only adds `workspaceId` to documents where it is missing/null and promotes the selected owner to Admin.
- It never calls `deleteMany`, drops collections or removes records.
- An existing workspace or already-scoped record without the migration marker causes a refusal. Stop and review those databases manually; do not try to merge companies automatically.

For a clean installation with no legacy data, skip this procedure and use `flowforge_saas` from `backend/.env.example`.
