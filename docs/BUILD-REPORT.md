# FlowForge — Build & Verification Report

**Status:** multi-company workspace implementation completed in the local project source; tests and workspace builds verified. No production deployment has been performed.

## What is included

### Multi-company backend
- Added a `Workspace` (company) model. Each successful public signup creates a new private workspace, with its first user as that company's Admin.
- Added `workspaceId` to users, projects, tasks, activities and notifications.
- Auth middleware derives the workspace from the current database user, not from client-supplied workspace IDs or a stale role claim.
- Project, task, team, dashboard, analytics, activity, notification and Socket.IO data paths are workspace-scoped.
- Company Admins can invite colleagues, promote people in that company to Admin/Manager, and administer only their own workspace.
- Cross-company project/task access and cross-company member assignment are rejected. Removing a project member revokes that member's active project socket room; removing an account disconnects its active sockets.
- Workspace name is captured during signup and shown in the app shell.

### Email and onboarding
- Kept Gmail SMTP (Nodemailer), Resend, email verification, resend-verification and password reset.
- Admin invites create an unverified company-local member. The invitee uses Forgot password to set a password; a valid reset code verifies their email.
- Tests cover invite → password reset → verified login and make sure role updates do not return code hashes.
- Credentials belong only in the private local `backend/.env`; no credentials are included in the project ZIP. Successful Gmail delivery is still dependent on a valid, newly generated App Password and has not been confirmed in this environment.

### No demo records; preserve existing data
- The legacy `npm run seed --workspace backend` command is a safe no-op. It does not connect to or modify a database.
- New installations use `flowforge_saas`; old `flowforge` data is left untouched by default.
- Added an opt-in legacy migration in `backend/src/migrations/legacyWorkspace.ts`, with a dry-run-first CLI and guide at `docs/LEGACY-DATA-MIGRATION.md`. It adds `workspaceId` values to unscoped legacy records and promotes a selected existing user to Admin; it deletes no records. It refuses an unmarked database that already contains workspace-scoped data. Because the old schema had no company ownership field, the migration can only attach old data to one legacy workspace; do not use it if records belong to multiple companies.

## Verification performed

- `npm test`: **34/34 tests passed** (auth, RBAC, cross-company API isolation, invitation/password-reset onboarding, workspace-member removal, Socket.IO authorization, and legacy migration behavior).
- `npm run build --workspace backend`: passed.
- The frontend production build passed once earlier with the existing Vite large-chunk advisory. After the only later frontend change (role-help copy), `NODE_OPTIONS=--max-old-space-size=256 npx tsc -b --pretty false` passed.
- Subsequent Vite production-build retries and a combined workspace-build attempt were killed by sandbox memory pressure (exit code 137). No frontend logic changed after the successful Vite build; the final copy-only change type-checks.
- No live production smoke test or manual two-company deployment check was run. The exact manual isolation checklist is in `docs/DEPLOYMENT.md`.

## Product defaults that were not confirmed

The earlier clarification questions were skipped, so these are implementation defaults rather than user-confirmed product choices:

- public self-service company signup (first user becomes Admin);
- one workspace per user account (the same email cannot join another company);
- grouping any eligible legacy, unscoped data into one workspace only.

## Start fresh locally (Windows)

1. Extract the ZIP and open PowerShell in the directory containing `package.json`.
2. Run `npm install`.
3. Create/update `backend/.env` using `backend/.env.example`. Use `MONGO_URI=mongodb://127.0.0.1:27017/flowforge_saas` (or Atlas), set a unique `JWT_SECRET`, and configure email credentials locally.
4. Run `npm run dev` and open `http://localhost:5173`.
5. Sign up with a company name; that user becomes the company's Admin. Add colleagues from the Team page.

If you have existing data, read `docs/LEGACY-DATA-MIGRATION.md` and back up first. Do not run any destructive seed script from an older ZIP; the current seed command is intentionally non-destructive.
