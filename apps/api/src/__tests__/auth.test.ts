/**
 * auth.test.ts
 *
 * Phase 0 acceptance criteria tests:
 *   FND-M01: Registration
 *   FND-M02: Authentication
 *   FND-M03: Session Management
 *   FND-03:  API Foundation
 */

import request from 'supertest';
import crypto from 'crypto';
import app from '../app';
import db from '../db';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

let userCounter = 0;

function uniqueUser(role: 'parent' | 'tutor' | 'admin' = 'parent') {
  userCounter += 1;
  return {
    email: `user${userCounter}@example.com`,
    password: 'Password123!',
    full_name: `Test User ${userCounter}`,
    phone: `+1555000${String(userCounter).padStart(4, '0')}`,
    role,
  };
}

/** Register a user and return the response body */
async function registerUser(overrides: Partial<ReturnType<typeof uniqueUser>> = {}) {
  const payload = { ...uniqueUser(), ...overrides };
  const res = await request(app).post('/auth/register').send(payload);
  return { res, payload };
}

/** Register then log in; returns { accessToken, refreshToken, user } */
async function registerAndLogin(role: 'parent' | 'tutor' = 'parent') {
  const { payload } = await registerUser({ role });
  const loginRes = await request(app)
    .post('/auth/login')
    .send({ email: payload.email, password: payload.password });
  return {
    payload,
    accessToken: loginRes.body.data.access_token as string,
    refreshToken: loginRes.body.data.refresh_token as string,
    user: loginRes.body.data.user,
  };
}

/** Clear transient tables between test groups so they don't affect each other */
function clearLoginAttempts(email: string) {
  db.prepare('DELETE FROM login_attempts WHERE email = ?').run(email);
}

// ---------------------------------------------------------------------------
// FND-03: API Foundation
// ---------------------------------------------------------------------------

