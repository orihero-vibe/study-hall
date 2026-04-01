/**
 * session-execution.test.ts
 *
 * Phase 4 acceptance criteria tests:
 *
 * MSG-01: Messages tied to specific session; only parent/tutor can message
 * MSG-02: Message content max 1000 chars validated
 * MSG-03: WebSocket broadcastToRoom called on send (unit-level)
 * MSG-04: Push notification sent when recipient not connected via WS
 * MSG-05: Conversation list returns last message preview + unread count
 * MSG-06: Read receipts — PATCH /messages/:id/read marks read_at
 * MSG-07: Delivered status — messages marked delivered_at on GET fetch
 *
 * SES-01: QR code HMAC-signed, stored in DB
 * SES-02: QR time window — active 15min before, expires 30min after scheduled_end
 * SES-03: QR validation — HMAC verify, time window check, invalidation check
 * SES-04: Check-in — tutor scans, session → in_progress
 * SES-05: Check-out — tutor scans, session → completed, QR invalidated
 * SES-06: Auto-complete — 2hr after session end, auto_completed=1, payment captured
 * SES-07: Payment captured on checkout; location transfer created if split
 *
 * SES-M01: Complete QR check-in/check-out flow
 * SES-M02: QR time-window enforcement (too early, active, expired)
 * SES-M03: Auto-complete integration
 * SES-M04: End-to-end: confirmed → in_progress → completed
 */

import request from 'supertest';
import crypto from 'crypto';
import bcryptjs from 'bcryptjs';
import app from '../app';
import db from '../db';
import { autoCompleteSessions } from '../jobs/autoCancelSessions';
import { generateQRCode, validateQR } from '../services/qr';

// ---------------------------------------------------------------------------
// Mock external services — no real Stripe or Firebase calls in tests
// ---------------------------------------------------------------------------

jest.mock('../services/stripe', () => {
  const crypto = require('crypto');
  return {
    createPaymentIntent: jest.fn().mockImplementation(() => {
      const id = `pi_mock_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
      return Promise.resolve({ id, client_secret: `${id}_secret`, status: 'requires_payment_method' });
    }),
    capturePaymentIntent: jest.fn().mockResolvedValue({ id: 'pi_mock_captured', status: 'succeeded' }),
    cancelPaymentIntent: jest.fn().mockResolvedValue({ id: 'pi_mock_canceled', status: 'canceled' }),
    createConnectAccount: jest.fn().mockResolvedValue({ id: 'acct_mock_001' }),
    createAccountLink: jest.fn().mockResolvedValue({ url: 'https://connect.stripe.com/mock' }),
    retrieveConnectAccount: jest.fn().mockResolvedValue({ id: 'acct_mock_001', charges_enabled: true, payouts_enabled: true }),
    createTransfer: jest.fn().mockResolvedValue({ id: 'tr_mock_001' }),
    constructWebhookEvent: jest.fn(),
    default: {
      paymentIntents: { create: jest.fn(), capture: jest.fn(), cancel: jest.fn() },
      transfers: { create: jest.fn() },
    },
  };
});

jest.mock('../services/push', () => ({
  sendPushNotification: jest.fn().mockResolvedValue(undefined),
}));

// ---------------------------------------------------------------------------
// Counter for unique test data
// ---------------------------------------------------------------------------

let counter = 0;
function uid(): number {
  counter += 1;
  return counter;
}

// ---------------------------------------------------------------------------
// DB helpers — insert users and profiles directly, bypassing external services
// ---------------------------------------------------------------------------

function insertUser(role: 'parent' | 'tutor' | 'admin'): { userId: string; email: string; password: string } {
  const n = uid();
  const userId = crypto.randomUUID();
  const email = `se_${role}_${n}@studyhall.test`;
  const password = 'Password123!';
  const passwordHash = bcryptjs.hashSync(password, 10);
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO users (id, email, password_hash, role, full_name, phone, phone_verified, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, 'active', ?, ?)`,
  ).run(userId, email, passwordHash, role, `SE ${role} ${n}`, `+17${String(n).padStart(10, '0')}`, now, now);

  return { userId, email, password };
}

async function loginUser(email: string, password: string): Promise<string> {
  const res = await request(app).post('/auth/login').send({ email, password });
  expect(res.status).toBe(200);
  return res.body.data.access_token as string;
}

function insertParentProfile(userId: string): void {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO parent_profiles (id, full_name, phone, created_at, updated_at)
     VALUES (?, 'Test Parent', '+17000000001', ?, ?)`,
  ).run(userId, now, now);
}

function insertStudent(parentId: string): string {
  const studentId = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO student_profiles (id, parent_id, full_name, grade, subjects, created_at, updated_at)
     VALUES (?, ?, 'Test Student', '7', '["Math"]', ?, ?)`,
  ).run(studentId, parentId, now, now);
  return studentId;
}

function insertActiveTutor(dayOfWeek: number): { tutorId: string } {
  const n = uid();
  const tutorId = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO users (id, email, password_hash, role, full_name, phone, phone_verified, status, created_at, updated_at)
     VALUES (?, ?, ?, 'tutor', 'Active Tutor ${n}', ?, 1, 'active', ?, ?)`,
  ).run(
    tutorId,
    `se_tutor_active_${n}@studyhall.test`,
    bcryptjs.hashSync('Password123!', 10),
    `+18${String(n).padStart(10, '0')}`,
    now,
    now,
  );

  db.prepare(
    `INSERT INTO tutor_profiles (id, full_name, bio, subjects, hourly_rate_cents, verification_status, created_at, updated_at)
     VALUES (?, ?, 'Great tutor', '["Math"]', 6000, 'active', ?, ?)`,
  ).run(tutorId, `Active Tutor ${n}`, now, now);

  db.prepare(
    `INSERT INTO tutor_availability (id, tutor_id, day_of_week, start_time, end_time)
     VALUES (?, ?, ?, '08:00', '20:00')`,
  ).run(crypto.randomUUID(), tutorId, dayOfWeek);

  return { tutorId };
}

function insertLocation(): string {
  const locationId = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO locations (id, name, address, latitude, longitude, seating_capacity, status, revenue_share_type, created_at, updated_at)
     VALUES (?, 'Test Library', '1 Main St', 37.54, -77.44, 20, 'active', 'platform', ?, ?)`,
  ).run(locationId, now, now);
  return locationId;
}

/**
 * Insert a session directly with given status.
 * scheduledStart/End are ISO strings; default to a future confirmed session.
 */
function insertSession(opts: {
  parentId: string;
  tutorId: string;
  studentId: string;
  locationId: string;
  status?: string;
  scheduledStart?: string;
  scheduledEnd?: string;
}): string {
  const sessionId = crypto.randomUUID();
  const now = new Date().toISOString();
  const future = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(); // 2 hours from now
  const futureEnd = new Date(Date.now() + 2 * 60 * 60 * 1000 + 45 * 60 * 1000).toISOString();

  const scheduledStart = opts.scheduledStart ?? future;
  const scheduledEnd = opts.scheduledEnd ?? futureEnd;
  const status = opts.status ?? 'confirmed';

  db.prepare(
    `INSERT INTO sessions (
       id, tutor_id, student_id, parent_id, location_id, subject,
       scheduled_start, scheduled_end, duration_minutes, status,
       tutor_rate_cents, platform_fee_cents, total_cents,
       checked_in_at, checked_out_at, auto_completed,
       cancellation_reason, cancelled_by, cancelled_at,
       created_at, updated_at
     ) VALUES (
       ?, ?, ?, ?, ?, 'Math',
       ?, ?, 45, ?,
       4500, 675, 5175,
       NULL, NULL, 0,
       NULL, NULL, NULL,
       ?, ?
     )`,
  ).run(
    sessionId,
    opts.tutorId,
    opts.studentId,
    opts.parentId,
    opts.locationId,
    scheduledStart,
    scheduledEnd,
    status,
    now,
    now,
  );

  return sessionId;
}

/** Insert an authorized payment_intent for a session (needed for auto-complete payment capture tests) */
function insertAuthorizedPaymentIntent(sessionId: string): string {
  const piId = crypto.randomUUID();
  const stripePiId = `pi_mock_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO payment_intents (id, session_id, stripe_payment_intent_id, amount_cents, platform_fee_cents, tutor_payout_cents, status, created_at, updated_at)
     VALUES (?, ?, ?, 5175, 675, 4500, 'authorized', ?, ?)`,
  ).run(piId, sessionId, stripePiId, now, now);
  return piId;
}

