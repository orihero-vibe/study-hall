import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { authLimiter } from '../middleware/rateLimiter.js';
import { validate } from '../middleware/validate.js';
import { authenticate } from '../middleware/auth.js';
import db from '../db.js';
import { sendOtp, verifyOtp } from '../services/twilio.js';
import { sendPasswordResetEmail } from '../services/sendgrid.js';
import {
  registerSchema,
  loginSchema,
  otpSendSchema,
  otpVerifySchema,
  refreshTokenSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from '@studyhall/shared';
import type { User, PublicUser } from '@studyhall/shared';
import {
  MAX_FAILED_LOGIN_ATTEMPTS,
  LOGIN_LOCKOUT_MINUTES,
  ACCESS_TOKEN_EXPIRES_IN,
  REFRESH_TOKEN_EXPIRES_DAYS,
  OTP_MAX_REQUESTS,
  OTP_RATE_LIMIT_WINDOW_MINUTES,
} from '@studyhall/shared';

const router = Router();

// ============================================================
// HELPERS
// ============================================================

function generateAccessToken(user: Pick<User, 'id' | 'email' | 'role'>): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET is not set');
  return jwt.sign(
    { sub: user.id, email: user.email, role: user.role },
    secret,
    { expiresIn: ACCESS_TOKEN_EXPIRES_IN as jwt.SignOptions['expiresIn'] }
  );
}

function generateRefreshToken(): string {
  return crypto.randomBytes(40).toString('hex');
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    full_name: user.full_name,
    phone: user.phone,
    phone_verified: user.phone_verified,
    status: user.status,
    created_at: user.created_at,
    updated_at: user.updated_at,
  };
}

function storeRefreshToken(userId: string, rawToken: string, deviceInfo?: string): void {
  const now = new Date();
  const expiresAt = new Date(now);
  expiresAt.setDate(expiresAt.getDate() + REFRESH_TOKEN_EXPIRES_DAYS);

  db.prepare(`
    INSERT INTO refresh_tokens (id, user_id, token_hash, device_info, expires_at, revoked, created_at)
    VALUES (?, ?, ?, ?, ?, 0, ?)
  `).run(
    crypto.randomUUID(),
    userId,
    hashToken(rawToken),
    deviceInfo ?? null,
    expiresAt.toISOString(),
    now.toISOString()
  );
}

function checkOtpRateLimit(phone: string): boolean {
  const windowStart = new Date(
    Date.now() - OTP_RATE_LIMIT_WINDOW_MINUTES * 60 * 1000
  ).toISOString();
  const result = db.prepare(`
    SELECT COUNT(*) as count
    FROM otp_rate_limits
    WHERE phone = ? AND sent_at >= ?
  `).get(phone, windowStart) as { count: number };
  return result.count >= OTP_MAX_REQUESTS;
}

function recordOtpSend(phone: string): void {
  db.prepare(
    'INSERT INTO otp_rate_limits (id, phone, sent_at) VALUES (?, ?, ?)'
  ).run(crypto.randomUUID(), phone, new Date().toISOString());
}

function recordLoginAttempt(email: string, success: boolean): void {
  db.prepare(
    'INSERT INTO login_attempts (id, email, attempted_at, success) VALUES (?, ?, ?, ?)'
  ).run(crypto.randomUUID(), email, new Date().toISOString(), success ? 1 : 0);
}

function isLockedOut(email: string): boolean {
  const windowStart = new Date(Date.now() - LOGIN_LOCKOUT_MINUTES * 60 * 1000).toISOString();
  const result = db.prepare(`
    SELECT COUNT(*) as count
    FROM login_attempts
    WHERE email = ? AND attempted_at >= ? AND success = 0
  `).get(email, windowStart) as { count: number };
  return result.count >= MAX_FAILED_LOGIN_ATTEMPTS;
}

