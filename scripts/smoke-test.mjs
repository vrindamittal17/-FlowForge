#!/usr/bin/env node
/**
 * FlowForge production smoke test.
 * Verifies a deployed multi-company FlowForge API (workspace signup, auth state machine, CORS).
 *
 * Usage:
 *   node scripts/smoke-test.mjs https://<project>.vercel.app [frontend-url]
 * For a single-project Vercel deployment, the app URL is both the API and frontend URL.
 *
 * Exit code 0 = all checks passed. Safe to run against production (creates one throwaway
 * account per run; it is left unverified so it cannot log in anywhere).
 */
const API = (process.argv[2] ?? '').replace(/\/$/, '');
const WEB = (process.argv[3] ?? API).replace(/\/$/, '');
if (!API) {
  console.error('Usage: node scripts/smoke-test.mjs <app-url> [frontend-url]');
  process.exit(2);
}

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : '  <-- FAILED ' + extra}`);
  ok ? pass++ : fail++;
};

async function req(method, path, body, headers = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json, text };
}

const email = `smoke+${Date.now()}@example.com`;
const companyName = `Smoke Company ${Date.now()}`;

// 1. Health
const health = await req('GET', '/api/health');
check('GET /api/health -> 200', health.status === 200 && health.json?.success === true);

// 2. Swagger docs
const docs = await fetch(`${API}/api/docs/`);
check('GET /api/docs -> 200 (Swagger UI)', docs.status === 200);

// 3. Register new account -> 201 + needs verification
const reg = await req('POST', '/api/auth/register', { name: 'Smoke Test', companyName, email, password: 'SmokePass123' });
check('POST /api/auth/register creates a company and first Admin', reg.status === 201 && reg.json?.data?.workspaceName === companyName && reg.json?.data?.role === 'admin', `got ${reg.status} ${reg.text.slice(0, 160)}`);

// 4. Duplicate register (unverified) -> 409 EMAIL_UNVERIFIED, code re-issued (repair path)
const dup = await req('POST', '/api/auth/register', { name: 'Smoke Test', companyName, email, password: 'SmokePass123' });
check('POST /api/auth/register (dup, unverified) -> 409 EMAIL_UNVERIFIED', dup.status === 409 && dup.json?.code === 'EMAIL_UNVERIFIED', `got ${dup.status} ${dup.json?.code}`);

// 5. Login before verification -> 403 EMAIL_NOT_VERIFIED
const preLogin = await req('POST', '/api/auth/login', { email, password: 'SmokePass123' });
check('POST /api/auth/login (unverified) -> 403 EMAIL_NOT_VERIFIED', preLogin.status === 403 && preLogin.json?.code === 'EMAIL_NOT_VERIFIED', `got ${preLogin.status} ${preLogin.json?.code}`);

// 6. Protected data requires authentication; every authenticated request is company-scoped.
const unauth = await req('GET', '/api/projects');
check('GET /api/projects without token -> 401', unauth.status === 401, `got ${unauth.status}`);

// 7. CORS preflight from the frontend origin
if (WEB) {
  const pre = await fetch(`${API}/api/auth/login`, {
    method: 'OPTIONS',
    headers: { Origin: WEB, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type,authorization' },
  });
  const allow = pre.headers.get('access-control-allow-origin');
  check(`CORS allows origin ${WEB}`, pre.status < 400 && (allow === WEB || allow === '*'), `allow-origin=${allow}`);

  const page = await fetch(WEB).catch(() => null);
  check('Frontend root responds 200', !!page && page.status === 200);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