describe('FND-03: API Foundation', () => {
  it('GET /health returns 200 with status ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.timestamp).toBeDefined();
  });

  it('rate limiting returns 429 after threshold', async () => {
    // Create a minimal express app with a very low rate limit to verify
    // the rate limiter middleware itself works correctly without impacting
    // other tests (which run with NODE_ENV=test, disabling global limiters).
    const express = require('express');
    const rateLimit = require('express-rate-limit');
    const miniApp = express();
    miniApp.use(
      rateLimit({
        windowMs: 60 * 1000,
        max: 2,
        message: { success: false, error: 'Too many requests.' },
      }),
    );
    miniApp.get('/ping', (_req: any, res: any) => res.json({ ok: true }));

    const r1 = await request(miniApp).get('/ping');
    const r2 = await request(miniApp).get('/ping');
    const r3 = await request(miniApp).get('/ping');

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(429);
  });

  it('unknown route returns 404', async () => {
    const res = await request(app).get('/nonexistent-route-xyz');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// FND-M01: Registration
// ---------------------------------------------------------------------------

describe('FND-M01: Registration', () => {
  it('POST /auth/register with valid parent data returns 201 with user object', async () => {
    const { res, payload } = await registerUser({ role: 'parent' });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user).toMatchObject({
      email: payload.email,
      role: 'parent',
      full_name: payload.full_name,
      phone: payload.phone,
      phone_verified: false,
    });
    expect(res.body.data.user.id).toBeDefined();
    expect(res.body.data.message).toBe('OTP sent');
  });

  it('POST /auth/register with valid tutor data returns 201 with user object', async () => {
    const { res, payload } = await registerUser({ role: 'tutor' });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.role).toBe('tutor');
    expect(res.body.data.user.email).toBe(payload.email);
  });

  it('POST /auth/register creates parent_profiles row for parent role', async () => {
    const { res } = await registerUser({ role: 'parent' });
    const userId = res.body.data.user.id;

    const profile = db.prepare('SELECT * FROM parent_profiles WHERE id = ?').get(userId) as
      | { id: string; full_name: string }
      | undefined;

    expect(profile).toBeDefined();
    expect(profile!.id).toBe(userId);
  });

  it('POST /auth/register creates tutor_profiles row for tutor role', async () => {
    const { res } = await registerUser({ role: 'tutor' });
    const userId = res.body.data.user.id;

    const profile = db
      .prepare('SELECT * FROM tutor_profiles WHERE id = ?')
      .get(userId) as { id: string; verification_status: string } | undefined;

    expect(profile).toBeDefined();
    expect(profile!.id).toBe(userId);
    expect(profile!.verification_status).toBe('pending_review');
  });

  it('POST /auth/register with duplicate email returns 409', async () => {
    const { payload } = await registerUser();
    const res = await request(app)
      .post('/auth/register')
      .send({ ...uniqueUser(), email: payload.email });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toMatch(/email/i);
  });

  it('POST /auth/register with duplicate phone returns 409', async () => {
    const { payload } = await registerUser();
    const res = await request(app)
      .post('/auth/register')
      .send({ ...uniqueUser(), phone: payload.phone });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toMatch(/phone/i);
  });

  it('POST /auth/register with missing email returns 400 (Zod validation)', async () => {
    const res = await request(app).post('/auth/register').send({
      password: 'Password123!',
      full_name: 'Test User',
      phone: '+15550001234',
      role: 'parent',
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toBe('Validation failed');
  });

  it('POST /auth/register with invalid email format returns 400', async () => {
    const res = await request(app).post('/auth/register').send({
      email: 'not-an-email',
      password: 'Password123!',
      full_name: 'Test User',
      phone: '+15550001234',
      role: 'parent',
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('POST /auth/register with password shorter than 8 chars returns 400', async () => {
    const res = await request(app).post('/auth/register').send({
      email: 'shortpass@example.com',
      password: 'short',
      full_name: 'Test User',
      phone: '+15550009999',
      role: 'parent',
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('POST /auth/register with invalid role returns 400', async () => {
    const res = await request(app).post('/auth/register').send({
      email: 'badrole@example.com',
      password: 'Password123!',
      full_name: 'Test User',
      phone: '+15550008888',
      role: 'superadmin',
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// FND-M01 (cont.): OTP Verification
// ---------------------------------------------------------------------------

describe('FND-M01: OTP Verification', () => {
  it('POST /auth/otp/verify with correct code (123456 in dev mode) returns tokens and marks phone_verified', async () => {
    const { res: regRes, payload } = await registerUser();
    expect(regRes.status).toBe(201);

    const verifyRes = await request(app).post('/auth/otp/verify').send({
      phone: payload.phone,
      code: '123456',
    });

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.success).toBe(true);
    expect(verifyRes.body.data.access_token).toBeDefined();
    expect(verifyRes.body.data.refresh_token).toBeDefined();
    // SQLite stores booleans as integers — the API returns the raw value (1 = true)
    expect(verifyRes.body.data.user.phone_verified).toBeTruthy();
  });

  it('POST /auth/otp/verify with wrong code returns 400', async () => {
    const { res: regRes, payload } = await registerUser();
    expect(regRes.status).toBe(201);

    const verifyRes = await request(app).post('/auth/otp/verify').send({
      phone: payload.phone,
      code: '000000',
    });

    expect(verifyRes.status).toBe(400);
    expect(verifyRes.body.success).toBe(false);
    expect(verifyRes.body.error).toMatch(/invalid|expired/i);
  });

  it('POST /auth/otp/verify for unknown phone returns 404', async () => {
    const verifyRes = await request(app).post('/auth/otp/verify').send({
      phone: '+19995550001',
      code: '123456',
    });

    expect(verifyRes.status).toBe(404);
    expect(verifyRes.body.success).toBe(false);
  });

  it('POST /auth/otp/verify with non-6-digit code returns 400 (Zod validation)', async () => {
    const verifyRes = await request(app).post('/auth/otp/verify').send({
      phone: '+15550001111',
      code: '12345', // 5 digits
    });

    expect(verifyRes.status).toBe(400);
    expect(verifyRes.body.success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// FND-M02: Authentication (Login)
// ---------------------------------------------------------------------------

describe('FND-M02: Authentication — Login', () => {
  it('POST /auth/login with valid credentials returns 200 with access_token and refresh_token', async () => {
    const { payload } = await registerUser();

    const res = await request(app)
      .post('/auth/login')
      .send({ email: payload.email, password: payload.password });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.access_token).toBeDefined();
    expect(res.body.data.refresh_token).toBeDefined();
    expect(res.body.data.user.email).toBe(payload.email);
    expect(res.body.data.user.role).toBe(payload.role);
    // password_hash must never be returned
    expect(res.body.data.user.password_hash).toBeUndefined();
  });

  it('POST /auth/login with wrong password returns 401', async () => {
    const { payload } = await registerUser();
    clearLoginAttempts(payload.email);

    const res = await request(app)
      .post('/auth/login')
      .send({ email: payload.email, password: 'WrongPassword!' });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('POST /auth/login with non-existent email returns 401', async () => {
    const res = await request(app)
      .post('/auth/login')
      .send({ email: 'ghost@example.com', password: 'Password123!' });

    // Implementation returns 401 for "user not found" — same status as wrong password
    // so that enumeration of registered emails is not possible via status codes.
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('POST /auth/login with suspended user returns 403', async () => {
    const { payload } = await registerUser();

    // Suspend the user directly in DB
    db.prepare("UPDATE users SET status = 'suspended' WHERE email = ?").run(payload.email);

    const res = await request(app)
      .post('/auth/login')
      .send({ email: payload.email, password: payload.password });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toMatch(/suspended/i);

    // Restore user status
    db.prepare("UPDATE users SET status = 'active' WHERE email = ?").run(payload.email);
  });

  it('POST /auth/login locks out after 5 failed attempts and returns 423', async () => {
    const { payload } = await registerUser();
    clearLoginAttempts(payload.email);

    // Make 5 failed login attempts
    for (let i = 0; i < 5; i++) {
      await request(app)
        .post('/auth/login')
        .send({ email: payload.email, password: 'WrongPassword!' });
    }

    // 6th attempt should be locked out
    const res = await request(app)
      .post('/auth/login')
      .send({ email: payload.email, password: payload.password });

    // 423 Locked — per the business rule: 5 failed attempts → 15-minute lockout
    expect(res.status).toBe(423);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toMatch(/locked|too many/i);

    // Cleanup
    clearLoginAttempts(payload.email);
  });

  it('POST /auth/login with missing email returns 400 (Zod validation)', async () => {
    const res = await request(app)
      .post('/auth/login')
      .send({ password: 'Password123!' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('POST /auth/login with missing password returns 400 (Zod validation)', async () => {
    const res = await request(app)
      .post('/auth/login')
      .send({ email: 'test@example.com' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// FND-M03: Session Management
// ---------------------------------------------------------------------------

describe('FND-M03: Session Management — Refresh Tokens', () => {
  it('POST /auth/refresh with valid token returns new access_token and rotated refresh_token', async () => {
    const { refreshToken } = await registerAndLogin();

    const res = await request(app)
      .post('/auth/refresh')
      .send({ refresh_token: refreshToken });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.access_token).toBeDefined();
    expect(res.body.data.refresh_token).toBeDefined();
    // New refresh token should be different (rotation)
    expect(res.body.data.refresh_token).not.toBe(refreshToken);
  });

  it('POST /auth/refresh with revoked token returns 401', async () => {
    const { refreshToken } = await registerAndLogin();

    // Use the token once (rotates and revokes original)
    await request(app).post('/auth/refresh').send({ refresh_token: refreshToken });

    // Attempt to reuse the original (now revoked) token
    const res = await request(app)
      .post('/auth/refresh')
      .send({ refresh_token: refreshToken });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('POST /auth/refresh with completely fabricated token returns 401', async () => {
    const fakeToken = crypto.randomBytes(40).toString('hex');

    const res = await request(app)
      .post('/auth/refresh')
      .send({ refresh_token: fakeToken });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('POST /auth/refresh with expired token returns 401', async () => {
    const { payload } = await registerUser();

    // Manually insert a refresh token that is already expired
    const expiredToken = crypto.randomBytes(40).toString('hex');
    const expiredHash = crypto.createHash('sha256').update(expiredToken).digest('hex');
    const userId = (db.prepare('SELECT id FROM users WHERE email = ?').get(payload.email) as { id: string }).id;
    const pastDate = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(); // 24h ago

    db.prepare(`
      INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, revoked, created_at)
      VALUES (?, ?, ?, ?, 0, ?)
    `).run(crypto.randomUUID(), userId, expiredHash, pastDate, new Date().toISOString());

    const res = await request(app)
      .post('/auth/refresh')
      .send({ refresh_token: expiredToken });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });
});

describe('FND-M03: Session Management — Logout', () => {
  it('POST /auth/logout revokes the refresh token', async () => {
    const { accessToken, refreshToken } = await registerAndLogin();

    // Logout
    const logoutRes = await request(app)
      .post('/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ refresh_token: refreshToken });

    expect(logoutRes.status).toBe(200);
    expect(logoutRes.body.success).toBe(true);

    // Subsequent refresh with the revoked token should fail
    const refreshRes = await request(app)
      .post('/auth/refresh')
      .send({ refresh_token: refreshToken });

    expect(refreshRes.status).toBe(401);
  });

  it('POST /auth/logout without Authorization header returns 401', async () => {
    const res = await request(app)
      .post('/auth/logout')
      .send({ refresh_token: 'sometoken' });

    expect(res.status).toBe(401);
  });
});

describe('FND-M03: Session Management — Forgot / Reset Password', () => {
  it('POST /auth/forgot-password returns 200 regardless of whether email exists', async () => {
    // With a real registered email
    const { payload } = await registerUser();
    const res1 = await request(app)
      .post('/auth/forgot-password')
      .send({ email: payload.email });

    expect(res1.status).toBe(200);
    expect(res1.body.success).toBe(true);

    // With a non-existent email — must also return 200
    const res2 = await request(app)
      .post('/auth/forgot-password')
      .send({ email: 'ghost-never-registered@example.com' });

    expect(res2.status).toBe(200);
    expect(res2.body.success).toBe(true);
  });

  it('POST /auth/reset-password with valid token updates password and allows new login', async () => {
    const { payload } = await registerUser();
    const userId = (
      db.prepare('SELECT id FROM users WHERE email = ?').get(payload.email) as { id: string }
    ).id;

    // Issue a valid reset token manually
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, used, created_at)
      VALUES (?, ?, ?, ?, 0, ?)
    `).run(crypto.randomUUID(), userId, tokenHash, expiresAt, now);

    const newPassword = 'NewPassword456!';
    const resetRes = await request(app).post('/auth/reset-password').send({
      token: rawToken,
      newPassword,
    });

    expect(resetRes.status).toBe(200);
    expect(resetRes.body.success).toBe(true);

    // Old password should no longer work
    const oldLoginRes = await request(app)
      .post('/auth/login')
      .send({ email: payload.email, password: payload.password });
    expect(oldLoginRes.status).toBe(401);

    // New password should work
    const newLoginRes = await request(app)
      .post('/auth/login')
      .send({ email: payload.email, password: newPassword });
    expect(newLoginRes.status).toBe(200);
    expect(newLoginRes.body.data.access_token).toBeDefined();
  });

  it('POST /auth/reset-password with invalid token returns 400', async () => {
    const res = await request(app).post('/auth/reset-password').send({
      token: 'completely-invalid-token',
      newPassword: 'NewPassword456!',
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toMatch(/invalid|expired/i);
  });

  it('POST /auth/reset-password with expired token returns 400', async () => {
    const { payload } = await registerUser();
    const userId = (
      db.prepare('SELECT id FROM users WHERE email = ?').get(payload.email) as { id: string }
    ).id;

    // Insert an already-expired reset token
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiredAt = new Date(Date.now() - 60 * 60 * 1000).toISOString(); // 1 hour ago
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, used, created_at)
      VALUES (?, ?, ?, ?, 0, ?)
    `).run(crypto.randomUUID(), userId, tokenHash, expiredAt, now);

    const res = await request(app).post('/auth/reset-password').send({
      token: rawToken,
      newPassword: 'NewPassword456!',
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('POST /auth/reset-password with already-used token returns 400', async () => {
    const { payload } = await registerUser();
    const userId = (
      db.prepare('SELECT id FROM users WHERE email = ?').get(payload.email) as { id: string }
    ).id;

    // Insert a token that is already marked used
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, used, created_at)
      VALUES (?, ?, ?, ?, 1, ?)
    `).run(crypto.randomUUID(), userId, tokenHash, expiresAt, now);

    const res = await request(app).post('/auth/reset-password').send({
      token: rawToken,
      newPassword: 'NewPassword456!',
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('POST /auth/reset-password with password shorter than 8 chars returns 400', async () => {
    const res = await request(app).post('/auth/reset-password').send({
      token: 'sometoken',
      newPassword: 'short',
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('POST /auth/reset-password revokes all existing refresh tokens', async () => {
    const { payload, refreshToken } = await registerAndLogin();
    const userId = (
      db.prepare('SELECT id FROM users WHERE email = ?').get(payload.email) as { id: string }
    ).id;

    // Issue a valid reset token
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, used, created_at)
      VALUES (?, ?, ?, ?, 0, ?)
    `).run(crypto.randomUUID(), userId, tokenHash, expiresAt, now);

    await request(app).post('/auth/reset-password').send({
      token: rawToken,
      newPassword: 'NewPassword789!',
    });

    // The previously valid refresh token should now be revoked
    const refreshRes = await request(app)
      .post('/auth/refresh')
      .send({ refresh_token: refreshToken });

    expect(refreshRes.status).toBe(401);
  });
});
