import request from 'supertest';
import { createApp } from '../app';
import { User } from '../models/User';
import { Workspace } from '../models/Workspace';
import { generateVerificationCode, hashCode, codeExpiry } from '../utils/verificationCode';

const app = createApp();

const creds = { name: 'Test User', companyName: 'Test Company', email: 'test@example.com', password: 'Password123' };

describe('POST /api/auth/register — the four email states', () => {
  it('creates a new account and stores only a hashed code', async () => {
    const res = await request(app).post('/api/auth/register').send(creds);
    expect(res.status).toBe(201);
    expect(res.body.code).toBe('REGISTERED_NEEDS_VERIFICATION');

    const user = await User.findOne({ email: creds.email });
    expect(user).toBeTruthy();
    expect(user!.isVerified).toBe(false);
    expect(user!.verificationCode).toMatch(/^[a-f0-9]{64}$/); // sha256 hash, not the raw code
    expect(user!.verificationCodeExpiry!.getTime()).toBeGreaterThan(Date.now());
    expect(user!.role).toBe('admin');
    expect(user!.workspaceId).toBeTruthy();
    const workspace = await Workspace.findById(user!.workspaceId);
    expect(workspace?.name).toBe(creds.companyName);
    expect(res.body.message).not.toMatch(/password/i);
  });

  it('rejects malformed input with 400 and a readable message', async () => {
    const res = await request(app).post('/api/auth/register').send({ name: 'A', email: 'not-an-email', password: '123' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(res.body.message).toEqual(expect.any(String));
  });

  it('returns 409 EMAIL_IN_USE for a verified account', async () => {
    await request(app).post('/api/auth/register').send(creds);
    await User.updateOne({ email: creds.email }, { isVerified: true, verificationCode: null, verificationCodeExpiry: null });

    const res = await request(app).post('/api/auth/register').send(creds);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('EMAIL_IN_USE');
  });

  it('returns 409 EMAIL_UNVERIFIED for an unverified account and keeps one document', async () => {
    await request(app).post('/api/auth/register').send(creds);
    const res = await request(app).post('/api/auth/register').send(creds);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('EMAIL_UNVERIFIED');
    expect(await User.countDocuments({ email: creds.email })).toBe(1);
  });

  it('REPAIRS a stuck account (isVerified:false, null code, null expiry)', async () => {
    await request(app).post('/api/auth/register').send(creds);
    await User.updateOne(
      { email: creds.email },
      { isVerified: false, verificationCode: null, verificationCodeExpiry: null }
    );

    const res = await request(app).post('/api/auth/register').send(creds);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('EMAIL_UNVERIFIED');

    const user = await User.findOne({ email: creds.email });
    expect(user!.verificationCode).toMatch(/^[a-f0-9]{64}$/);
    expect(user!.verificationCodeExpiry!.getTime()).toBeGreaterThan(Date.now());
    expect(await User.countDocuments({ email: creds.email })).toBe(1);
  });

  it('normalises email case so duplicates are detected', async () => {
    await request(app).post('/api/auth/register').send(creds);
    const res = await request(app).post('/api/auth/register').send({ ...creds, email: 'TEST@Example.COM' });
    expect(res.status).toBe(409);
    expect(await User.countDocuments({})).toBe(1);
  });
});

describe('POST /api/auth/verify', () => {
  async function setupWithCode() {
    await request(app).post('/api/auth/register').send(creds);
    const code = '123456';
    await User.updateOne(
      { email: creds.email },
      { verificationCode: hashCode(code), verificationCodeExpiry: codeExpiry() }
    );
    return code;
  }

  it('verifies with the correct code and clears it', async () => {
    const code = await setupWithCode();
    const res = await request(app).post('/api/auth/verify').send({ email: creds.email, code });
    expect(res.status).toBe(200);
    expect(res.body.code).toBe('VERIFIED');
    const user = await User.findOne({ email: creds.email });
    expect(user!.isVerified).toBe(true);
    expect(user!.verificationCode).toBeNull();
  });

  it('rejects an incorrect code with CODE_INVALID', async () => {
    await setupWithCode();
    const res = await request(app).post('/api/auth/verify').send({ email: creds.email, code: '000000' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('CODE_INVALID');
  });

  it('rejects an expired code with CODE_EXPIRED', async () => {
    await setupWithCode();
    await User.updateOne({ email: creds.email }, { verificationCodeExpiry: new Date(Date.now() - 1000) });
    const res = await request(app).post('/api/auth/verify').send({ email: creds.email, code: '123456' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('CODE_EXPIRED');
  });

  it('reports CODE_MISSING for stuck accounts with no code', async () => {
    await request(app).post('/api/auth/register').send(creds);
    await User.updateOne({ email: creds.email }, { verificationCode: null, verificationCodeExpiry: null });
    const res = await request(app).post('/api/auth/verify').send({ email: creds.email, code: '123456' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('CODE_MISSING');
  });
});

describe('POST /api/auth/resend-verification', () => {
  it('repairs a stuck account and returns 200', async () => {
    await request(app).post('/api/auth/register').send(creds);
    await User.updateOne({ email: creds.email }, { verificationCode: null, verificationCodeExpiry: null, lastVerificationSentAt: null });

    const res = await request(app).post('/api/auth/resend-verification').send({ email: creds.email });
    expect(res.status).toBe(200);
    const user = await User.findOne({ email: creds.email });
    expect(user!.verificationCode).toMatch(/^[a-f0-9]{64}$/);
  });

  it('returns 200 for unknown emails (no account enumeration)', async () => {
    const res = await request(app).post('/api/auth/resend-verification').send({ email: 'nobody@example.com' });
    expect(res.status).toBe(200);
  });
});

describe('POST /api/auth/login', () => {
  it('rejects wrong password with 401 INVALID_CREDENTIALS', async () => {
    await request(app).post('/api/auth/register').send(creds);
    await User.updateOne({ email: creds.email }, { isVerified: true });
    const res = await request(app).post('/api/auth/login').send({ email: creds.email, password: 'WrongPass123' });
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('rejects unverified users with 403 EMAIL_NOT_VERIFIED', async () => {
    await request(app).post('/api/auth/register').send(creds);
    const res = await request(app).post('/api/auth/login').send({ email: creds.email, password: creds.password });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('EMAIL_NOT_VERIFIED');
  });

  it('logs in a verified user and returns a working token', async () => {
    await request(app).post('/api/auth/register').send(creds);
    await User.updateOne({ email: creds.email }, { isVerified: true });
    const res = await request(app).post('/api/auth/login').send({ email: creds.email, password: creds.password });
    expect(res.status).toBe(200);
    expect(res.body.data.token).toEqual(expect.any(String));
    expect(res.body.data.user).not.toHaveProperty('password');

    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${res.body.data.token}`);
    expect(me.status).toBe(200);
    expect(me.body.data.email).toBe(creds.email);
  });

  it('never returns the password hash', async () => {
    await request(app).post('/api/auth/register').send(creds);
    await User.updateOne({ email: creds.email }, { isVerified: true });
    const res = await request(app).post('/api/auth/login').send({ email: creds.email, password: creds.password });
    expect(JSON.stringify(res.body)).not.toContain('$2');
  });
});

describe('password reset', () => {
  it('resets the password with a valid code', async () => {
    await request(app).post('/api/auth/register').send(creds);
    await User.updateOne({ email: creds.email }, { isVerified: true });

    const forgot = await request(app).post('/api/auth/forgot-password').send({ email: creds.email });
    expect(forgot.status).toBe(200);

    const user = await User.findOne({ email: creds.email });
    expect(user!.resetPasswordCode).toMatch(/^[a-f0-9]{64}$/);

    // Simulate knowing the code
    await User.updateOne({ email: creds.email }, { resetPasswordCode: hashCode('654321'), resetPasswordExpiry: codeExpiry() });
    const reset = await request(app).post('/api/auth/reset-password').send({ email: creds.email, code: '654321', password: 'NewPassword123' });
    expect(reset.status).toBe(200);

    const login = await request(app).post('/api/auth/login').send({ email: creds.email, password: 'NewPassword123' });
    expect(login.status).toBe(200);
  });
});

describe('verification code helpers', () => {
  it('generates 6-digit codes and stable hashes', () => {
    const code = generateVerificationCode();
    expect(code).toMatch(/^\d{6}$/);
    expect(hashCode(code)).toBe(hashCode(code));
    expect(hashCode(code)).toHaveLength(64);
  });
});
