# FlowForge — Phase 10: Deployment Guide (free tier, ~25 minutes)

This is the click-by-click runbook to get FlowForge on a **permanent public URL**:

```
Vercel (frontend)  ──HTTPS──▶  Render (backend API + Socket.IO)  ──▶  MongoDB Atlas
      https://flowforge.vercel.app        https://flowforge-api.onrender.com
```

**What I could already verify for you (in the sandbox):**
- ✅ Backend production build (`tsc` → `node dist/server.js`) serves health, Swagger and login
- ✅ CORS allowlist works in `NODE_ENV=production`: allowed origin gets `Access-Control-Allow-Origin`,
  other origins are rejected, preflight OPTIONS returns 204
- ✅ Frontend build bakes `VITE_API_URL` / `VITE_SOCKET_URL` into the bundle (no localhost leaks)
- ✅ `frontend/vercel.json` (SPA rewrite), `render.yaml` (Render Blueprint), `scripts/smoke-test.mjs`
  (11-check post-deploy verifier — run it after deploying)
- ❌ The actual clicks need **your** accounts (Atlas, Render, Vercel, and Gmail/Resend) — I cannot create
  accounts or read your email/OTP. Follow the steps below; keep every secret in provider environment settings.

---

## Step 0 — Push the code to GitHub (5 min)

1. Create a new **empty** repo on github.com: name `flowforge`, do **NOT** add README/.gitignore.
2. In PowerShell:
   ```powershell
   cd C:\FlowForge
   git init
   git add -A
   git commit -m "feat: FlowForge v1.0 — full-stack team collaboration platform"
   git branch -M main
   git remote add origin https://github.com/<your-username>/flowforge.git
   git push -u origin main
   ```
3. ⚠️ Before pushing, confirm the secrets are NOT tracked:
   ```powershell
   git ls-files | Select-String "\.env"
   ```
   You should only see `.env.example` files. `backend/.env` must never be committed —
   the included `.gitignore` already blocks it.

---

## Step 1 — MongoDB Atlas (5 min)

