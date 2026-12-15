# FlowForge — Build & Verification Report

**Status:** Vercel-only deployment adaptation prepared in this copy from the current `vrindamittal17/-FlowForge` `main` source. **No changes were pushed to GitHub and no Vercel project/deployment was created.**

## Vercel deployment adaptation

- Added a root `vercel.json` using Vercel Services to build the `frontend/` Vite app and `backend/` Express app in one Vercel project, with one public URL and `/api/*` + `/socket.io/*` routing to the backend.
- Added `backend/src/vercel.ts`, which exports the Express HTTP server for Vercel without calling `listen()`. The existing `backend/src/server.ts` remains the local development entrypoint.
- Added per-request MongoDB connection reuse with a small Mongoose pool for serverless instances. Production now requires explicit `MONGO_URI` and `JWT_SECRET` instead of falling back to local/dev values.
- Configured Socket.IO for WebSocket-only client transport and added an optional Redis adapter. Configure `REDIS_URL` for reliable room broadcasts across Vercel instances; without it, realtime delivery is local-instance only.
- Updated the deployment guide, environment examples, README, and smoke-test script for a single Vercel URL. Removed the frontend-only Vercel config and the unused Render Blueprint from this copy.
- Vercel Services are currently documented by Vercel as Beta. The actual Vercel deployment and Marketplace variables still need to be set up in the user's account.

## Verification performed on this copy

- `npm test --workspace backend`: **34/34 tests passed** (auth, RBAC/tenant isolation, migration, Socket.IO authorization).
- `npm run build --workspace backend`: passed with the Redis adapter and Vercel server entrypoint.
- `NODE_OPTIONS=--max-old-space-size=256 npx tsc -b --pretty false` from `frontend/`: passed.
- Frontend Vite production build attempt timed out after Vite transformed 2,123 modules; no successful final Vite build was confirmed in this sandbox.
- Root `vercel.json` parsed as valid JSON. No Vercel Services build, MongoDB Atlas connection, Redis connection, or live deployment has been tested.
- `npm install` reported 13 dependency audit findings (7 moderate, 2 high, 4 critical); they were not auto-fixed because automatic upgrades could introduce breaking changes.

## Existing application behavior retained

### Multi-company backend
- Each public signup creates a private workspace, with its first user as Admin.
- Users, projects, tasks, activity, notifications, dashboards, analytics, and socket project rooms remain workspace-scoped.
- Workspace-member removal and account changes revoke active socket access.
- The legacy migration remains opt-in and non-destructive; see `docs/LEGACY-DATA-MIGRATION.md`.

### Email and onboarding
- Email verification, resend-verification, invitations, password reset, Gmail SMTP, and Resend flows remain in the source.
- Production email delivery still requires valid provider environment variables. Keep passwords/API keys in Vercel environment variables only.
- The seed script remains a safe no-op; there are no shared demo accounts.

## Deployment prerequisites

For the one-project Vercel deployment, configure MongoDB Atlas (`MONGO_URI`), a production `JWT_SECRET`, email-provider settings, and a Redis Marketplace connection URL (`REDIS_URL`) for cross-instance realtime. MongoDB Atlas and Redis remain external managed data services, even when provisioned through Vercel Marketplace. Follow `docs/DEPLOYMENT.md`.

## Product defaults not explicitly confirmed

- Public self-service company signup (first user becomes Admin).
- One workspace per account; the same email cannot join another company.
- Any unscoped legacy records are only safe to group into one workspace if they truly belonged to one company.

## Local development

1. Extract the project and open PowerShell in the directory containing the root `package.json`.
2. Run `npm install`.
3. Copy `backend/.env.example` to `backend/.env`, set a local/Atlas `MONGO_URI`, a unique `JWT_SECRET`, and email settings. Redis is optional locally.
4. Run `npm run dev` and open `http://localhost:5173`.
5. Sign up with a company name; that account becomes the company's Admin.

Do not run the legacy migration against production without reviewing its guide and taking a database backup.
