/**
 * QR code service — HMAC-signed generation and time-windowed validation.
 *
 * Business rules:
 *  - QR token: 32 random bytes → hex string
 *  - HMAC-SHA256 of token using QR_SECRET from env
 *  - Active window: scheduled_start − 15 min  →  scheduled_end + 30 min
 *  - Token stored raw in DB; HMAC stored for server-side re-verification
 *  - crypto.timingSafeEqual used for HMAC comparison (prevents timing attacks)
 *  - QR invalidated immediately on session cancellation / check-out
 */

import crypto from 'crypto';
import QRCode from 'qrcode';
import db from '../db.js';
import {
  QR_ACTIVE_BEFORE_MINUTES,
  QR_EXPIRES_AFTER_MINUTES,
} from '@studyhall/shared';
import type { QrCode } from '@studyhall/shared';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getQrSecret(): string {
  return process.env.QR_SECRET ?? 'dev-qr-secret';
}

function computeHmac(token: string): string {
  return crypto.createHmac('sha256', getQrSecret()).update(token).digest('hex');
}

// ---------------------------------------------------------------------------
// generateQRCode
// ---------------------------------------------------------------------------

/**
 * Generate and persist a new QR code record for a session.
 *
 * Returns the DB row data (without a data URL — call generateQRDataUrl
 * separately when you need the visual image).
 *
 * Throws if a QR code already exists for the session (UNIQUE constraint on
 * session_id).  Callers should check for an existing row first.
 */
export function generateQRCode(
  sessionId: string,
  scheduledStart: string,
  scheduledEnd: string,
): { id: string; token: string; hmac: string; activeFrom: string; expiresAt: string } {
  const token = crypto.randomBytes(32).toString('hex');
  const hmac = computeHmac(token);

  const activeFrom = new Date(
    new Date(scheduledStart).getTime() - QR_ACTIVE_BEFORE_MINUTES * 60 * 1000,
  ).toISOString();

  const expiresAt = new Date(
    new Date(scheduledEnd).getTime() + QR_EXPIRES_AFTER_MINUTES * 60 * 1000,
  ).toISOString();

  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO qr_codes (id, session_id, token, hmac, active_from, expires_at, invalidated, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?)`,
  ).run(id, sessionId, token, hmac, activeFrom, expiresAt, now);

  return { id, token, hmac, activeFrom, expiresAt };
}

// ---------------------------------------------------------------------------
// generateQRDataUrl
// ---------------------------------------------------------------------------

/**
 * Encode a { token, hmac } payload into a QR code PNG data URL.
 * This is async because the qrcode library is async.
 */
export async function generateQRDataUrl(token: string, hmac: string): Promise<string> {
  const payload = JSON.stringify({ token, hmac });
  return QRCode.toDataURL(payload);
}

// ---------------------------------------------------------------------------
// validateQR
// ---------------------------------------------------------------------------

/**
 * Validate a QR payload scanned by a tutor.
 *
 * Steps:
 *  1. Parse the JSON payload to extract { token, hmac }.
 *  2. Recompute HMAC server-side and compare with timing-safe equality.
 *  3. Look up the qr_codes row by token + session_id.
 *  4. Assert the code is not invalidated, is within its active window,
 *     and has not expired.
 *
 * Returns the full qr_codes row on success; throws a descriptive Error on failure.
 */
export function validateQR(payload: string, sessionId: string): QrCode {
  let token: string;
  let hmac: string;

  try {
    const parsed = JSON.parse(payload) as { token?: unknown; hmac?: unknown };
    if (typeof parsed.token !== 'string' || typeof parsed.hmac !== 'string') {
      throw new Error('Malformed QR payload');
    }
    token = parsed.token;
    hmac = parsed.hmac;
  } catch {
    throw new Error('Invalid QR payload — could not parse JSON');
  }

  // Timing-safe HMAC comparison
  const expected = computeHmac(token);
  if (expected.length !== hmac.length) {
    throw new Error('Invalid QR code');
  }
  const expectedBuf = Buffer.from(expected, 'hex');
  const hmacBuf = Buffer.from(hmac, 'hex');

  // Both buffers must be exactly 32 bytes (SHA-256 output) to use timingSafeEqual
  if (expectedBuf.length !== 32 || hmacBuf.length !== 32) {
    throw new Error('Invalid QR code');
  }

  if (!crypto.timingSafeEqual(expectedBuf, hmacBuf)) {
    throw new Error('Invalid QR code');
  }

  const qr = db
    .prepare('SELECT * FROM qr_codes WHERE token = ? AND session_id = ?')
    .get(token, sessionId) as QrCode | undefined;

  if (!qr) throw new Error('QR code not found');
  if (qr.invalidated) throw new Error('QR code has been invalidated');

  const now = new Date().toISOString();
  if (now < qr.active_from) throw new Error('QR code is not yet active');
  if (now > qr.expires_at) throw new Error('QR code has expired');

  return qr;
}

// ---------------------------------------------------------------------------
// invalidateQR
// ---------------------------------------------------------------------------

/**
 * Mark a QR code as invalidated (e.g. after check-out or session cancellation).
 */
export function invalidateQR(sessionId: string): void {
  db.prepare('UPDATE qr_codes SET invalidated = 1 WHERE session_id = ?').run(sessionId);
}