1. Sign up / log in at https://cloud.mongodb.com → **Create** a **free M0** cluster (any region close to you, e.g. Mumbai).
2. **Database Access** → *Add New Database User* → username `flowforge_app`, password → **Autogenerate** → copy the password → role: **Atlas admin** or *Read and write to any database*. Save.
3. **Network Access** → *Add IP Address* → **Allow access from anywhere** (`0.0.0.0/0`).
   *(Fine for a portfolio project on the free tier; Render's free instances have no static outbound IP.)*
4. **Database → Connect → Drivers** → copy the connection string:
   ```
   mongodb+srv://flowforge_app:<password>@cluster0.xxxxx.mongodb.net/?retryWrites=true&w=majority
   ```
   Edit it so the database name is included:
   ```
   mongodb+srv://flowforge_app:<password>@cluster0.xxxxx.mongodb.net/flowforge_saas?retryWrites=true&w=majority
   ```
   Replace `<password>` with the one you saved (URL-encode special chars, or avoid them in the password).

**This is your `MONGO_URI`.**

---

## Step 2 — Render: backend (10 min)

1. Sign up at https://render.com with GitHub → allow access to your repos.
2. **New → Blueprint** → pick the `flowforge` repo → Render reads `render.yaml` → **Apply**.
   *(No Blueprint UI? Use **New → Web Service** with: Root Directory `backend`, Build `npm install && npm run build`, Start `npm start`, Health check `/api/health`.)*
3. Fill the env vars it asks for (marked `sync:false`):

   | Key | Value |
   |---|---|
   | `MONGO_URI` | your Atlas string from Step 1 |
   | `JWT_SECRET` | 128-hex string — generate: `node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"` |
   | `CORS_ORIGINS` | `https://<your-project>.vercel.app` (paste the real Vercel URL after Step 3 — you can edit env vars any time and Render redeploys) |
   | `CLIENT_URL` | same as CORS_ORIGINS |
   | `EMAIL_PROVIDER` | `resend` (recommended for a public app) or `gmail` for low-volume testing |
   | `RESEND_API_KEY` | leave empty if using Gmail; otherwise paste `re_...` from Step 4 |
   | `GMAIL_USER` | only if using Gmail: the sending Gmail address |
   | `GMAIL_APP_PASSWORD` | only if using Gmail: a Google App Password (secret) |
   | `EMAIL_FROM` | sender address matching the selected provider |

4. Deploy. When it's live, copy your API URL, e.g. `https://flowforge-api.onrender.com`.
5. Quick check in the browser: `https://flowforge-api.onrender.com/api/health` → `{"success":true,...}`.
6. Free-tier note: services sleep after 15 min idle; the first request wakes them in ~30 s.

### Company onboarding (no seed data)
There are no shared demo accounts or preloaded projects. Use the public signup page to create the first company workspace; that account becomes that company's Admin. The Admin can invite company colleagues from the Team page. Keep the database name `flowforge_saas`; do not run the legacy seed command (it is a non-destructive no-op).

---

## Step 3 — Vercel: frontend (5 min)

1. Sign up at https://vercel.com with GitHub → **Add New → Project** → import the `flowforge` repo.
2. Configure:
   - **Root Directory**: `frontend`
   - Framework preset: **Vite** (auto-detected)
   - Build command: `npm run build` · Output: `dist`
3. **Environment Variables** (add both, Production):

   | Key | Value |
   |---|---|
   | `VITE_API_URL` | `https://flowforge-api.onrender.com` |
   | `VITE_SOCKET_URL` | `https://flowforge-api.onrender.com` |

4. **Deploy** → you get `https://<your-project>.vercel.app`. The repo's `frontend/vercel.json` already
   rewrites all routes to `/index.html`, so refreshing `/projects/xyz` works.
5. Go back to Render → edit `CORS_ORIGINS` and `CLIENT_URL` to the exact Vercel URL → save (it redeploys).

---

## Step 4 — Configure real verification emails

A production deployment needs an email provider configured. Verification codes are **not** printed in production logs.

### Option A — Resend (recommended for a public app)

1. Sign up at https://resend.com and create an API key.
2. Add and verify a sending domain in Resend (Domains → Add → DNS records).
3. In Render → your service → Environment, set:
   - `EMAIL_PROVIDER=resend`
   - `RESEND_API_KEY=re_...`
   - `EMAIL_FROM=FlowForge <noreply@yourdomain.com>` using your verified domain.
4. Save/redeploy, then register a new account to test.

### Option B — Personal Gmail SMTP (low-volume testing)

1. Enable 2-Step Verification for the sending Google Account and create a Google App Password at https://myaccount.google.com/apppasswords.
2. In Render Environment, set:
   - `EMAIL_PROVIDER=gmail`
   - `GMAIL_USER=your-address@gmail.com`
   - `GMAIL_APP_PASSWORD=<your Google App Password>`
   - `EMAIL_FROM=FlowForge <your-address@gmail.com>`
3. Never use your normal Google password. Keep the App Password secret. Gmail policies and sending limits apply; for a public production service, prefer a transactional provider with a verified domain.

---

## Step 5 — Verify the live deployment

```powershell
cd C:\FlowForge
node scripts/smoke-test.mjs https://flowforge-api.onrender.com https://<your-project>.vercel.app
```
Expected: health, Swagger, company registration/first-Admin, duplicate-registration, unverified-login, protected-route, CORS and frontend checks pass. The smoke test creates one unverified throwaway company record; no shared demo account is used.

Then test by hand on `https://<your-project>.vercel.app`:
- [ ] Sign up with Company A and verify its email; first user becomes Company A Admin.
- [ ] Company A Admin creates a project and invites a colleague from Team.
- [ ] Invitee receives the email, uses Forgot password to set a password, then logs in.
- [ ] Open a separate private/incognito browser and create Company B using a different email.
- [ ] Verify Company B cannot see Company A users, projects, tasks or notifications.
- [ ] Top bar shows **Live** (Socket.IO connected through Render); task updates sync only within the same company.
- [ ] Log out; protected routes redirect to `/login`.

---

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Login works locally, "Network error" on Vercel | `VITE_API_URL` missing/wrong | Vercel env var, then **Redeploy** (env vars apply on new builds) |
| API 200 in browser tab but frontend calls fail with CORS error | `CORS_ORIGINS` doesn't exactly match the Vercel URL (https, no trailing slash) | fix env var on Render, redeploy |
| "Live" shows Offline in the top bar | `VITE_SOCKET_URL` missing or Render service asleep | set env var; wait for wake-up |
| Render deploy fails at `npm install` | Node version | Render sets Node 20 by default; if not, add env `NODE_VERSION=20.18.0` |
| `MongoServerError: bad auth` | wrong password in URI / special characters | reset DB user password, URL-encode it |
| Atlas `querySsl`/timeout from Render | Network Access list | allow `0.0.0.0/0` in Atlas Network Access |
| Emails not arriving | Provider credentials, sender, or Gmail App Password are invalid | check `EMAIL_PROVIDER`, sender, Gmail App Password / Resend domain verification, and Render logs; production never logs OTP codes |

---

## What to put on the resume (only after Step 5 passes)

> **FlowForge** — full-stack project management platform · [live demo](https://<your-project>.vercel.app) · [code](https://github.com/<you>/flowforge)
> React, TypeScript, Node.js, Express, MongoDB, Socket.IO — JWT auth with email verification and RBAC, Kanban boards, real-time collaboration, aggregation-based analytics.