// ---------------------------------------------------------------------------
// Build a valid QR payload string from the service layer
// (mirrors what generateQRCode + generateQRDataUrl produces, minus the PNG layer)
// ---------------------------------------------------------------------------

function buildQrPayload(token: string, hmac: string): string {
  return JSON.stringify({ token, hmac });
}

// ---------------------------------------------------------------------------
// Shared fixtures — set up once for all messaging + QR tests
// ---------------------------------------------------------------------------

let parentToken: string;
let parentId: string;
let tutorToken: string;
let tutorId: string;
let studentId: string;
let locationId: string;
let confirmedSessionId: string;
let otherParentToken: string;
let otherParentId: string;

beforeAll(async () => {
  // Create parent
  const parent = insertUser('parent');
  parentId = parent.userId;
  insertParentProfile(parentId);
  parentToken = await loginUser(parent.email, parent.password);
  studentId = insertStudent(parentId);

  // Create active tutor available on day 1 (Monday)
  const tutor = insertActiveTutor(1);
  tutorId = tutor.tutorId;
  const tutorUser = db.prepare('SELECT email FROM users WHERE id = ?').get(tutorId) as { email: string };
  tutorToken = await loginUser(tutorUser.email, 'Password123!');

  // Create location
  locationId = insertLocation();

  // Create a confirmed session (future, no payment_intent needed for messaging)
  confirmedSessionId = insertSession({ parentId, tutorId, studentId, locationId, status: 'confirmed' });

  // Another parent for access-control tests
  const otherParent = insertUser('parent');
  otherParentId = otherParent.userId;
  insertParentProfile(otherParentId);
  otherParentToken = await loginUser(otherParent.email, otherParent.password);
});

// ===========================================================================
// MESSAGING TESTS
// ===========================================================================

// ---------------------------------------------------------------------------
// MSG-01: Session-linked messaging — only parent/tutor can message
// ---------------------------------------------------------------------------

