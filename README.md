# FlowForge — Team Collaboration & Project Management Platform

A full-stack SaaS-style workspace where teams create projects, organize and assign tasks on Kanban boards, collaborate in real time, track deadlines and analyze productivity — built with **React + TypeScript** on the frontend and **Node.js + Express + MongoDB + Socket.IO** on the backend.

> Historical UI screenshots under `docs/screenshots/` are archived from the earlier single-workspace build; they are not loaded by the app or used as demo data and do not reflect the current workspace signup flow.

---

## Features

**Company workspaces & tenant isolation**
- Every public signup creates a new private company workspace; the first account is that company's Admin
- All user, project, task, activity and notification API reads/writes are scoped to the authenticated workspace on the server
- A company Admin can invite colleagues, add more Admins, assign Managers, and manage only that company's data
- Single-company membership per account in this first version; inviting an email already used by another company is rejected without exposing that company's information

**Authentication & accounts**
- Registration with 6-digit email verification through configurable Gmail SMTP (Nodemailer) or Resend, 15-minute code expiry, hashed codes (SHA-256)
- Robust registration state machine: new email → 201; verified duplicate → `409 EMAIL_IN_USE`; unverified duplicate (including "stuck" accounts with null/expired codes) → `409 EMAIL_UNVERIFIED` + **automatic code re-issue** (accounts are repaired, never deleted, verification never bypassed)
- Login, JWT-protected APIs, protected React routes, forgot/reset password, change password
- Rate limiting on auth endpoints, account-enumeration-safe responses

**Role-based access control (enforced on the backend)**
| Role | Can do |
|---|---|
| **Admin** | Manage workspace users & roles, see all projects, remove members, full analytics |
| **Manager** | Create/edit projects, manage project members, create/assign/delete tasks |
| **Member** | View projects they belong to or own and their tasks; move **their own assigned** tasks through the workflow |

**Projects** — CRUD, statuses (Planning/Active/On Hold/Completed/Archived), priorities, tags, dates, member management, search/filter/sort, completion tracking

**Tasks** — CRUD, assignment, priorities (Low/Medium/High/Urgent), labels, due dates, 4-stage workflow, search/filter/sort/overdue filter, **drag-and-drop Kanban board** (dnd-kit) with persistence

**Real-time collaboration (Socket.IO)** — JWT-authenticated sockets, project-level rooms with membership checks, live task create/update/delete, live activity feed, instant notifications

**Activity timeline & notifications** — every project/task/member action is recorded; in-app notification center with read/unread state and live badge

**Dashboard & analytics** — summary cards, task distribution chart, project progress, upcoming deadlines, my tasks; analytics page with status/priority/trend/team charts — **all computed live from MongoDB aggregation, zero mock data**

---

## Tech stack

| Layer | Tools |
|---|---|
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, React Router, Axios, Recharts, @dnd-kit, socket.io-client |
| Backend | Node.js, Express, TypeScript, JWT, bcryptjs, Socket.IO, Redis adapter, express-rate-limit, helmet, swagger-jsdoc |
| Database | MongoDB + Mongoose; Redis is used for cross-instance realtime delivery |
| Email | Gmail SMTP (Nodemailer) or Resend |
| Docs | Swagger UI at `/api/docs` |

## Repository structure

