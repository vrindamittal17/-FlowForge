# FlowForge — deploy the whole app through one Vercel project

This version uses **one Vercel project, one deployment, and one public URL**:

```text
Vercel project
├── Frontend service: Vite / React
├── Backend service: Express API + Socket.IO
└── Public URL: https://<project>.vercel.app
      ├── / and app pages       → frontend service
      ├── /api/*                → backend service
      └── /socket.io/*          → backend service

MongoDB Atlas, Redis, and the email provider are external managed services;
they connect to the Vercel project through environment variables.
```

The root `vercel.json` defines the two Vercel Services and their routing. Vercel currently documents Services as **Beta on all plans**; check the feature is available in your account before deploying: [Vercel Services](https://vercel.com/docs/services). This is not a Render deployment and it does not require separate frontend/backend Vercel projects.

## 1. Import the repository into Vercel

1. Push the latest FlowForge source to GitHub. Do not commit `.env`, `.env.local`, database credentials, email passwords, or API keys.
2. In Vercel, select **Add New → Project** and import the GitHub repository.
3. Keep the **project root at the repository root**. Do not set it to `frontend/` or `backend/`; the root `vercel.json` builds both services.
4. If prompted to enable the Vercel Services Beta, enable it. The `vercel.json` routes `/api/*` and `/socket.io/*` to the backend and all remaining paths to the frontend.
5. Create the project before adding Marketplace databases so those integrations can attach their environment variables to it.

## 2. Create/connect MongoDB Atlas

MongoDB is still hosted by Atlas; Vercel does not host the MongoDB database itself.

1. Create an Atlas cluster and a database user with read/write access to the FlowForge database.
2. Set Atlas Network Access to allow Vercel's outbound connections. Vercel's default serverless egress may not have a fixed IP; for a demo this may require `0.0.0.0/0`. Use a strong, unique database password and least-privilege DB user; use fixed egress/secure networking if your plan supports it.
3. Copy the Atlas connection string and use the database name `flowforge_saas`, for example:
   ```text
   mongodb+srv://<db-user>:<encoded-password>@<cluster>.mongodb.net/flowforge_saas?retryWrites=true&w=majority
   ```
4. Do not paste the URI into chat, source files, or GitHub.

## 3. Add Vercel environment variables

In the Vercel project, open **Settings → Environment Variables**. Add secrets server-side; never prefix a secret with `VITE_`.

| Variable | Value |
|---|---|
| `MONGO_URI` | Atlas URI for the `flowforge_saas` database |
| `JWT_SECRET` | Unique random secret, e.g. generate locally with `node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"` |
| `JWT_EXPIRES_IN` | `7d` (or your chosen session duration) |
| `CLIENT_URL` | Your public app URL, e.g. `https://<project>.vercel.app` |
| `CORS_ORIGINS` | Same exact URL, without a trailing slash |
| `EMAIL_PROVIDER` | `resend` (recommended) or `gmail` |
| `EMAIL_FROM` | Sender identity accepted by the selected provider |
| `RESEND_API_KEY` | Resend key, if using Resend; keep secret |
| `GMAIL_USER` | Sender Gmail address, if using Gmail |
| `GMAIL_APP_PASSWORD` | Google App Password, if using Gmail; never use the normal account password |
| `DEV_AUTO_VERIFY` | `false` |
| `REDIS_URL` | Standard `redis://` or `rediss://` connection URL from the Vercel Marketplace Redis integration; needed for cross-instance Socket.IO room broadcasts |

Set the same values for the deployment environments you plan to use, then redeploy after adding/changing them. Vercel provides `VERCEL_URL` as a fallback for the client URL, but setting `CLIENT_URL` to the stable production domain is recommended for email links.

The frontend uses same-origin `/api` and `/socket.io` paths, so leave `VITE_API_URL` and `VITE_SOCKET_URL` unset. This keeps browser traffic on the same shareable Vercel URL.

### Email provider

For Resend, verify a sending domain and configure `RESEND_API_KEY` and `EMAIL_FROM`. For low-volume testing, Gmail SMTP can use a Google App Password. Follow [`GMAIL-OTP-SETUP.md`](GMAIL-OTP-SETUP.md); never put the password in GitHub or share it in chat.

### Redis and real-time updates

Connect a Redis service from the Vercel Marketplace and use its **standard Redis connection URL** for `REDIS_URL` (not just an HTTP REST URL/token pair). The Socket.IO Redis adapter shares room events between separately scaled Vercel instances. Without `REDIS_URL`, the API still works, but real-time room delivery is only local to one function instance and is not reliable across users/instances.

Vercel WebSocket connections can close when a Function reaches its duration limit. The Socket.IO client is configured to reconnect and rejoin project rooms; users may see a brief reconnect during longer sessions. See [Vercel WebSockets](https://vercel.com/docs/functions/websockets).

## 4. Deploy and verify

1. Trigger **Deploy** in Vercel. The `vercel.json` config runs separate service builds but publishes them together under the same project URL.
2. Open `https://<project>.vercel.app/api/health`. Expected response includes `success: true`.
3. Open `https://<project>.vercel.app/api/docs/` to check Swagger.
4. Run the smoke test from the project root:
   ```powershell
   node scripts/smoke-test.mjs https://<project>.vercel.app
   ```
   This uses the same URL for the frontend and API. It creates one throwaway, unverified company record per run; no shared demo account is created.
5. Test the app manually:
   - Register Company A, verify its email, and confirm the first account is Admin.
   - Create a project, invite a colleague, and verify the invite/reset email flow.
   - In another browser/private window, create Company B with another email.
   - Confirm each company sees only its own users, projects, tasks, and notifications.
   - Open the same project from two Company A accounts and verify updates sync; confirm Company B cannot join Company A's project room.

## Existing/legacy MongoDB data

The app uses `flowforge_saas` by default and does not create shared demo users. Do **not** run the legacy migration against a production database unless you have reviewed the source and made a backup. See [`LEGACY-DATA-MIGRATION.md`](LEGACY-DATA-MIGRATION.md). The old `seed` command is intentionally non-destructive.

## Troubleshooting

| Symptom | Check |
|---|---|
| Frontend works but `/api/health` is a Vercel 404 | Project root must be the repository root; confirm Vercel Services is enabled and the root `vercel.json` was included in the deployment. |
| API reports missing `MONGO_URI` or `JWT_SECRET` | Add the variables to the Vercel project and redeploy. Production no longer falls back to a local MongoDB URI or development JWT key. |
| API says it cannot reach MongoDB | Check Atlas Network Access, DB user permissions, the database name, and URL-encoding of special password characters. |
| Emails contain `localhost` links or do not arrive | Set `CLIENT_URL`, then check provider credentials and sender verification. |
| Socket status is Offline | Confirm `/socket.io/*` routes to the backend, the deployment has Fluid Compute/WebSocket support, and browser traffic uses the same Vercel domain. |
| Live updates do not reach users on another instance | Set `REDIS_URL` to the Marketplace Redis connection string and redeploy. A REST URL/token pair alone is not the standard Redis protocol URL. |
| Vercel keeps using old variables | Redeploy after editing environment variables; they are applied to new builds/deployments. |

## What this guide does not do

No Vercel project, deployment, database, Redis service, email provider, or environment variable is created automatically by this source package. Those account-side steps require you to import the repository and configure the providers in your own Vercel dashboard.