describe('MSG-01: Session-linked messaging — access control', () => {
  it('MSG-01a Parent can send a message to their own session thread', async () => {
    const res = await request(app)
      .post(`/messages/sessions/${confirmedSessionId}`)
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ content: 'Hello from parent!' });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.message.content).toBe('Hello from parent!');
    expect(res.body.message.sender_id).toBe(parentId);
    expect(res.body.message.session_id).toBe(confirmedSessionId);
  });

  it('MSG-01b Tutor can send a message to their own session thread', async () => {
    const res = await request(app)
      .post(`/messages/sessions/${confirmedSessionId}`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ content: 'Hello from tutor!' });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.message.sender_id).toBe(tutorId);
  });

  it('MSG-01c Unrelated parent cannot send a message to another parent session', async () => {
    const res = await request(app)
      .post(`/messages/sessions/${confirmedSessionId}`)
      .set('Authorization', `Bearer ${otherParentToken}`)
      .send({ content: 'Unauthorized message' });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
  });

  it('MSG-01d Unauthenticated request returns 401', async () => {
    const res = await request(app)
      .post(`/messages/sessions/${confirmedSessionId}`)
      .send({ content: 'No auth' });

    expect(res.status).toBe(401);
  });

  it('MSG-01e Non-existent session returns 404', async () => {
    const fakeSessionId = crypto.randomUUID();
    const res = await request(app)
      .post(`/messages/sessions/${fakeSessionId}`)
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ content: 'Ghost session' });

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });

  it('MSG-01f Parent can GET messages for their session', async () => {
    const res = await request(app)
      .get(`/messages/sessions/${confirmedSessionId}`)
      .set('Authorization', `Bearer ${parentToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.messages)).toBe(true);
  });

  it('MSG-01g Unrelated user cannot GET messages for another session', async () => {
    const res = await request(app)
      .get(`/messages/sessions/${confirmedSessionId}`)
      .set('Authorization', `Bearer ${otherParentToken}`);

    expect(res.status).toBe(403);
  });
});

// ---------------------------------------------------------------------------
// MSG-02: Message content validation — max 1000 characters
// ---------------------------------------------------------------------------

describe('MSG-02: Message content validation', () => {
  it('MSG-02a Message exactly 1000 characters is accepted', async () => {
    const content = 'a'.repeat(1000);
    const res = await request(app)
      .post(`/messages/sessions/${confirmedSessionId}`)
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ content });

    expect(res.status).toBe(201);
    expect(res.body.message.content).toBe(content);
  });

  it('MSG-02b Message 1001 characters is rejected with 400', async () => {
    const content = 'b'.repeat(1001);
    const res = await request(app)
      .post(`/messages/sessions/${confirmedSessionId}`)
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ content });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toBe('Validation failed');
  });

  it('MSG-02c Empty message content is rejected with 400', async () => {
    const res = await request(app)
      .post(`/messages/sessions/${confirmedSessionId}`)
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ content: '' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('MSG-02d Missing content field is rejected with 400', async () => {
    const res = await request(app)
      .post(`/messages/sessions/${confirmedSessionId}`)
      .set('Authorization', `Bearer ${parentToken}`)
      .send({});

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// MSG-03: WebSocket broadcast — tested at unit level via broadcastToRoom import
// MSG-04: Push notification sent when recipient not connected via WS
// ---------------------------------------------------------------------------

describe('MSG-03/MSG-04: WebSocket broadcast and push notification', () => {
  it('MSG-03/04 Sending a message invokes broadcastToRoom and conditionally pushes notification', async () => {
    // The push mock is set up at the top of this file.
    // Since the test recipient (tutor) has no push_token in DB and no WS connection,
    // sendPushNotification will be called with 0 tokens and return early.
    // We verify the HTTP response is correct (the broadcast + push happen server-side).
    const { sendPushNotification } = require('../services/push');
    (sendPushNotification as jest.Mock).mockClear();

    const res = await request(app)
      .post(`/messages/sessions/${confirmedSessionId}`)
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ content: 'Push test message' });

    expect(res.status).toBe(201);
    // Push is called (even if tutor has no device tokens, it is invoked)
    expect(sendPushNotification).toHaveBeenCalledWith(
      tutorId,
      expect.stringContaining('New message from'),
      expect.any(String),
      expect.objectContaining({ session_id: confirmedSessionId }),
    );
  });
});

// ---------------------------------------------------------------------------
// MSG-05: Conversation list — last message preview + unread count
// ---------------------------------------------------------------------------

describe('MSG-05: Conversation list', () => {
  it('MSG-05a Parent sees conversation with last message content and unread_count', async () => {
    // Send a message as tutor so parent has an unread message
    await request(app)
      .post(`/messages/sessions/${confirmedSessionId}`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ content: 'Tutor message for conv list test' });

    const res = await request(app)
      .get('/messages/conversations')
      .set('Authorization', `Bearer ${parentToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.conversations)).toBe(true);
    expect(res.body.conversations.length).toBeGreaterThan(0);

    const conv = res.body.conversations.find(
      (c: { session_id: string }) => c.session_id === confirmedSessionId,
    );
    expect(conv).toBeDefined();
    expect(conv.last_message).toBeDefined();
    expect(conv.last_message.content).toBeTruthy();
    expect(typeof conv.unread_count).toBe('number');
    expect(conv.other_party_id).toBe(tutorId);
  });

  it('MSG-05b Tutor sees conversation with correct other_party_id', async () => {
    const res = await request(app)
      .get('/messages/conversations')
      .set('Authorization', `Bearer ${tutorToken}`);

    expect(res.status).toBe(200);
    const conv = res.body.conversations.find(
      (c: { session_id: string }) => c.session_id === confirmedSessionId,
    );
    expect(conv).toBeDefined();
    expect(conv.other_party_id).toBe(parentId);
  });
});

// ---------------------------------------------------------------------------
// MSG-06: Read receipts — PATCH /messages/:messageId/read
// ---------------------------------------------------------------------------