```
flowforge/
├── backend/                 # Express + TS API (port 5000 locally; Vercel Service in production)
│   └── src/
│       ├── config/          # env, db, swagger
│       ├── controllers/     # auth, users, projects, tasks, dashboard, analytics, notifications
│       ├── middleware/      # auth/roles, error handler, validation, rate limits
│       ├── models/          # Workspace, User, Project, Task, Activity, Notification
│       ├── migrations/      # opt-in, dry-run-first legacy workspace backfill
│       ├── routes/          # REST routes + OpenAPI annotations
│       ├── services/        # email (Gmail SMTP or Resend), activity, notifications
│       ├── sockets/         # Socket.IO auth, rooms, emit helpers
│       ├── test/            # vitest + supertest suite (34 tests, includes tenant isolation and migration)
│       ├── seed.ts          # safe no-op; no demo data is created
│       ├── migrate-legacy-workspace.ts # guarded, opt-in legacy backfill CLI
│       ├── server.ts       # local long-running development server
│       └── vercel.ts       # Vercel Express + WebSocket entrypoint
├── frontend/                # React + TS + Vite + Tailwind (port 5173)
│   └── src/
│       ├── api/             # axios client + error normalizer
│       ├── components/      # ui/, layout/, tasks/ (Kanban, TaskModal)
│       ├── context/         # Auth, Toast, Socket, Notifications
│       └── pages/           # auth/*, Dashboard, Projects, ProjectDetails, Tasks, Team, Analytics, Activity, Profile
├── docs/screenshots/
├── vercel.json              # one Vercel project: frontend + backend services/routes
└── package.json             # npm workspaces + concurrently
```

## Getting started

### Prerequisites
- Node.js 18+ (20 recommended)
- MongoDB running locally **or** a MongoDB Atlas connection string

### 1. Install
```bash
cd C:\FlowForge        # adjust to your local clone path
npm install            # installs backend + frontend + root (concurrently)
```

### 2. Environment files
```powershell
Copy-Item backend\.env.example backend\.env
notepad backend\.env
```
Set:
- `MONGO_URI` — local `mongodb://127.0.0.1:27017/flowforge_saas` or an Atlas URI with `/flowforge_saas` as the database name. This fresh name avoids legacy single-workspace demo data; it does not delete the old database.
- `JWT_SECRET` — generate locally: `node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"`
- Email: Gmail SMTP or Resend. Keep provider credentials only in `backend/.env`. Gmail setup: [`docs/GMAIL-OTP-SETUP.md`](docs/GMAIL-OTP-SETUP.md).
- `DEV_AUTO_VERIFY=false` so email verification is required.

No demo users or projects are inserted automatically. The legacy `npm run seed --workspace backend` command is a non-destructive no-op. To add your real workspace data, run the app and create a company from signup.

**Existing database?** The app defaults to the fresh `flowforge_saas` DB without deleting or modifying the old database. If you want to preserve and continue using a legacy single-workspace database, read [`docs/LEGACY-DATA-MIGRATION.md`](docs/LEGACY-DATA-MIGRATION.md) first. Its migration is opt-in, dry-run by default, and refuses to guess when the database already contains workspace-scoped data.

### 3. Run
```bash
npm run dev
```
- Frontend → http://localhost:5173
- Backend → http://localhost:5000
- Swagger → http://localhost:5000/api/docs

### 5. Tests & build
```bash
npm test                                       # backend suite (34 tests, needs MongoDB on 127.0.0.1)
npm run build                                  # compile backend + build frontend
```

## API overview

| Area | Endpoints |
|---|---|
| Auth | `POST /api/auth/register` (creates a private company + first Admin) · `verify` · `resend-verification` · `login` · `forgot-password` · `reset-password` · `GET /api/auth/me` |
| Workspace | `GET /api/workspace` · `PATCH /api/workspace` (current company only) |
| Users | `GET /api/users` · `POST /api/users/invite` · `PATCH /api/users/:id/role` · `DELETE /api/users/:id` · `GET /api/users/:id` · `PATCH /api/users/me` · `POST /api/users/me/change-password` |
| Projects | `GET/POST /api/projects` · `GET/PATCH/DELETE /api/projects/:id` · `POST /api/projects/:id/members` · `DELETE /api/projects/:id/members/:userId` |
| Tasks | `GET/POST /api/tasks` · `GET/PATCH/DELETE /api/tasks/:id` |
| Dashboard | `GET /api/dashboard` · `GET /api/dashboard/activity` |
| Analytics | `GET /api/analytics/overview` |
| Notifications | `GET /api/notifications` · `GET /api/notifications/unread-count` · `PATCH /api/notifications/:id/read` · `POST /api/notifications/read-all` |