// ============================================================
// POST /auth/register
// ============================================================
router.post('/register', authLimiter, validate(registerSchema), async (req: Request, res: Response): Promise<void> => {
  try {
    const { email, password, full_name, phone, role } = req.body;

    // Check email uniqueness
    const existingEmail = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existingEmail) {
      res.status(409).json({ success: false, error: 'Email already registered' });
      return;
    }

    // Check phone uniqueness
    const existingPhone = db.prepare('SELECT id FROM users WHERE phone = ?').get(phone);
    if (existingPhone) {
      res.status(409).json({ success: false, error: 'Phone number already registered' });
      return;
    }

    // Enforce per-phone OTP rate limit before creating the user
    if (checkOtpRateLimit(phone)) {
      res.status(429).json({ success: false, error: 'Too many OTP requests. Try again later.' });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const userId = crypto.randomUUID();
    const now = new Date().toISOString();

    // Insert user
    db.prepare(`
      INSERT INTO users (id, email, password_hash, role, full_name, phone, phone_verified, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 0, 'active', ?, ?)
    `).run(userId, email, passwordHash, role, full_name, phone, now, now);

    // Create role-specific profile
    if (role === 'parent') {
      db.prepare(`
        INSERT INTO parent_profiles (id, full_name, phone, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(userId, full_name, phone, now, now);
    } else if (role === 'tutor') {
      db.prepare(`
        INSERT INTO tutor_profiles (id, full_name, bio, subjects, hourly_rate_cents, photo_url,
          verification_status, checkr_candidate_id, checkr_report_id, rejection_reason,
          stripe_account_id, stripe_account_active, created_at, updated_at)
        VALUES (?, ?, NULL, '[]', 2000, NULL, 'pending_review', NULL, NULL, NULL, NULL, 0, ?, ?)
      `).run(userId, full_name, now, now);
    }

    // Send OTP and record the send
    await sendOtp(phone);
    recordOtpSend(phone);

    res.status(201).json({
      success: true,
      data: {
        user: {
          id: userId,
          email,
          role,
          full_name,
          phone,
          phone_verified: false,
        },
        message: 'OTP sent',
      },
    });
  } catch (err) {
    console.error('[auth/register]', err);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ============================================================
// POST /auth/otp/send
// ============================================================
router.post('/otp/send', authLimiter, validate(otpSendSchema), async (req: Request, res: Response): Promise<void> => {
  try {
    const { phone } = req.body;

    // Enforce per-phone OTP rate limit before any user lookup
    if (checkOtpRateLimit(phone)) {
      res.status(429).json({ success: false, error: 'Too many OTP requests. Try again later.' });
      return;
    }

    const user = db.prepare('SELECT id FROM users WHERE phone = ?').get(phone);
    if (!user) {
      // Don't reveal whether phone exists — still return 200
      res.status(200).json({ success: true, data: { message: 'OTP sent' } });
      return;
    }

    await sendOtp(phone);
    recordOtpSend(phone);

    res.status(200).json({ success: true, data: { message: 'OTP sent' } });
  } catch (err) {
    console.error('[auth/otp/send]', err);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ============================================================
// POST /auth/otp/verify
// ============================================================
router.post('/otp/verify', authLimiter, validate(otpVerifySchema), async (req: Request, res: Response): Promise<void> => {
  try {
    const { phone, code } = req.body;

    const user = db.prepare('SELECT * FROM users WHERE phone = ?').get(phone) as User | undefined;
    if (!user) {
      res.status(404).json({ success: false, error: 'User not found' });
      return;
    }

    const isValid = await verifyOtp(phone, code);
    if (!isValid) {
      res.status(400).json({ success: false, error: 'Invalid or expired OTP code' });
      return;
    }

    // Mark phone as verified
    const now = new Date().toISOString();
    db.prepare('UPDATE users SET phone_verified = 1, updated_at = ? WHERE id = ?').run(now, user.id);

    // Generate tokens
    const accessToken = generateAccessToken(user);
    const rawRefreshToken = generateRefreshToken();
    storeRefreshToken(user.id, rawRefreshToken, req.headers['user-agent']);

    const updatedUser: User = { ...user, phone_verified: 1, updated_at: now };

    res.status(200).json({
      success: true,
      data: {
        access_token: accessToken,
        refresh_token: rawRefreshToken,
        user: toPublicUser(updatedUser),
      },
    });
  } catch (err) {
    console.error('[auth/otp/verify]', err);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ============================================================
// POST /auth/login
// ============================================================
router.post('/login', authLimiter, validate(loginSchema), async (req: Request, res: Response): Promise<void> => {
  try {
    const { email, password } = req.body;

    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as User | undefined;
    if (!user) {
      res.status(401).json({ success: false, error: 'Invalid email or password' });
      return;
    }

    // Check suspension
    if (user.status === 'suspended') {
      res.status(403).json({ success: false, error: 'Account suspended' });
      return;
    }

    if (user.status === 'deleted') {
      res.status(403).json({ success: false, error: 'Account not found' });
      return;
    }

    // Check lockout
    if (isLockedOut(email)) {
      res.status(423).json({
        success: false,
        error: `Account temporarily locked due to too many failed login attempts. Try again in ${LOGIN_LOCKOUT_MINUTES} minutes.`,
      });
      return;
    }

    // Verify password
    const passwordMatch = await bcrypt.compare(password, user.password_hash);
    if (!passwordMatch) {
      recordLoginAttempt(email, false);
      res.status(401).json({ success: false, error: 'Invalid email or password' });
      return;
    }

    // Success — record attempt and generate tokens
    recordLoginAttempt(email, true);

    const accessToken = generateAccessToken(user);
    const rawRefreshToken = generateRefreshToken();
    storeRefreshToken(user.id, rawRefreshToken, req.headers['user-agent']);

    res.status(200).json({
      success: true,
      data: {
        access_token: accessToken,
        refresh_token: rawRefreshToken,
        user: toPublicUser(user),
      },
    });
  } catch (err) {
    console.error('[auth/login]', err);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ============================================================
// POST /auth/refresh
// ============================================================
router.post('/refresh', validate(refreshTokenSchema), (req: Request, res: Response): void => {
  try {
    const { refresh_token: rawToken } = req.body;
    const tokenHash = hashToken(rawToken);
    const now = new Date().toISOString();

    const storedToken = db.prepare(`
      SELECT * FROM refresh_tokens
      WHERE token_hash = ? AND revoked = 0 AND expires_at > ?
    `).get(tokenHash, now) as { id: string; user_id: string; expires_at: string } | undefined;

    if (!storedToken) {
      res.status(401).json({ success: false, error: 'Invalid or expired refresh token' });
      return;
    }

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(storedToken.user_id) as User | undefined;
    if (!user || user.status !== 'active') {
      res.status(401).json({ success: false, error: 'User not found or inactive' });
      return;
    }

    // Rotate refresh token: revoke old, issue new
    db.prepare('UPDATE refresh_tokens SET revoked = 1 WHERE id = ?').run(storedToken.id);

    const accessToken = generateAccessToken(user);
    const newRawRefreshToken = generateRefreshToken();
    storeRefreshToken(user.id, newRawRefreshToken, req.headers['user-agent']);

    res.status(200).json({
      success: true,
      data: {
        access_token: accessToken,
        refresh_token: newRawRefreshToken,
      },
    });
  } catch (err) {
    console.error('[auth/refresh]', err);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ============================================================
// POST /auth/logout
// ============================================================
router.post('/logout', authenticate, validate(refreshTokenSchema), (req: Request, res: Response): void => {
  try {
    const { refresh_token: rawToken } = req.body;
    const tokenHash = hashToken(rawToken);

    db.prepare(`
      UPDATE refresh_tokens SET revoked = 1
      WHERE token_hash = ? AND user_id = ?
    `).run(tokenHash, req.user!.id);

    res.status(200).json({ success: true, data: { message: 'Logged out' } });
  } catch (err) {
    console.error('[auth/logout]', err);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ============================================================
// POST /auth/forgot-password
// ============================================================
router.post('/forgot-password', authLimiter, validate(forgotPasswordSchema), async (req: Request, res: Response): Promise<void> => {
  // Always return 200 — never reveal if email exists
  const GENERIC_RESPONSE = {
    success: true,
    data: { message: 'If that email is registered, a password reset link has been sent.' },
  };

  try {
    const { email } = req.body;

    const user = db.prepare('SELECT id, email FROM users WHERE email = ?').get(email.toLowerCase().trim()) as Pick<User, 'id' | 'email'> | undefined;
    if (!user) {
      res.status(200).json(GENERIC_RESPONSE);
      return;
    }

    // Generate raw token and store hash
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashToken(rawToken);
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString(); // 1 hour

    db.prepare(`
      INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, used, created_at)
      VALUES (?, ?, ?, ?, 0, ?)
    `).run(crypto.randomUUID(), user.id, tokenHash, expiresAt, now);

    await sendPasswordResetEmail(user.email, rawToken);

    res.status(200).json(GENERIC_RESPONSE);
  } catch (err) {
    console.error('[auth/forgot-password]', err);
    // Still return 200 to avoid leaking info
    res.status(200).json(GENERIC_RESPONSE);
  }
});

// ============================================================
// POST /auth/reset-password
// ============================================================
router.post('/reset-password', authLimiter, validate(resetPasswordSchema), async (req: Request, res: Response): Promise<void> => {
  try {
    const { token, newPassword } = req.body;

    const tokenHash = hashToken(token);
    const now = new Date().toISOString();

    const resetRecord = db.prepare(`
      SELECT * FROM password_reset_tokens
      WHERE token_hash = ? AND used = 0 AND expires_at > ?
    `).get(tokenHash, now) as { id: string; user_id: string } | undefined;

    if (!resetRecord) {
      res.status(400).json({ success: false, error: 'Invalid or expired reset token' });
      return;
    }

    // Hash new password
    const passwordHash = await bcrypt.hash(newPassword, 12);

    // Update password and mark token used in a transaction
    const updatePassword = db.transaction(() => {
      db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
        .run(passwordHash, now, resetRecord.user_id);

      db.prepare('UPDATE password_reset_tokens SET used = 1 WHERE id = ?')
        .run(resetRecord.id);

      // Revoke all refresh tokens — force re-login on all devices
      db.prepare('UPDATE refresh_tokens SET revoked = 1 WHERE user_id = ?')
        .run(resetRecord.user_id);
    });

    updatePassword();

    res.status(200).json({ success: true, data: { message: 'Password reset successful' } });
  } catch (err) {
    console.error('[auth/reset-password]', err);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

export default router;