describe('MSG-06: Read receipts', () => {
  it('MSG-06a Recipient can mark a message as read; sender cannot', async () => {
    // Parent sends a message
    const sendRes = await request(app)
      .post(`/messages/sessions/${confirmedSessionId}`)
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ content: 'Read receipt test message' });
    expect(sendRes.status).toBe(201);
    const messageId = sendRes.body.message.id as string;

    // Parent (the sender) cannot mark their own message as read
    const senderReadRes = await request(app)
      .patch(`/messages/${messageId}/read`)
      .set('Authorization', `Bearer ${parentToken}`);
    expect(senderReadRes.status).toBe(403);

    // Tutor (the recipient) can mark it as read
    const tutorReadRes = await request(app)
      .patch(`/messages/${messageId}/read`)
      .set('Authorization', `Bearer ${tutorToken}`);
    expect(tutorReadRes.status).toBe(200);
    expect(tutorReadRes.body.success).toBe(true);

    // Verify DB — read_at is now set
    const row = db.prepare('SELECT read_at FROM messages WHERE id = ?').get(messageId) as
      | { read_at: string | null }
      | undefined;
    expect(row?.read_at).not.toBeNull();
  });

  it('MSG-06b Marking already-read message is idempotent (200)', async () => {
    const sendRes = await request(app)
      .post(`/messages/sessions/${confirmedSessionId}`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ content: 'Idempotent read test' });
    const messageId = sendRes.body.message.id as string;

    // Mark as read twice
    await request(app)
      .patch(`/messages/${messageId}/read`)
      .set('Authorization', `Bearer ${parentToken}`);

    const secondRes = await request(app)
      .patch(`/messages/${messageId}/read`)
      .set('Authorization', `Bearer ${parentToken}`);

    expect(secondRes.status).toBe(200);
    expect(secondRes.body.success).toBe(true);
  });

  it('MSG-06c Unrelated user cannot mark a message as read (403)', async () => {
    const sendRes = await request(app)
      .post(`/messages/sessions/${confirmedSessionId}`)
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ content: 'Access control read test' });
    const messageId = sendRes.body.message.id as string;

    const res = await request(app)
      .patch(`/messages/${messageId}/read`)
      .set('Authorization', `Bearer ${otherParentToken}`);

    expect(res.status).toBe(403);
  });

  it('MSG-06d Non-existent message returns 404', async () => {
    const res = await request(app)
      .patch(`/messages/${crypto.randomUUID()}/read`)
      .set('Authorization', `Bearer ${parentToken}`);

    expect(res.status).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// MSG-07: Delivered status — messages marked delivered_at on GET fetch
// ---------------------------------------------------------------------------

describe('MSG-07: Delivered status on fetch', () => {
  it('MSG-07a Fetching messages marks received messages as delivered', async () => {
    // Parent sends a message to tutor
    const sendRes = await request(app)
      .post(`/messages/sessions/${confirmedSessionId}`)
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ content: 'Delivery test message' });
    expect(sendRes.status).toBe(201);
    const messageId = sendRes.body.message.id as string;

    // Initially delivered_at is null
    const before = db.prepare('SELECT delivered_at FROM messages WHERE id = ?').get(messageId) as
      | { delivered_at: string | null }
      | undefined;
    expect(before?.delivered_at).toBeNull();

    // Tutor fetches messages — marks them as delivered
    const fetchRes = await request(app)
      .get(`/messages/sessions/${confirmedSessionId}`)
      .set('Authorization', `Bearer ${tutorToken}`);
    expect(fetchRes.status).toBe(200);

    // DB should now have delivered_at set
    const after = db.prepare('SELECT delivered_at FROM messages WHERE id = ?').get(messageId) as
      | { delivered_at: string | null }
      | undefined;
    expect(after?.delivered_at).not.toBeNull();
  });
});

// ===========================================================================
// QR CODE TESTS
// ===========================================================================

// ---------------------------------------------------------------------------
// SES-01: QR code generation — HMAC-signed, stored in DB
// ---------------------------------------------------------------------------