Interactive docs: **http://localhost:5000/api/docs**. Consistent response shape: `{ success, code?, message?, data? }`.

### Registration error codes (used by the frontend)
`201 REGISTERED_NEEDS_VERIFICATION` · `409 EMAIL_IN_USE` · `409 EMAIL_UNVERIFIED` (fresh code sent, stuck accounts repaired) · `400 VALIDATION_ERROR` · `400 CODE_MISSING / CODE_EXPIRED / CODE_INVALID` · `403 EMAIL_NOT_VERIFIED` · `401 INVALID_CREDENTIALS` · `429 COOLDOWN`

## Database models

- **Workspace** — company name, original owner, timestamps
- **User** — globally unique email, password hash, company-local role, `workspaceId`, verification/reset state
- **Project** — company-scoped project, owner and same-company members
- **Task** — company-scoped task, project, assignee and Kanban state
- **Activity / Notification** — both carry `workspaceId` and are filtered by the authenticated company's scope

## Testing

Backend tests run against a separate MongoDB test database (`flowforge_test`, dropped afterwards):
- **auth.test.ts** (18 tests) — company workspace creation, owner/Admin bootstrap, verification/resend/login/reset
- **rbac.test.ts** (10 tests) — role gates, project/task access, company-local invitations and removal, plus explicit cross-company isolation checks
- **socket.test.ts** (3 tests) — token-less/invalid-token rejection and tenant-scoped project room authorization
- **migration.test.ts** (3 tests) — read-only dry run, non-destructive/idempotent legacy backfill, and refusal for unmarked mixed databases

The existing UI and real-time features are retained. The multi-company edits were verified with the backend suite, TypeScript build and frontend production build; manual two-company deployment checks are listed in [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

## Deployment

**Single-project Vercel runbook:** [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)

FlowForge is configured for **one Vercel project and one shareable `vercel.app` URL**. The root `vercel.json` builds a Vite frontend service and an Express backend service, then routes `/api/*` and `/socket.io/*` to the backend. This uses [Vercel Services](https://vercel.com/docs/services), currently in Beta; the frontend and backend are both on Vercel, not split across providers.

Setup at a glance:
1. Import the GitHub repository into Vercel from the **repository root**; do not set the project root to `frontend/`.
2. Connect **MongoDB Atlas** and set production environment variables (`MONGO_URI`, `JWT_SECRET`, email settings, and the public app URL). MongoDB remains an external database service.
3. Connect a Redis database through the Vercel Marketplace and set `REDIS_URL` for reliable real-time room broadcasts across function instances.
4. Deploy, then run `node scripts/smoke-test.mjs https://<your-project>.vercel.app` and complete the two-company isolation checks in the runbook.

Vercel WebSocket connections can close at the Function duration limit, so the Socket.IO client reconnects and rejoins project rooms. Redis is used to share room events between instances; without `REDIS_URL`, realtime delivery is local-instance only. See [Vercel WebSockets](https://vercel.com/docs/functions/websockets).

## Security practices

Passwords hashed with bcrypt (never logged, never returned); verification/reset codes stored only as SHA-256 hashes; JWT verified on every request and on socket handshake; role + membership checks on every project/task route; validation & sanitization of all input; rate limiting on auth and API; helmet headers; strict CORS allowlist; generic error responses (no stack traces to clients); no account enumeration; no secrets in code — all via env vars.

## Roadmap / future improvements

- Email notifications for task assignment & deadline reminders (cron)
- @mentions and task comments
- File attachments
- Project-level custom roles
- Refresh-token rotation
- OAuth login

---

**Resume line:** *FlowForge — full-stack project management platform (React, TypeScript, Node.js, Express, MongoDB, Socket.IO): JWT auth with email verification and RBAC, project/task management with Kanban boards, real-time collaboration and aggregation-based analytics dashboards.*