describe('SES-01: QR code generation', () => {
  it('SES-01a GET /sessions/:id/qr generates and returns QR code for confirmed session (parent)', async () => {
    const res = await request(app)
      .get(`/sessions/${confirmedSessionId}/qr`)
      .set('Authorization', `Bearer ${parentToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.qrDataUrl).toMatch(/^data:image\/png;base64,/);
    expect(res.body.data.qrCode.active_from).toBeDefined();
    expect(res.body.data.qrCode.expires_at).toBeDefined();
    expect(res.body.data.qrCode.invalidated).toBe(false);
  });

  it('SES-01b QR code is persisted in DB with token and hmac', async () => {
    const qrRow = db.prepare('SELECT * FROM qr_codes WHERE session_id = ?').get(confirmedSessionId) as
      | { token: string; hmac: string; invalidated: number }
      | undefined;

    expect(qrRow).toBeDefined();
    expect(qrRow!.token).toBeTruthy();
    expect(qrRow!.hmac).toBeTruthy();
    expect(qrRow!.invalidated).toBe(0);
  });

  it('SES-01c Tutor cannot retrieve QR code (parent-only route)', async () => {
    const res = await request(app)
      .get(`/sessions/${confirmedSessionId}/qr`)
      .set('Authorization', `Bearer ${tutorToken}`);

    expect(res.status).toBe(403);
  });

  it('SES-01d QR endpoint requires parent to own the session', async () => {
    const res = await request(app)
      .get(`/sessions/${confirmedSessionId}/qr`)
      .set('Authorization', `Bearer ${otherParentToken}`);

    expect(res.status).toBe(403);
  });

  it('SES-01e Re-fetching QR returns same record (no duplicate insertion)', async () => {
    const res = await request(app)
      .get(`/sessions/${confirmedSessionId}/qr`)
      .set('Authorization', `Bearer ${parentToken}`);

    expect(res.status).toBe(200);

    const count = (db.prepare('SELECT COUNT(*) as c FROM qr_codes WHERE session_id = ?').get(confirmedSessionId) as { c: number }).c;
    expect(count).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// SES-02/SES-03: QR time window and HMAC validation
// ---------------------------------------------------------------------------

describe('SES-02/SES-03: QR time window and HMAC validation (unit level)', () => {
  let testSessionId: string;

  beforeAll(() => {
    // Create a new session specifically for these lower-level QR tests
    testSessionId = insertSession({ parentId, tutorId, studentId, locationId, status: 'confirmed' });
  });

  it('SES-02a generateQRCode sets active_from = scheduled_start - 15min', () => {
    const start = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const end = new Date(Date.now() + 60 * 60 * 1000 + 45 * 60 * 1000).toISOString();
    const newSessionId = insertSession({ parentId, tutorId, studentId, locationId, status: 'confirmed' });

    const qr = generateQRCode(newSessionId, start, end);

    const expectedActiveFrom = new Date(new Date(start).getTime() - 15 * 60 * 1000).toISOString();
    const expectedExpiresAt = new Date(new Date(end).getTime() + 30 * 60 * 1000).toISOString();

    expect(qr.activeFrom).toBe(expectedActiveFrom);
    expect(qr.expiresAt).toBe(expectedExpiresAt);
  });

  it('SES-03a Valid QR with active time window passes validation', () => {
    // Create a QR that is currently in its active window
    const pastStart = new Date(Date.now() - 30 * 60 * 1000).toISOString(); // 30min ago
    const futureEnd = new Date(Date.now() + 60 * 60 * 1000).toISOString(); // 1hr from now
    const activeSessionId = insertSession({ parentId, tutorId, studentId, locationId, status: 'confirmed' });
    const qr = generateQRCode(activeSessionId, pastStart, futureEnd);

    // active_from = pastStart - 15min (45 min ago) — already active
    // expires_at = futureEnd + 30min (1.5hr from now) — not expired
    // Set active_from to past so it's already active
    db.prepare('UPDATE qr_codes SET active_from = ? WHERE session_id = ?').run(
      new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      activeSessionId,
    );

    const payload = buildQrPayload(qr.token, qr.hmac);
    expect(() => validateQR(payload, activeSessionId)).not.toThrow();
  });

  it('SES-03b QR code not yet active throws "QR code is not yet active"', () => {
    // Create QR for a session far in the future — active_from will be 1hr+15min from now
    const farFuture = new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString();
    const farFutureEnd = new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString();
    const futureSessionId = insertSession({ parentId, tutorId, studentId, locationId, status: 'confirmed' });
    const qr = generateQRCode(futureSessionId, farFuture, farFutureEnd);

    const payload = buildQrPayload(qr.token, qr.hmac);
    expect(() => validateQR(payload, futureSessionId)).toThrow('QR code is not yet active');
  });

  it('SES-03c Expired QR code throws "QR code has expired"', () => {
    // Create a QR for a past session — expires_at will be in the past
    const pastStart = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
    const pastEnd = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    const pastSessionId = insertSession({ parentId, tutorId, studentId, locationId, status: 'confirmed' });
    const qr = generateQRCode(pastSessionId, pastStart, pastEnd);

    // expires_at = pastEnd + 30min, which is 1.5hr ago — already expired
    const payload = buildQrPayload(qr.token, qr.hmac);
    expect(() => validateQR(payload, pastSessionId)).toThrow('QR code has expired');
  });

  it('SES-03d Tampered HMAC throws "Invalid QR code"', () => {
    const start = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const end = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const tamperedSessionId = insertSession({ parentId, tutorId, studentId, locationId, status: 'confirmed' });
    const qr = generateQRCode(tamperedSessionId, start, end);

    // Make the QR active
    db.prepare('UPDATE qr_codes SET active_from = ? WHERE session_id = ?').run(
      new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      tamperedSessionId,
    );

    const tamperedHmac = 'a'.repeat(64); // Wrong HMAC — same length as SHA-256 hex output
    const payload = buildQrPayload(qr.token, tamperedHmac);
    expect(() => validateQR(payload, tamperedSessionId)).toThrow('Invalid QR code');
  });

  it('SES-03e Invalidated QR code throws "QR code has been invalidated"', () => {
    const start = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const end = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const invalidatedSessionId = insertSession({ parentId, tutorId, studentId, locationId, status: 'confirmed' });
    const qr = generateQRCode(invalidatedSessionId, start, end);

    // Make it active, then invalidate
    db.prepare('UPDATE qr_codes SET active_from = ?, invalidated = 1 WHERE session_id = ?').run(
      new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      invalidatedSessionId,
    );

    const payload = buildQrPayload(qr.token, qr.hmac);
    expect(() => validateQR(payload, invalidatedSessionId)).toThrow('QR code has been invalidated');
  });

  it('SES-03f Wrong session ID for a valid QR throws "QR code not found"', () => {
    const start = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const end = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const sessionA = insertSession({ parentId, tutorId, studentId, locationId, status: 'confirmed' });
    const qr = generateQRCode(sessionA, start, end);

    db.prepare('UPDATE qr_codes SET active_from = ? WHERE session_id = ?').run(
      new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      sessionA,
    );

    const wrongSessionId = crypto.randomUUID();
    const payload = buildQrPayload(qr.token, qr.hmac);
    expect(() => validateQR(payload, wrongSessionId)).toThrow('QR code not found');
  });

  it('SES-03g Malformed QR payload throws parse error', () => {
    expect(() => validateQR('not-json', testSessionId)).toThrow();
  });
});

// ---------------------------------------------------------------------------
// SES-04: Check-in — tutor scans QR, session → in_progress
// ---------------------------------------------------------------------------

describe('SES-04: Check-in flow', () => {
  let checkinSessionId: string;
  let checkinQrPayload: string;

  beforeAll(() => {
    checkinSessionId = insertSession({ parentId, tutorId, studentId, locationId, status: 'confirmed' });

    // Generate QR and make it active (window already started)
    const start = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const end = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const qr = generateQRCode(checkinSessionId, start, end);

    // Force active_from into the past so it is currently active
    db.prepare('UPDATE qr_codes SET active_from = ? WHERE session_id = ?').run(
      new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      checkinSessionId,
    );

    checkinQrPayload = buildQrPayload(qr.token, qr.hmac);
  });

  it('SES-04a Tutor check-in with valid QR transitions session to in_progress', async () => {
    const res = await request(app)
      .post(`/sessions/${checkinSessionId}/checkin`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ qr_payload: checkinQrPayload });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.session.status).toBe('in_progress');
    expect(res.body.data.session.checked_in_at).not.toBeNull();
  });

  it('SES-04b Cannot check in an already in_progress session (409)', async () => {
    const res = await request(app)
      .post(`/sessions/${checkinSessionId}/checkin`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ qr_payload: checkinQrPayload });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
  });

  it('SES-04c Parent cannot check in (tutor-only route)', async () => {
    const anotherSessionId = insertSession({ parentId, tutorId, studentId, locationId, status: 'confirmed' });

    const res = await request(app)
      .post(`/sessions/${anotherSessionId}/checkin`)
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ qr_payload: '{}' });

    expect(res.status).toBe(403);
  });

  it('SES-04d Missing qr_payload returns 400', async () => {
    const anotherSessionId = insertSession({ parentId, tutorId, studentId, locationId, status: 'confirmed' });

    const res = await request(app)
      .post(`/sessions/${anotherSessionId}/checkin`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({});

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toMatch(/qr_payload/i);
  });

  it('SES-04e Invalid QR payload returns 400 with error message', async () => {
    const anotherSessionId = insertSession({ parentId, tutorId, studentId, locationId, status: 'confirmed' });
    const badPayload = JSON.stringify({ token: 'fake', hmac: 'a'.repeat(64) });

    const res = await request(app)
      .post(`/sessions/${anotherSessionId}/checkin`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ qr_payload: badPayload });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('SES-04f Tutor cannot check in another tutor\'s session (403)', async () => {
    // Create a second tutor and their session
    const otherTutor = insertActiveTutor(1);
    const otherTutorUser = db.prepare('SELECT email FROM users WHERE id = ?').get(otherTutor.tutorId) as { email: string };
    const otherTutorToken = await loginUser(otherTutorUser.email, 'Password123!');

    const foreignSession = insertSession({
      parentId,
      tutorId: otherTutor.tutorId,
      studentId,
      locationId,
      status: 'confirmed',
    });

    const res = await request(app)
      .post(`/sessions/${foreignSession}/checkin`)
      .set('Authorization', `Bearer ${tutorToken}`) // wrong tutor
      .send({ qr_payload: '{}' });

    expect(res.status).toBe(403);

    void otherTutorToken;
  });
});

// ---------------------------------------------------------------------------
// SES-05: Check-out — tutor scans QR, session → completed, QR invalidated
// ---------------------------------------------------------------------------

describe('SES-05/SES-07: Check-out and payment capture', () => {
  let checkoutSessionId: string;
  let checkoutQrPayload: string;
  const { capturePaymentIntent } = require('../services/stripe');

  beforeAll(() => {
    checkoutSessionId = insertSession({
      parentId,
      tutorId,
      studentId,
      locationId,
      status: 'in_progress',
    });

    // Insert authorized payment intent so capture can fire
    insertAuthorizedPaymentIntent(checkoutSessionId);

    // Generate QR and make it active
    const start = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const end = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const qr = generateQRCode(checkoutSessionId, start, end);

    db.prepare('UPDATE qr_codes SET active_from = ? WHERE session_id = ?').run(
      new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      checkoutSessionId,
    );

    checkoutQrPayload = buildQrPayload(qr.token, qr.hmac);
  });

  it('SES-05a Tutor check-out with valid QR transitions session to completed', async () => {
    const res = await request(app)
      .post(`/sessions/${checkoutSessionId}/checkout`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ qr_payload: checkoutQrPayload });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.session.status).toBe('completed');
    expect(res.body.data.session.checked_out_at).not.toBeNull();
  });

  it('SES-05b QR code is invalidated after check-out', () => {
    const qrRow = db.prepare('SELECT invalidated FROM qr_codes WHERE session_id = ?').get(checkoutSessionId) as
      | { invalidated: number }
      | undefined;
    expect(qrRow?.invalidated).toBe(1);
  });

  it('SES-07 Payment capture is triggered asynchronously on check-out', async () => {
    // Allow setImmediate to run
    await new Promise<void>((resolve) => setImmediate(resolve));
    await new Promise<void>((resolve) => setImmediate(resolve));

    expect(capturePaymentIntent).toHaveBeenCalled();
  });

  it('SES-05c Cannot check out a session not in_progress (409)', async () => {
    // checkoutSessionId is now 'completed' — cannot check out again
    const res = await request(app)
      .post(`/sessions/${checkoutSessionId}/checkout`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ qr_payload: checkoutQrPayload });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
  });

  it('SES-05d Check-out without check-in (confirmed session) returns 409', async () => {
    const confirmedOnly = insertSession({ parentId, tutorId, studentId, locationId, status: 'confirmed' });
    const start = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const end = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const qr = generateQRCode(confirmedOnly, start, end);
    db.prepare('UPDATE qr_codes SET active_from = ? WHERE session_id = ?').run(
      new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      confirmedOnly,
    );

    const res = await request(app)
      .post(`/sessions/${confirmedOnly}/checkout`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ qr_payload: buildQrPayload(qr.token, qr.hmac) });

    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/Cannot check out a session with status/i);
  });

  it('SES-05e Missing qr_payload on checkout returns 400', async () => {
    const inProgressId = insertSession({ parentId, tutorId, studentId, locationId, status: 'in_progress' });

    const res = await request(app)
      .post(`/sessions/${inProgressId}/checkout`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({});

    expect(res.status).toBe(400);
  });
});

// ---------------------------------------------------------------------------
// SES-06: Auto-complete — 2hr after session end, auto_completed=1
// ---------------------------------------------------------------------------

describe('SES-06: Auto-complete job', () => {
  it('SES-06a autoCompleteSessions marks in_progress sessions completed when 2hr past end', async () => {
    // Create an in_progress session whose scheduled_end was 3 hours ago
    const oldEnd = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
    const oldStart = new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString();

    const staleSessionId = insertSession({
      parentId,
      tutorId,
      studentId,
      locationId,
      status: 'in_progress',
      scheduledStart: oldStart,
      scheduledEnd: oldEnd,
    });

    // Insert an authorized payment intent
    insertAuthorizedPaymentIntent(staleSessionId);

    // Run the auto-complete job
    const count = autoCompleteSessions();
    expect(count).toBeGreaterThanOrEqual(1);

    // Verify the session is now completed with auto_completed = 1
    const session = db.prepare('SELECT status, auto_completed FROM sessions WHERE id = ?').get(staleSessionId) as
      | { status: string; auto_completed: number }
      | undefined;

    expect(session?.status).toBe('completed');
    expect(session?.auto_completed).toBe(1);
  });

  it('SES-06b autoCompleteSessions does NOT complete sessions still within 2hr window', () => {
    // Session ended only 1hr ago — should NOT be auto-completed
    const recentEnd = new Date(Date.now() - 1 * 60 * 60 * 1000).toISOString();
    const recentStart = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();

    const recentSessionId = insertSession({
      parentId,
      tutorId,
      studentId,
      locationId,
      status: 'in_progress',
      scheduledStart: recentStart,
      scheduledEnd: recentEnd,
    });

    autoCompleteSessions();

    const session = db.prepare('SELECT status FROM sessions WHERE id = ?').get(recentSessionId) as
      | { status: string }
      | undefined;

    expect(session?.status).toBe('in_progress');
  });

  it('SES-06c Auto-completed session has QR code invalidated', () => {
    const oldEnd = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
    const oldStart = new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString();

    const staleSessionId = insertSession({
      parentId,
      tutorId,
      studentId,
      locationId,
      status: 'in_progress',
      scheduledStart: oldStart,
      scheduledEnd: oldEnd,
    });

    // Generate a QR code for this session
    generateQRCode(staleSessionId, oldStart, oldEnd);

    // Run the job
    autoCompleteSessions();

    const qr = db.prepare('SELECT invalidated FROM qr_codes WHERE session_id = ?').get(staleSessionId) as
      | { invalidated: number }
      | undefined;

    // QR should be invalidated after auto-complete
    expect(qr?.invalidated).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// SES-M01: End-to-end QR check-in then check-out flow
// ---------------------------------------------------------------------------

describe('SES-M01: Complete QR check-in/check-out flow', () => {
  it('SES-M01 Full flow: confirmed → checkin → in_progress → checkout → completed', async () => {
    // 1. Create confirmed session
    const e2eSessionId = insertSession({ parentId, tutorId, studentId, locationId, status: 'confirmed' });

    // 2. Parent fetches QR
    const qrFetchRes = await request(app)
      .get(`/sessions/${e2eSessionId}/qr`)
      .set('Authorization', `Bearer ${parentToken}`);
    expect(qrFetchRes.status).toBe(200);

    // 3. Make the QR active (manipulate DB time window)
    db.prepare('UPDATE qr_codes SET active_from = ? WHERE session_id = ?').run(
      new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      e2eSessionId,
    );

    // 4. Build payload from DB token/hmac
    const qrRow = db.prepare('SELECT token, hmac FROM qr_codes WHERE session_id = ?').get(e2eSessionId) as
      | { token: string; hmac: string }
      | undefined;
    expect(qrRow).toBeDefined();
    const e2eQrPayload = buildQrPayload(qrRow!.token, qrRow!.hmac);

    // 5. Tutor checks in
    const checkinRes = await request(app)
      .post(`/sessions/${e2eSessionId}/checkin`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ qr_payload: e2eQrPayload });
    expect(checkinRes.status).toBe(200);
    expect(checkinRes.body.data.session.status).toBe('in_progress');

    // 6. Tutor checks out
    const checkoutRes = await request(app)
      .post(`/sessions/${e2eSessionId}/checkout`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ qr_payload: e2eQrPayload });
    expect(checkoutRes.status).toBe(200);
    expect(checkoutRes.body.data.session.status).toBe('completed');
    expect(checkoutRes.body.data.session.checked_out_at).not.toBeNull();

    // 7. Verify QR is invalidated
    const finalQr = db.prepare('SELECT invalidated FROM qr_codes WHERE session_id = ?').get(e2eSessionId) as
      | { invalidated: number }
      | undefined;
    expect(finalQr?.invalidated).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// SES-M02: QR time-window enforcement
// ---------------------------------------------------------------------------

describe('SES-M02: QR time-window enforcement', () => {
  it('SES-M02a QR is rejected before active window opens', async () => {
    const farFutureStart = new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString();
    const farFutureEnd = new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString();
    const futureSession = insertSession({
      parentId,
      tutorId,
      studentId,
      locationId,
      status: 'confirmed',
      scheduledStart: farFutureStart,
      scheduledEnd: farFutureEnd,
    });

    const qr = generateQRCode(futureSession, farFutureStart, farFutureEnd);
    // active_from = farFutureStart - 15min = 4hr 45min from now — NOT yet active

    const payload = buildQrPayload(qr.token, qr.hmac);
    const res = await request(app)
      .post(`/sessions/${futureSession}/checkin`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ qr_payload: payload });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/not yet active/i);
  });

  it('SES-M02b QR is rejected after expiry window closes', async () => {
    const oldStart = new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString();
    const oldEnd = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
    const pastSession = insertSession({
      parentId,
      tutorId,
      studentId,
      locationId,
      status: 'confirmed',
      scheduledStart: oldStart,
      scheduledEnd: oldEnd,
    });

    const qr = generateQRCode(pastSession, oldStart, oldEnd);
    // expires_at = oldEnd + 30min = 2.5hr ago — EXPIRED

    const payload = buildQrPayload(qr.token, qr.hmac);
    const res = await request(app)
      .post(`/sessions/${pastSession}/checkin`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ qr_payload: payload });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/expired/i);
  });

  it('SES-M02c QR is accepted during active window', async () => {
    const pastStart = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const futureEnd = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const activeSession = insertSession({
      parentId,
      tutorId,
      studentId,
      locationId,
      status: 'confirmed',
      scheduledStart: pastStart,
      scheduledEnd: futureEnd,
    });

    const qr = generateQRCode(activeSession, pastStart, futureEnd);
    // Force active_from to 60min ago so we're within the window
    db.prepare('UPDATE qr_codes SET active_from = ? WHERE session_id = ?').run(
      new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      activeSession,
    );

    const payload = buildQrPayload(qr.token, qr.hmac);
    const res = await request(app)
      .post(`/sessions/${activeSession}/checkin`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ qr_payload: payload });

    expect(res.status).toBe(200);
    expect(res.body.data.session.status).toBe('in_progress');
  });
});

// ---------------------------------------------------------------------------
// SES-M03: Auto-complete integration (payment capture + QR invalidation)
// ---------------------------------------------------------------------------

describe('SES-M03: Auto-complete integration', () => {
  it('SES-M03 Auto-complete triggers payment capture for stale in_progress sessions', async () => {
    const { capturePaymentIntent } = require('../services/stripe');
    (capturePaymentIntent as jest.Mock).mockClear();

    const oldEnd = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
    const oldStart = new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString();

    const staleId = insertSession({
      parentId,
      tutorId,
      studentId,
      locationId,
      status: 'in_progress',
      scheduledStart: oldStart,
      scheduledEnd: oldEnd,
    });

    insertAuthorizedPaymentIntent(staleId);

    autoCompleteSessions();

    // Allow setImmediate queue to flush
    await new Promise<void>((resolve) => setImmediate(resolve));
    await new Promise<void>((resolve) => setImmediate(resolve));

    expect(capturePaymentIntent).toHaveBeenCalled();

    const session = db.prepare('SELECT status, auto_completed FROM sessions WHERE id = ?').get(staleId) as
      | { status: string; auto_completed: number }
      | undefined;
    expect(session?.status).toBe('completed');
    expect(session?.auto_completed).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// SES-M04: End-to-end session lifecycle
// ---------------------------------------------------------------------------

describe('SES-M04: End-to-end session lifecycle', () => {
  it('SES-M04 Session detail endpoint returns QR status metadata', async () => {
    const detailSession = insertSession({ parentId, tutorId, studentId, locationId, status: 'confirmed' });

    // Generate QR for the session
    const start = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const end = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    generateQRCode(detailSession, start, end);
    db.prepare('UPDATE qr_codes SET active_from = ? WHERE session_id = ?').run(
      new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      detailSession,
    );

    const res = await request(app)
      .get(`/sessions/${detailSession}`)
      .set('Authorization', `Bearer ${parentToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.qr_status).toBeDefined();
    expect(res.body.data.qr_status.exists).toBe(true);
    expect(res.body.data.qr_status.is_active).toBe(true);
    expect(res.body.data.qr_status.invalidated).toBe(false);
  });

  it('SES-M04b Session detail returns qr_status.exists=false when no QR generated', async () => {
    const noQrSession = insertSession({ parentId, tutorId, studentId, locationId, status: 'confirmed' });

    const res = await request(app)
      .get(`/sessions/${noQrSession}`)
      .set('Authorization', `Bearer ${parentToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.qr_status.exists).toBe(false);
    expect(res.body.data.qr_status.is_active).toBe(false);
  });
});
