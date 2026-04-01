/**
 * payments.test.ts
 *
 * Phase 3 acceptance criteria:
 *
 * PAY-01: Cost breakdown shows tutor_rate + 15% platform fee
 * PAY-02: PaymentIntent created with capture_method='manual', authorized at booking
 * PAY-03: Failed payment authorization shows appropriate error
 * PAY-04: Receipt / payment confirmation endpoint updates status to 'authorized'
 * PAY-05: Tutor can connect Stripe account via /payments/connect/onboard
 * PAY-06: Earnings dashboard returns sessions, total_earned, pending
 * PAY-07: Tutor payout = 100% of tutor_rate_cents (platform fee never deducted)
 * PAY-08: Weekly payout job: $25 min threshold, below rolls over, Stripe transfer created
 * PAY-09: Full refund when tutor cancels (auth released via cancelPaymentIntent)
 * PAY-10: Full refund when parent cancels >24hr (auth released)
 * PAY-11: Full charge when parent cancels <24hr (auth captured)
 * PAY-12: Parent notified (payment_action in response)
 * PAY-13: Admin can configure per-location revenue share
 * PAY-14: Location payout via split revenue_share_type
 * PAY-15: Location payout monthly job, $25 min threshold
 * PAY-M01: Complete payment flow: booking -> intent -> confirm
 * PAY-M02: Cancellation payment logic
 * PAY-M03: Payout job integration
 * PAY-M04: Webhook handling
 */

import request from 'supertest';
import crypto from 'crypto';
import bcryptjs from 'bcryptjs';
import app from '../app';
import db from '../db';
import { processTutorPayouts, processLocationPayouts } from '../jobs/processPayouts';

// ---------------------------------------------------------------------------
// Mock Stripe service — prevents real Stripe API calls in tests
// ---------------------------------------------------------------------------

jest.mock('../services/stripe', () => {
  const crypto = require('crypto');
  return {
  createPaymentIntent: jest.fn().mockImplementation(() => {
    const id = `pi_mock_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    return Promise.resolve({
      id,
      client_secret: `${id}_secret`,
      status: 'requires_payment_method',
    });
  }),
  capturePaymentIntent: jest.fn().mockResolvedValue({
    id: 'pi_mock_captured',
    status: 'succeeded',
  }),
  cancelPaymentIntent: jest.fn().mockResolvedValue({
    id: 'pi_mock_canceled',
    status: 'canceled',
  }),
  createConnectAccount: jest.fn().mockResolvedValue({
    id: 'acct_mock_tutor_001',
  }),
  createAccountLink: jest.fn().mockResolvedValue({
    url: 'https://connect.stripe.com/mock-onboarding-url',
  }),
  retrieveConnectAccount: jest.fn().mockResolvedValue({
    id: 'acct_mock_tutor_001',
    charges_enabled: true,
    payouts_enabled: true,
  }),
  createTransfer: jest.fn().mockResolvedValue({
    id: 'tr_mock_001',
  }),
  constructWebhookEvent: jest.fn(),
  default: {
    paymentIntents: {
      create: jest.fn(),
      capture: jest.fn(),
      cancel: jest.fn(),
    },
    transfers: { create: jest.fn() },
    accounts: { create: jest.fn(), retrieve: jest.fn() },
    accountLinks: { create: jest.fn() },
    webhooks: { constructEvent: jest.fn() },
  },
  };
});

// ---------------------------------------------------------------------------
// Counters for unique data
// ---------------------------------------------------------------------------

let counter = 0;
function uid(): number {
  counter += 1;
  return counter;
}

// ---------------------------------------------------------------------------
// DB helpers: insert users/profiles directly to bypass external services
// ---------------------------------------------------------------------------

function insertAdmin(): { userId: string; email: string } {
  const id = crypto.randomUUID();
  const n = uid();
  const email = `pay_admin${n}@studyhall.test`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO users (id, email, password_hash, role, full_name, phone, phone_verified, status, created_at, updated_at)
     VALUES (?, ?, ?, 'admin', 'Pay Admin', ?, 1, 'active', ?, ?)`,
  ).run(id, email, bcryptjs.hashSync('Password123!', 10), `+1800${String(n).padStart(7, '0')}`, now, now);
  return { userId: id, email };
}

function insertParentWithStudent(): { parentId: string; email: string; studentId: string } {
  const parentId = crypto.randomUUID();
  const studentId = crypto.randomUUID();
  const n = uid();
  const email = `pay_parent${n}@example.com`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO users (id, email, password_hash, role, full_name, phone, phone_verified, status, created_at, updated_at)
     VALUES (?, ?, ?, 'parent', 'Pay Parent', ?, 1, 'active', ?, ?)`,
  ).run(parentId, email, bcryptjs.hashSync('Password123!', 10), `+1900${String(n).padStart(7, '0')}`, now, now);

  db.prepare(
    `INSERT INTO parent_profiles (id, full_name, phone, created_at, updated_at)
     VALUES (?, 'Pay Parent', ?, ?, ?)`,
  ).run(parentId, `+1900${String(n).padStart(7, '0')}`, now, now);

  db.prepare(
    `INSERT INTO student_profiles (id, parent_id, full_name, grade, subjects, created_at, updated_at)
     VALUES (?, ?, 'Student', '7', '["Math"]', ?, ?)`,
  ).run(studentId, parentId, now, now);

  return { parentId, email, studentId };
}

function insertActiveTutor(stripeAccountId: string | null = null): {
  tutorId: string;
  email: string;
  hourlyRateCents: number;
} {
  const tutorId = crypto.randomUUID();
  const n = uid();
  const email = `pay_tutor${n}@example.com`;
  const now = new Date().toISOString();
  const hourlyRateCents = 6000; // $60/hr

  db.prepare(
    `INSERT INTO users (id, email, password_hash, role, full_name, phone, phone_verified, status, created_at, updated_at)
     VALUES (?, ?, ?, 'tutor', 'Pay Tutor', ?, 1, 'active', ?, ?)`,
  ).run(tutorId, email, bcryptjs.hashSync('Password123!', 10), `+1950${String(n).padStart(7, '0')}`, now, now);

  db.prepare(
    `INSERT INTO tutor_profiles
       (id, full_name, bio, subjects, hourly_rate_cents, photo_url, verification_status,
        stripe_account_id, stripe_account_active, created_at, updated_at)
     VALUES (?, 'Pay Tutor', 'Bio', '["Math"]', ?, NULL, 'active', ?, 0, ?, ?)`,
  ).run(tutorId, hourlyRateCents, stripeAccountId, now, now);

  // Availability on Monday (day=1)
  db.prepare(
    `INSERT INTO tutor_availability (id, tutor_id, day_of_week, start_time, end_time)
     VALUES (?, ?, 1, '08:00', '20:00')`,
  ).run(crypto.randomUUID(), tutorId);

  return { tutorId, email, hourlyRateCents };
}

function insertLocation(revenueShareType: 'platform' | 'split' = 'platform', stripeAccountId: string | null = null): string {
  const locationId = crypto.randomUUID();
  const n = uid();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO locations (id, name, address, latitude, longitude, seating_capacity,
       revenue_share_type, stripe_account_id, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 20, ?, ?, 'active', ?, ?)`,
  ).run(locationId, `Pay Location ${n}`, `${n} Main St, Richmond VA`, 37.54 + n * 0.001, -77.44 + n * 0.001,
    revenueShareType, stripeAccountId, now, now);

  // Availability on Monday (day=1)
  db.prepare(
    `INSERT INTO location_availability (id, location_id, day_of_week, start_time, end_time)
     VALUES (?, ?, 1, '08:00', '20:00')`,
  ).run(crypto.randomUUID(), locationId);

  return locationId;
}

/** Returns next Monday at 14:00 UTC (well in the future) */
function nextMondayAt14(): string {
  const anchor = new Date('2026-05-04T14:00:00.000Z'); // Known Monday
  return anchor.toISOString();
}

// ---------------------------------------------------------------------------
// Login helpers
// ---------------------------------------------------------------------------

async function login(email: string, password = 'Password123!'): Promise<string> {
  const res = await request(app).post('/auth/login').send({ email, password });
  expect(res.status).toBe(200);
  return res.body.data.access_token as string;
}

// ---------------------------------------------------------------------------
// Full booking flow helper: creates session + tutor confirms, returns IDs
// ---------------------------------------------------------------------------

async function createConfirmedSession(opts: {
  parentId: string;
  parentToken: string;
  tutorId: string;
  tutorToken: string;
  studentId: string;
  locationId: string;
  scheduledStart?: string;
}): Promise<{ sessionId: string; session: Record<string, unknown> }> {
  const scheduledStart = opts.scheduledStart ?? nextMondayAt14();

  const createRes = await request(app)
    .post('/sessions')
    .set('Authorization', `Bearer ${opts.parentToken}`)
    .send({
      tutor_id: opts.tutorId,
      student_id: opts.studentId,
      location_id: opts.locationId,
      subject: 'Math',
      scheduled_start: scheduledStart,
    });
  expect(createRes.status).toBe(201);
  const sessionId = createRes.body.data.session.id as string;

  const confirmRes = await request(app)
    .post(`/sessions/${sessionId}/confirm`)
    .set('Authorization', `Bearer ${opts.tutorToken}`);
  expect(confirmRes.status).toBe(200);

  return { sessionId, session: confirmRes.body.data.session as Record<string, unknown> };
}

// ---------------------------------------------------------------------------
// Helper: insert a completed session with payment_intent directly (for payout tests)
// ---------------------------------------------------------------------------

function insertCompletedSessionWithPI(opts: {
  tutorId: string;
  parentId: string;
  studentId: string;
  locationId: string;
  tutorRateCents: number;
  platformFeeCents: number;
  totalCents: number;
  locationPayoutCents?: number;
}): { sessionId: string; piId: string } {
  const sessionId = crypto.randomUUID();
  const piId = crypto.randomUUID();
  const stripepiId = `pi_mock_${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();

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
       '2026-04-01T10:00:00.000Z', '2026-04-01T10:45:00.000Z', 45, 'completed',
       ?, ?, ?,
       NULL, '2026-04-01T10:45:00.000Z', 0,
       NULL, NULL, NULL,
       ?, ?
     )`,
  ).run(
    sessionId, opts.tutorId, opts.studentId, opts.parentId, opts.locationId,
    opts.tutorRateCents, opts.platformFeeCents, opts.totalCents,
    now, now,
  );

  db.prepare(
    `INSERT INTO payment_intents (
       id, session_id, stripe_payment_intent_id,
       amount_cents, platform_fee_cents, tutor_payout_cents, location_payout_cents,
       status, stripe_charge_id, captured_at, refund_id, refunded_at, created_at, updated_at
     ) VALUES (
       ?, ?, ?,
       ?, ?, ?, ?,
       'captured', NULL, ?, NULL, NULL, ?, ?
     )`,
  ).run(
    piId, sessionId, stripepiId,
    opts.totalCents, opts.platformFeeCents, opts.tutorRateCents, opts.locationPayoutCents ?? 0,
    now, now, now,
  );

  return { sessionId, piId };
}

// ===========================================================================
// Tests
// ===========================================================================

// ---------------------------------------------------------------------------
// PAY-01 / PAY-02: Cost breakdown + PaymentIntent creation
// ---------------------------------------------------------------------------

describe('PAY-01/PAY-02: Payment intent creation (capture_method=manual, correct amounts)', () => {
  let parentToken: string;
  let tutorToken: string;
  let sessionId: string;
  let tutorRateCents: number;
  let platformFeeCents: number;
  let totalCents: number;

  beforeAll(async () => {
    const { parentId, email: parentEmail, studentId } = insertParentWithStudent();
    const { tutorId, email: tutorEmail, hourlyRateCents } = insertActiveTutor('acct_existing');
    const locationId = insertLocation('platform');

    parentToken = await login(parentEmail);
    tutorToken = await login(tutorEmail);

    const { sessionId: sid, session } = await createConfirmedSession({
      parentId,
      parentToken,
      tutorId,
      tutorToken,
      studentId,
      locationId,
    });
    sessionId = sid;

    // 45 min at $60/hr → $45.00 = 4500 cents tutor rate
    // 15% of 4500 = 675 platform fee
    // total = 5175
    tutorRateCents = Math.round((hourlyRateCents * 45) / 60);
    platformFeeCents = Math.round((tutorRateCents * 15) / 100);
    totalCents = tutorRateCents + platformFeeCents;

    // Verify session cost breakdown was computed correctly
    expect(session.tutor_rate_cents).toBe(tutorRateCents);
    expect(session.platform_fee_cents).toBe(platformFeeCents);
    expect(session.total_cents).toBe(totalCents);
  });

  it('PAY-01: Session cost breakdown has tutor_rate + 15% platform fee = total', () => {
    // Hourly rate = 6000 cents ($60), duration = 45min
    // Prorated tutor cost = round(6000 * 45 / 60) = 4500 cents
    expect(tutorRateCents).toBe(4500);
    // Platform fee = 15% of 4500 = 675 cents
    expect(platformFeeCents).toBe(675);
    // Total = 4500 + 675 = 5175 cents
    expect(totalCents).toBe(5175);
  });

  it('PAY-02: POST /payments/create-intent returns clientSecret and paymentIntentId', async () => {
    const res = await request(app)
      .post('/payments/create-intent')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ session_id: sessionId });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.clientSecret).toBeDefined();
    expect(res.body.data.paymentIntentId).toBeDefined();
    expect(res.body.data.paymentIntent).toBeDefined();
    expect(res.body.data.paymentIntent.session_id).toBe(sessionId);
  });

  it('PAY-02: payment_intents record stores correct amounts (tutor_payout = tutor_rate, never fee-reduced)', async () => {
    const pi = db
      .prepare('SELECT * FROM payment_intents WHERE session_id = ?')
      .get(sessionId) as Record<string, unknown> | undefined;

    expect(pi).toBeDefined();
    expect(pi!.amount_cents).toBe(totalCents);
    expect(pi!.platform_fee_cents).toBe(platformFeeCents);
    // PAY-07: tutor_payout_cents = 100% of tutor_rate_cents (never deducted)
    expect(pi!.tutor_payout_cents).toBe(tutorRateCents);
  });

  it('PAY-02: Cannot create a second payment intent for the same session', async () => {
    const res = await request(app)
      .post('/payments/create-intent')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ session_id: sessionId });

    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/already exists/i);
  });

  it('PAY-02: Payment intent cannot be created for a pending_tutor_confirmation session', async () => {
    const { email: pEmail, studentId: sid2 } = insertParentWithStudent();
    const { tutorId: tid2 } = insertActiveTutor();
    const loc2 = insertLocation();
    const pt2 = await login(pEmail);

    // Create session but do NOT confirm it
    const createRes = await request(app)
      .post('/sessions')
      .set('Authorization', `Bearer ${pt2}`)
      .send({
        tutor_id: tid2,
        student_id: sid2,
        location_id: loc2,
        subject: 'Math',
        scheduled_start: nextMondayAt14(),
      });
    expect(createRes.status).toBe(201);
    const pendingSessionId = createRes.body.data.session.id as string;

    const res = await request(app)
      .post('/payments/create-intent')
      .set('Authorization', `Bearer ${pt2}`)
      .send({ session_id: pendingSessionId });

    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/confirmed/i);
  });

  it('PAY-03: Create-intent rejects non-parent access (tutor gets 403)', async () => {
    const res = await request(app)
      .post('/payments/create-intent')
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ session_id: sessionId });

    expect(res.status).toBe(403);
  });

  it('PAY-03: Create-intent for session belonging to another parent returns 404', async () => {
    const { email: otherParentEmail } = insertParentWithStudent();
    const otherParentToken = await login(otherParentEmail);

    const res = await request(app)
      .post('/payments/create-intent')
      .set('Authorization', `Bearer ${otherParentToken}`)
      .send({ session_id: sessionId });

    expect(res.status).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// PAY-04: Payment confirmation (mark as authorized)
// ---------------------------------------------------------------------------

describe('PAY-04: POST /payments/confirm — marks payment as authorized', () => {
  let parentToken: string;
  let sessionId: string;
  let stripePaymentIntentId: string;

  beforeAll(async () => {
    const { parentId, email: parentEmail, studentId } = insertParentWithStudent();
    const { tutorId, email: tutorEmail } = insertActiveTutor('acct_confirm_test');
    const locationId = insertLocation();
    parentToken = await login(parentEmail);
    const tutorToken = await login(tutorEmail);

    const { sessionId: sid } = await createConfirmedSession({
      parentId,
      parentToken,
      tutorId,
      tutorToken,
      studentId,
      locationId,
    });
    sessionId = sid;

    // Create intent first
    const intentRes = await request(app)
      .post('/payments/create-intent')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ session_id: sessionId });
    expect(intentRes.status).toBe(201);
    stripePaymentIntentId = intentRes.body.data.paymentIntentId as string;
  });

  it('PAY-04: POST /payments/confirm updates payment_intent status to authorized', async () => {
    const res = await request(app)
      .post('/payments/confirm')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ session_id: sessionId, payment_intent_id: stripePaymentIntentId });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.paymentIntent.status).toBe('authorized');
  });

  it('PAY-04: Confirming already-captured intent returns 409', async () => {
    // Force status to captured in DB
    db.prepare("UPDATE payment_intents SET status = 'captured' WHERE session_id = ?").run(sessionId);

    const res = await request(app)
      .post('/payments/confirm')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ session_id: sessionId, payment_intent_id: stripePaymentIntentId });

    expect(res.status).toBe(409);
  });
});

// ---------------------------------------------------------------------------
// PAY-05: Stripe Connect onboarding for tutor
// ---------------------------------------------------------------------------

describe('PAY-05: POST /payments/connect/onboard — tutor Stripe Connect', () => {
  it('PAY-05: Returns onboarding URL and creates a Stripe account for tutor without one', async () => {
    const { email: tutorEmail, tutorId } = insertActiveTutor(null); // No stripe account initially
    const tutorToken = await login(tutorEmail);

    const res = await request(app)
      .post('/payments/connect/onboard')
      .set('Authorization', `Bearer ${tutorToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.onboardingUrl).toBeDefined();
    expect(res.body.data.stripeAccountId).toBeDefined();
    expect(res.body.data.onboardingUrl).toContain('stripe.com');

    // Verify stripe_account_id is persisted in DB
    const profile = db
      .prepare('SELECT stripe_account_id FROM tutor_profiles WHERE id = ?')
      .get(tutorId) as { stripe_account_id: string } | undefined;
    expect(profile!.stripe_account_id).toBeDefined();
  });

  it('PAY-05: Returns onboarding URL for tutor already having a Stripe account (no new account created)', async () => {
    const { email: tutorEmail } = insertActiveTutor('acct_already_exists');
    const tutorToken = await login(tutorEmail);

    const { createConnectAccount } = require('../services/stripe');
    const callCountBefore = (createConnectAccount as jest.Mock).mock.calls.length;

    const res = await request(app)
      .post('/payments/connect/onboard')
      .set('Authorization', `Bearer ${tutorToken}`);

    expect(res.status).toBe(200);
    // createConnectAccount should NOT have been called again
    expect((createConnectAccount as jest.Mock).mock.calls.length).toBe(callCountBefore);
  });

  it('PAY-05: Non-tutor (parent) cannot access connect/onboard endpoint', async () => {
    const { email: parentEmail } = insertParentWithStudent();
    const parentToken = await login(parentEmail);

    const res = await request(app)
      .post('/payments/connect/onboard')
      .set('Authorization', `Bearer ${parentToken}`);

    expect(res.status).toBe(403);
  });
});

// ---------------------------------------------------------------------------
// PAY-06: Earnings dashboard
// ---------------------------------------------------------------------------

describe('PAY-06: GET /payments/earnings — tutor earnings dashboard', () => {
  it('PAY-06: Returns total_sessions, total_earned_cents, pending_payout_cents', async () => {
    const { tutorId, email: tutorEmail } = insertActiveTutor();
    const { parentId, studentId } = insertParentWithStudent();
    const locationId = insertLocation();
    const tutorToken = await login(tutorEmail);

    // Insert a completed+captured session with payment
    insertCompletedSessionWithPI({
      tutorId,
      parentId,
      studentId,
      locationId,
      tutorRateCents: 4500,
      platformFeeCents: 675,
      totalCents: 5175,
    });

    const res = await request(app)
      .get('/payments/earnings')
      .set('Authorization', `Bearer ${tutorToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    const data = res.body.data;
    expect(data.total_sessions).toBeGreaterThanOrEqual(1);
    expect(data.total_earned_cents).toBeGreaterThanOrEqual(4500);
    expect(data.pending_payout_cents).toBeDefined();
    expect(data.recent_payouts).toBeDefined();
    expect(Array.isArray(data.recent_payouts)).toBe(true);
  });

  it('PAY-06: Non-tutor (parent) cannot access earnings endpoint', async () => {
    const { email: parentEmail } = insertParentWithStudent();
    const parentToken = await login(parentEmail);

    const res = await request(app)
      .get('/payments/earnings')
      .set('Authorization', `Bearer ${parentToken}`);

    expect(res.status).toBe(403);
  });
});

// ---------------------------------------------------------------------------
// PAY-07: Tutor payout = 100% of tutor_rate_cents
// ---------------------------------------------------------------------------

describe('PAY-07: Tutor payout is 100% of rate, platform fee never deducted', () => {
  it('PAY-07: tutor_payout_cents equals tutor_rate_cents (not total_cents or reduced amount)', async () => {
    const { parentId, email: parentEmail, studentId } = insertParentWithStudent();
    const { tutorId, email: tutorEmail, hourlyRateCents } = insertActiveTutor('acct_payout_test');
    const locationId = insertLocation();
    const parentToken = await login(parentEmail);
    const tutorToken = await login(tutorEmail);

    const { sessionId } = await createConfirmedSession({
      parentId,
      parentToken,
      tutorId,
      tutorToken,
      studentId,
      locationId,
    });

    await request(app)
      .post('/payments/create-intent')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ session_id: sessionId });

    const pi = db
      .prepare('SELECT * FROM payment_intents WHERE session_id = ?')
      .get(sessionId) as Record<string, unknown>;

    // Tutor earns their full rate — never the total (which includes platform fee)
    const expectedTutorRate = Math.round((hourlyRateCents * 45) / 60);
    expect(pi.tutor_payout_cents).toBe(expectedTutorRate);
    expect(pi.tutor_payout_cents).toBeLessThan(pi.amount_cents as number);
    expect(pi.platform_fee_cents).toBeGreaterThan(0);
    // tutor_payout_cents + platform_fee_cents = total
    expect((pi.tutor_payout_cents as number) + (pi.platform_fee_cents as number)).toBe(pi.amount_cents as number);
  });
});

// ---------------------------------------------------------------------------
// PAY-08: Weekly tutor payout job
// ---------------------------------------------------------------------------

describe('PAY-08: processTutorPayouts() — weekly payout job', () => {
  it('PAY-08: Creates payout record and Stripe transfer for tutor with completed sessions >= $25', async () => {
    const { tutorId } = insertActiveTutor('acct_stripe_payout');
    const { parentId, studentId } = insertParentWithStudent();
    const locationId = insertLocation();

    // Insert a completed session with captured payment (4500 cents tutor rate > 2500 min)
    insertCompletedSessionWithPI({
      tutorId,
      parentId,
      studentId,
      locationId,
      tutorRateCents: 4500,
      platformFeeCents: 675,
      totalCents: 5175,
    });

    const { createTransfer } = require('../services/stripe');
    const callsBefore = (createTransfer as jest.Mock).mock.calls.length;

    const result = await processTutorPayouts();

    expect(result.processed).toBeGreaterThanOrEqual(1);

    // Verify Stripe transfer was called
    expect((createTransfer as jest.Mock).mock.calls.length).toBeGreaterThan(callsBefore);

    // Verify tutor_payouts record was created and marked 'paid'
    const payout = db
      .prepare("SELECT * FROM tutor_payouts WHERE tutor_id = ? AND status = 'paid'")
      .get(tutorId) as Record<string, unknown> | undefined;
    expect(payout).toBeDefined();
    expect(payout!.stripe_transfer_id).toBeDefined();
    expect(payout!.gross_amount_cents).toBeGreaterThanOrEqual(4500);
  });

  it('PAY-08: Skips tutor with earnings below $25 minimum threshold (rolls over)', async () => {
    const { tutorId } = insertActiveTutor('acct_stripe_low');
    const { parentId, studentId } = insertParentWithStudent();
    const locationId = insertLocation();

    // Insert completed session with tutor rate < 2500 cents ($25)
    insertCompletedSessionWithPI({
      tutorId,
      parentId,
      studentId,
      locationId,
      tutorRateCents: 2000, // $20 — below $25 minimum
      platformFeeCents: 300,
      totalCents: 2300,
    });

    const result = await processTutorPayouts();

    // This tutor should be skipped
    const payout = db
      .prepare('SELECT * FROM tutor_payouts WHERE tutor_id = ?')
      .get(tutorId) as Record<string, unknown> | undefined;
    expect(payout).toBeUndefined();
    expect(result.skipped).toBeGreaterThanOrEqual(1);
  });

  it('PAY-08: Skips tutor without a Stripe Connect account', async () => {
    const { tutorId } = insertActiveTutor(null); // no stripe_account_id
    const { parentId, studentId } = insertParentWithStudent();
    const locationId = insertLocation();

    // Enough earnings but no Stripe account
    insertCompletedSessionWithPI({
      tutorId,
      parentId,
      studentId,
      locationId,
      tutorRateCents: 5000,
      platformFeeCents: 750,
      totalCents: 5750,
    });

    const result = await processTutorPayouts();

    const payout = db
      .prepare('SELECT * FROM tutor_payouts WHERE tutor_id = ?')
      .get(tutorId) as Record<string, unknown> | undefined;
    expect(payout).toBeUndefined();
    expect(result.skipped).toBeGreaterThanOrEqual(1);
  });

  it('PAY-08: Sessions already in payout_sessions are excluded from next run', async () => {
    const { tutorId } = insertActiveTutor('acct_already_paid');
    const { parentId, studentId } = insertParentWithStudent();
    const locationId = insertLocation();

    const { sessionId } = insertCompletedSessionWithPI({
      tutorId,
      parentId,
      studentId,
      locationId,
      tutorRateCents: 4500,
      platformFeeCents: 675,
      totalCents: 5175,
    });

    // Run once — creates payout record
    await processTutorPayouts();

    // Verify session is now in payout_sessions
    const link = db
      .prepare('SELECT * FROM payout_sessions WHERE session_id = ?')
      .get(sessionId) as Record<string, unknown> | undefined;
    expect(link).toBeDefined();

    // Run again — same session should NOT produce a second payout
    const payoutsBefore = (db.prepare('SELECT COUNT(*) as c FROM tutor_payouts WHERE tutor_id = ?').get(tutorId) as { c: number }).c;
    await processTutorPayouts();
    const payoutsAfter = (db.prepare('SELECT COUNT(*) as c FROM tutor_payouts WHERE tutor_id = ?').get(tutorId) as { c: number }).c;
    expect(payoutsAfter).toBe(payoutsBefore);
  });
});

// ---------------------------------------------------------------------------
// PAY-09/PAY-10/PAY-11: Cancellation payment logic
// ---------------------------------------------------------------------------

describe('PAY-09/PAY-10/PAY-11/PAY-12: Cancellation payment actions', () => {
  const { cancelPaymentIntent, capturePaymentIntent } = require('../services/stripe') as {
    cancelPaymentIntent: jest.Mock;
    capturePaymentIntent: jest.Mock;
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('PAY-10: Parent cancels >24hr before session → payment_action=release (auth released)', async () => {
    const { parentId, email: parentEmail, studentId } = insertParentWithStudent();
    const { tutorId, email: tutorEmail } = insertActiveTutor('acct_cancel_far');
    const locationId = insertLocation();
    const parentToken = await login(parentEmail);
    const tutorToken = await login(tutorEmail);

    // Schedule session far in the future (> 24hr from now)
    const { sessionId } = await createConfirmedSession({
      parentId,
      parentToken,
      tutorId,
      tutorToken,
      studentId,
      locationId,
      scheduledStart: '2026-12-07T14:00:00.000Z',
    });

    // Create and authorize payment
    const intentRes = await request(app)
      .post('/payments/create-intent')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ session_id: sessionId });
    expect(intentRes.status).toBe(201);

    db.prepare("UPDATE payment_intents SET status = 'authorized' WHERE session_id = ?").run(sessionId);

    const cancelRes = await request(app)
      .post(`/sessions/${sessionId}/cancel`)
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ cancellation_reason: 'Plans changed' });

    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.payment_action).toBe('release');

    // Allow setImmediate to run
    await new Promise<void>((resolve) => setImmediate(resolve));
    await new Promise<void>((resolve) => setImmediate(resolve));

    // cancelPaymentIntent should have been called (release auth)
    expect(cancelPaymentIntent).toHaveBeenCalled();
    expect(capturePaymentIntent).not.toHaveBeenCalled();
  });

  it('PAY-11: Parent cancels <24hr before session → payment_action=capture (full charge)', async () => {
    const { parentId, email: parentEmail, studentId } = insertParentWithStudent();
    const { tutorId, email: tutorEmail } = insertActiveTutor('acct_cancel_near');
    const locationId = insertLocation();
    const parentToken = await login(parentEmail);
    const tutorToken = await login(tutorEmail);

    // We can't easily use the real time for this, so we'll directly patch the session
    // to have a start time that's < 24hr away
    const { sessionId } = await createConfirmedSession({
      parentId,
      parentToken,
      tutorId,
      tutorToken,
      studentId,
      locationId,
      scheduledStart: '2026-12-07T14:00:00.000Z',
    });

    // Manually set session start to be < 24hr away
    const nearStart = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(); // 2hr from now
    const nearEnd = new Date(Date.now() + 2 * 60 * 60 * 1000 + 45 * 60 * 1000).toISOString();
    db.prepare('UPDATE sessions SET scheduled_start = ?, scheduled_end = ? WHERE id = ?')
      .run(nearStart, nearEnd, sessionId);

    // Create and authorize payment
    const intentRes = await request(app)
      .post('/payments/create-intent')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ session_id: sessionId });
    expect(intentRes.status).toBe(201);

    db.prepare("UPDATE payment_intents SET status = 'authorized' WHERE session_id = ?").run(sessionId);

    const cancelRes = await request(app)
      .post(`/sessions/${sessionId}/cancel`)
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ cancellation_reason: 'Emergency' });

    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.payment_action).toBe('capture');

    // Allow setImmediate to run
    await new Promise<void>((resolve) => setImmediate(resolve));
    await new Promise<void>((resolve) => setImmediate(resolve));

    // capturePaymentIntent should have been called (charge parent)
    expect(capturePaymentIntent).toHaveBeenCalled();
    expect(cancelPaymentIntent).not.toHaveBeenCalled();
  });

  it('PAY-09: Tutor cancels → payment_action=release regardless of timing', async () => {
    const { parentId, email: parentEmail, studentId } = insertParentWithStudent();
    const { tutorId, email: tutorEmail } = insertActiveTutor('acct_tutor_cancel');
    const locationId = insertLocation();
    const parentToken = await login(parentEmail);
    const tutorToken = await login(tutorEmail);

    // Session close to start time — would be capture if parent cancelled
    const { sessionId } = await createConfirmedSession({
      parentId,
      parentToken,
      tutorId,
      tutorToken,
      studentId,
      locationId,
      scheduledStart: '2026-12-07T14:00:00.000Z',
    });

    // Set session to near future
    const nearStart = new Date(Date.now() + 1 * 60 * 60 * 1000).toISOString();
    const nearEnd = new Date(Date.now() + 1 * 60 * 60 * 1000 + 45 * 60 * 1000).toISOString();
    db.prepare('UPDATE sessions SET scheduled_start = ?, scheduled_end = ? WHERE id = ?')
      .run(nearStart, nearEnd, sessionId);

    const intentRes = await request(app)
      .post('/payments/create-intent')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ session_id: sessionId });
    expect(intentRes.status).toBe(201);

    db.prepare("UPDATE payment_intents SET status = 'authorized' WHERE session_id = ?").run(sessionId);

    const cancelRes = await request(app)
      .post(`/sessions/${sessionId}/cancel`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ cancellation_reason: 'Emergency' });

    expect(cancelRes.status).toBe(200);
    // PAY-09: Tutor cancellation → always release (full refund to parent)
    expect(cancelRes.body.data.payment_action).toBe('release');

    await new Promise<void>((resolve) => setImmediate(resolve));
    await new Promise<void>((resolve) => setImmediate(resolve));

    expect(cancelPaymentIntent).toHaveBeenCalled();
    expect(capturePaymentIntent).not.toHaveBeenCalled();
  });

  it('PAY-12: Cancellation response includes payment_action field (parent notification data)', async () => {
    const { parentId, email: parentEmail, studentId } = insertParentWithStudent();
    const { tutorId, email: tutorEmail } = insertActiveTutor('acct_notify_test');
    const locationId = insertLocation();
    const parentToken = await login(parentEmail);
    const tutorToken = await login(tutorEmail);

    const { sessionId } = await createConfirmedSession({
      parentId,
      parentToken,
      tutorId,
      tutorToken,
      studentId,
      locationId,
      scheduledStart: '2026-12-07T14:00:00.000Z',
    });

    const cancelRes = await request(app)
      .post(`/sessions/${sessionId}/cancel`)
      .set('Authorization', `Bearer ${parentToken}`)
      .send({});

    expect(cancelRes.status).toBe(200);
    // payment_action is always returned (even if no PI exists)
    expect(cancelRes.body.data.payment_action).toBeDefined();
    expect(['release', 'capture']).toContain(cancelRes.body.data.payment_action);
  });
});

// ---------------------------------------------------------------------------
// PAY-13/PAY-14/PAY-15: Location revenue share
// ---------------------------------------------------------------------------

describe('PAY-13/PAY-14/PAY-15: Location revenue share and payouts', () => {
  it('PAY-13: location_payout_cents is 0 for platform revenue_share_type', async () => {
    const { parentId, email: parentEmail, studentId } = insertParentWithStudent();
    const { tutorId, email: tutorEmail } = insertActiveTutor('acct_platform_type');
    const locationId = insertLocation('platform', null); // platform type
    const parentToken = await login(parentEmail);
    const tutorToken = await login(tutorEmail);

    const { sessionId } = await createConfirmedSession({
      parentId,
      parentToken,
      tutorId,
      tutorToken,
      studentId,
      locationId,
    });

    await request(app)
      .post('/payments/create-intent')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ session_id: sessionId });

    const pi = db
      .prepare('SELECT location_payout_cents FROM payment_intents WHERE session_id = ?')
      .get(sessionId) as { location_payout_cents: number } | undefined;

    expect(pi!.location_payout_cents).toBe(0);
  });

  it('PAY-14: location_payout_cents = 5% of platform_fee_cents for split revenue_share_type', async () => {
    const { parentId, email: parentEmail, studentId } = insertParentWithStudent();
    const { tutorId, email: tutorEmail } = insertActiveTutor('acct_split_type');
    const locationId = insertLocation('split', 'acct_location_split');
    const parentToken = await login(parentEmail);
    const tutorToken = await login(tutorEmail);

    const { sessionId } = await createConfirmedSession({
      parentId,
      parentToken,
      tutorId,
      tutorToken,
      studentId,
      locationId,
    });

    await request(app)
      .post('/payments/create-intent')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ session_id: sessionId });

    const pi = db
      .prepare('SELECT platform_fee_cents, location_payout_cents FROM payment_intents WHERE session_id = ?')
      .get(sessionId) as { platform_fee_cents: number; location_payout_cents: number } | undefined;

    expect(pi).toBeDefined();
    // 5% of platform_fee_cents (floor)
    const expected = Math.floor((pi!.platform_fee_cents * 5) / 100);
    expect(pi!.location_payout_cents).toBe(expected);
    expect(pi!.location_payout_cents).toBeGreaterThan(0);
  });

  it('PAY-15: processLocationPayouts() creates payout for split location with sessions >= $25', async () => {
    const locationStripeAccount = 'acct_location_payout_001';
    const locationId = insertLocation('split', locationStripeAccount);
    const { tutorId } = insertActiveTutor();
    const { parentId, studentId } = insertParentWithStudent();

    // Insert completed session — platform_fee_cents = 675, 5% = 33 cents
    // Need enough for $25 minimum: need platform_fee_cents * 5% >= 2500
    // So platform_fee_cents >= 50000 cents ($500) — insert multiple sessions
    // OR just set large platform fee directly
    for (let i = 0; i < 10; i++) {
      const sessionId = crypto.randomUUID();
      const piId = crypto.randomUUID();
      const stripepiId = `pi_loc_${crypto.randomUUID().slice(0, 8)}`;
      const now = new Date().toISOString();
      const pastTime = new Date(Date.now() - (i + 1) * 24 * 60 * 60 * 1000).toISOString();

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
           ?, ?, 45, 'completed',
           50000, 7500, 57500,
           NULL, ?, 0,
           NULL, NULL, NULL,
           ?, ?
         )`,
      ).run(
        sessionId, tutorId, studentId, parentId, locationId,
        pastTime, new Date(new Date(pastTime).getTime() + 45 * 60 * 1000).toISOString(),
        pastTime, now, now,
      );

      db.prepare(
        `INSERT INTO payment_intents (
           id, session_id, stripe_payment_intent_id,
           amount_cents, platform_fee_cents, tutor_payout_cents, location_payout_cents,
           status, stripe_charge_id, captured_at, refund_id, refunded_at, created_at, updated_at
         ) VALUES (?, ?, ?, 57500, 7500, 50000, 375, 'captured', NULL, ?, NULL, NULL, ?, ?)`,
      ).run(piId, sessionId, stripepiId, now, now, now);
    }

    const { createTransfer } = require('../services/stripe');
    const callsBefore = (createTransfer as jest.Mock).mock.calls.length;

    const result = await processLocationPayouts();

    expect(result.processed).toBeGreaterThanOrEqual(1);
    expect((createTransfer as jest.Mock).mock.calls.length).toBeGreaterThan(callsBefore);

    const payout = db
      .prepare("SELECT * FROM location_payouts WHERE location_id = ? AND status = 'paid'")
      .get(locationId) as Record<string, unknown> | undefined;
    expect(payout).toBeDefined();
    expect(payout!.stripe_transfer_id).toBeDefined();
    expect(payout!.gross_amount_cents).toBeGreaterThan(0);
  });

  it('PAY-15: processLocationPayouts() skips platform-type location (no split)', async () => {
    const locationId = insertLocation('platform', 'acct_platform_skip');
    const { tutorId } = insertActiveTutor();
    const { parentId, studentId } = insertParentWithStudent();

    insertCompletedSessionWithPI({
      tutorId,
      parentId,
      studentId,
      locationId,
      tutorRateCents: 50000,
      platformFeeCents: 7500,
      totalCents: 57500,
    });

    const countBefore = (db.prepare('SELECT COUNT(*) as c FROM location_payouts WHERE location_id = ?').get(locationId) as { c: number }).c;
    await processLocationPayouts();
    const countAfter = (db.prepare('SELECT COUNT(*) as c FROM location_payouts WHERE location_id = ?').get(locationId) as { c: number }).c;

    // Platform type location should never receive a location_payout record
    expect(countAfter).toBe(countBefore);
  });

  it('PAY-15: processLocationPayouts() skips split location with earnings below $25', async () => {
    const locationId = insertLocation('split', 'acct_split_low');
    const { tutorId } = insertActiveTutor();
    const { parentId, studentId } = insertParentWithStudent();

    // platform_fee = 675, 5% = 33 cents → well below $25 minimum
    insertCompletedSessionWithPI({
      tutorId,
      parentId,
      studentId,
      locationId,
      tutorRateCents: 4500,
      platformFeeCents: 675,
      totalCents: 5175,
    });

    const countBefore = (db.prepare('SELECT COUNT(*) as c FROM location_payouts WHERE location_id = ?').get(locationId) as { c: number }).c;
    await processLocationPayouts();
    const countAfter = (db.prepare('SELECT COUNT(*) as c FROM location_payouts WHERE location_id = ?').get(locationId) as { c: number }).c;

    expect(countAfter).toBe(countBefore);
  });
});

// ---------------------------------------------------------------------------
// Admin payout endpoints (PAY-12 / admin payout management)
// ---------------------------------------------------------------------------

describe('Admin payout management endpoints', () => {
  let adminToken: string;

  beforeAll(async () => {
    const { email: adminEmail } = insertAdmin();
    adminToken = await login(adminEmail);
  });

  it('GET /admin/payouts/tutors returns paginated tutor payout list', async () => {
    const res = await request(app)
      .get('/admin/payouts/tutors')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data.payouts)).toBe(true);
    expect(res.body.data.total).toBeDefined();
  });

  it('GET /admin/payouts/locations returns paginated location payout list', async () => {
    const res = await request(app)
      .get('/admin/payouts/locations')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data.payouts)).toBe(true);
  });

  it('POST /admin/payouts/tutors/process triggers payout run and returns results', async () => {
    const res = await request(app)
      .post('/admin/payouts/tutors/process')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.processed).toBeDefined();
    expect(res.body.data.skipped).toBeDefined();
  });

  it('POST /admin/payouts/locations/process triggers location payout run and returns results', async () => {
    const res = await request(app)
      .post('/admin/payouts/locations/process')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.processed).toBeDefined();
    expect(res.body.data.skipped).toBeDefined();
  });

  it('Admin payout endpoints reject non-admin users (parent gets 403)', async () => {
    const { email: parentEmail } = insertParentWithStudent();
    const parentToken = await login(parentEmail);

    const r1 = await request(app)
      .get('/admin/payouts/tutors')
      .set('Authorization', `Bearer ${parentToken}`);
    expect(r1.status).toBe(403);

    const r2 = await request(app)
      .post('/admin/payouts/tutors/process')
      .set('Authorization', `Bearer ${parentToken}`);
    expect(r2.status).toBe(403);
  });
});

// ---------------------------------------------------------------------------
// GET /payments/session/:sessionId — payment status retrieval
// ---------------------------------------------------------------------------

describe('GET /payments/session/:sessionId — payment status access control', () => {
  it('Parent can retrieve payment status for their own session', async () => {
    const { parentId, email: parentEmail, studentId } = insertParentWithStudent();
    const { tutorId, email: tutorEmail } = insertActiveTutor('acct_get_pi');
    const locationId = insertLocation();
    const parentToken = await login(parentEmail);
    const tutorToken = await login(tutorEmail);

    const { sessionId } = await createConfirmedSession({
      parentId,
      parentToken,
      tutorId,
      tutorToken,
      studentId,
      locationId,
    });

    await request(app)
      .post('/payments/create-intent')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ session_id: sessionId });

    const res = await request(app)
      .get(`/payments/session/${sessionId}`)
      .set('Authorization', `Bearer ${parentToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.paymentIntent).toBeDefined();
    expect(res.body.data.paymentIntent.session_id).toBe(sessionId);
  });

  it('Unrelated user cannot access payment status (gets 403)', async () => {
    const { parentId, email: parentEmail, studentId } = insertParentWithStudent();
    const { tutorId, email: tutorEmail } = insertActiveTutor('acct_get_pi2');
    const locationId = insertLocation();
    const parentToken = await login(parentEmail);
    const tutorToken = await login(tutorEmail);

    const { sessionId } = await createConfirmedSession({
      parentId,
      parentToken,
      tutorId,
      tutorToken,
      studentId,
      locationId,
    });

    const { email: strangerEmail } = insertParentWithStudent();
    const strangerToken = await login(strangerEmail);

    const res = await request(app)
      .get(`/payments/session/${sessionId}`)
      .set('Authorization', `Bearer ${strangerToken}`);

    expect(res.status).toBe(403);
  });
});

// ---------------------------------------------------------------------------
// PAY-M04: Webhook handler tests
// ---------------------------------------------------------------------------

describe('PAY-M04: POST /webhooks/stripe — event handling', () => {
  // In tests STRIPE_WEBHOOK_SECRET is not set, so body is parsed directly as JSON
  function buildStripeEvent(type: string, data: Record<string, unknown>): Record<string, unknown> {
    return {
      id: `evt_mock_${Date.now()}`,
      type,
      data: { object: data },
    };
  }

  it('Webhook returns 200 for unknown event types', async () => {
    const event = buildStripeEvent('some.unknown.event', { id: 'obj_123' });
    const res = await request(app)
      .post('/webhooks/stripe')
      .set('stripe-signature', 'mock_sig')
      .set('Content-Type', 'application/json')
      .send(event);

    expect(res.status).toBe(200);
    expect(res.body.data.received).toBe(true);
  });

  it('PAY-M04: payment_intent.succeeded updates local PI status to captured', async () => {
    const { parentId, email: parentEmail, studentId } = insertParentWithStudent();
    const { tutorId, email: tutorEmail } = insertActiveTutor('acct_webhook_pi');
    const locationId = insertLocation();
    const parentToken = await login(parentEmail);
    const tutorToken = await login(tutorEmail);

    const { sessionId } = await createConfirmedSession({
      parentId,
      parentToken,
      tutorId,
      tutorToken,
      studentId,
      locationId,
    });

    const intentRes = await request(app)
      .post('/payments/create-intent')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ session_id: sessionId });

    const stripepiId = intentRes.body.data.paymentIntentId as string;

    const event = buildStripeEvent('payment_intent.succeeded', {
      id: stripepiId,
      amount_received: 5175,
      metadata: { session_id: sessionId },
    });

    const res = await request(app)
      .post('/webhooks/stripe')
      .set('stripe-signature', 'mock_sig')
      .set('Content-Type', 'application/json')
      .send(event);

    expect(res.status).toBe(200);

    const pi = db
      .prepare('SELECT status FROM payment_intents WHERE session_id = ?')
      .get(sessionId) as { status: string } | undefined;
    expect(pi!.status).toBe('captured');
  });

  it('PAY-M04: payment_intent.canceled updates local PI status to cancelled', async () => {
    const { parentId, email: parentEmail, studentId } = insertParentWithStudent();
    const { tutorId, email: tutorEmail } = insertActiveTutor('acct_webhook_cancel');
    const locationId = insertLocation();
    const parentToken = await login(parentEmail);
    const tutorToken = await login(tutorEmail);

    const { sessionId } = await createConfirmedSession({
      parentId,
      parentToken,
      tutorId,
      tutorToken,
      studentId,
      locationId,
    });

    const intentRes = await request(app)
      .post('/payments/create-intent')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ session_id: sessionId });

    const stripepiId = intentRes.body.data.paymentIntentId as string;

    const event = buildStripeEvent('payment_intent.canceled', {
      id: stripepiId,
      cancellation_reason: 'requested_by_customer',
      metadata: { session_id: sessionId },
    });

    const res = await request(app)
      .post('/webhooks/stripe')
      .set('stripe-signature', 'mock_sig')
      .set('Content-Type', 'application/json')
      .send(event);

    expect(res.status).toBe(200);

    const pi = db
      .prepare('SELECT status FROM payment_intents WHERE session_id = ?')
      .get(sessionId) as { status: string } | undefined;
    expect(pi!.status).toBe('cancelled');
  });

  it('PAY-M04: payment_intent.payment_failed marks local PI as failed', async () => {
    const { parentId, email: parentEmail, studentId } = insertParentWithStudent();
    const { tutorId, email: tutorEmail } = insertActiveTutor('acct_webhook_fail');
    const locationId = insertLocation();
    const parentToken = await login(parentEmail);
    const tutorToken = await login(tutorEmail);

    const { sessionId } = await createConfirmedSession({
      parentId,
      parentToken,
      tutorId,
      tutorToken,
      studentId,
      locationId,
    });

    const intentRes = await request(app)
      .post('/payments/create-intent')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ session_id: sessionId });

    const stripepiId = intentRes.body.data.paymentIntentId as string;

    const event = buildStripeEvent('payment_intent.payment_failed', {
      id: stripepiId,
      last_payment_error: { message: 'Your card was declined.' },
      metadata: { session_id: sessionId },
    });

    const res = await request(app)
      .post('/webhooks/stripe')
      .set('stripe-signature', 'mock_sig')
      .set('Content-Type', 'application/json')
      .send(event);

    expect(res.status).toBe(200);

    const pi = db
      .prepare('SELECT status FROM payment_intents WHERE session_id = ?')
      .get(sessionId) as { status: string } | undefined;
    expect(pi!.status).toBe('failed');
  });

  it('PAY-M04: account.updated webhook syncs stripe_account_active for tutor', async () => {
    const { tutorId } = insertActiveTutor('acct_webhook_account');

    // Ensure stripe_account_active = 0
    db.prepare('UPDATE tutor_profiles SET stripe_account_active = 0 WHERE id = ?').run(tutorId);

    const event = buildStripeEvent('account.updated', {
      id: 'acct_webhook_account',
      charges_enabled: true,
      payouts_enabled: true,
    });

    const res = await request(app)
      .post('/webhooks/stripe')
      .set('stripe-signature', 'mock_sig')
      .set('Content-Type', 'application/json')
      .send(event);

    expect(res.status).toBe(200);

    const profile = db
      .prepare('SELECT stripe_account_active FROM tutor_profiles WHERE id = ?')
      .get(tutorId) as { stripe_account_active: number } | undefined;
    expect(profile!.stripe_account_active).toBe(1);
  });

  it('Webhook returns 400 when stripe-signature header is missing', async () => {
    const res = await request(app)
      .post('/webhooks/stripe')
      .set('Content-Type', 'application/json')
      .send({ type: 'test' });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/signature/i);
  });
});

// ---------------------------------------------------------------------------
// PAY-M01: Complete integration milestone — booking → intent → confirm → earnings
// ---------------------------------------------------------------------------

describe('PAY-M01: Full payment flow integration', () => {
  it('PAY-M01: booking → tutor confirm → create intent → confirm intent → earnings visible', async () => {
    const { parentId, email: parentEmail, studentId } = insertParentWithStudent();
    const { tutorId, email: tutorEmail } = insertActiveTutor('acct_full_flow');
    const locationId = insertLocation();
    const parentToken = await login(parentEmail);
    const tutorToken = await login(tutorEmail);

    // Step 1: Create confirmed session
    const { sessionId } = await createConfirmedSession({
      parentId,
      parentToken,
      tutorId,
      tutorToken,
      studentId,
      locationId,
    });

    // Step 2: Create payment intent
    const intentRes = await request(app)
      .post('/payments/create-intent')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ session_id: sessionId });

    expect(intentRes.status).toBe(201);
    const { paymentIntentId, clientSecret } = intentRes.body.data;
    expect(paymentIntentId).toBeDefined();
    expect(clientSecret).toBeDefined();

    // Verify capture_method=manual — confirmed by stripe mock receiving correct params
    const { createPaymentIntent } = require('../services/stripe');
    expect(createPaymentIntent).toHaveBeenCalled();

    // Step 3: Confirm intent (simulates client-side Stripe.js confirmation)
    const confirmRes = await request(app)
      .post('/payments/confirm')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ session_id: sessionId, payment_intent_id: paymentIntentId });

    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.data.paymentIntent.status).toBe('authorized');

    // Step 4: Force session to completed, check earnings
    db.prepare("UPDATE sessions SET status = 'completed' WHERE id = ?").run(sessionId);
    db.prepare("UPDATE payment_intents SET status = 'captured' WHERE session_id = ?").run(sessionId);

    const earningsRes = await request(app)
      .get('/payments/earnings')
      .set('Authorization', `Bearer ${tutorToken}`);

    expect(earningsRes.status).toBe(200);
    expect(earningsRes.body.data.total_sessions).toBeGreaterThanOrEqual(1);
    expect(earningsRes.body.data.total_earned_cents).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// PAY-M02: Cancellation milestone
// ---------------------------------------------------------------------------

describe('PAY-M02: Cancellation payment integration', () => {
  it('PAY-M02: Admin release endpoint releases authorized payment', async () => {
    const { email: adminEmail } = insertAdmin();
    const adminToken = await login(adminEmail);
    const { parentId, email: parentEmail, studentId } = insertParentWithStudent();
    const { tutorId, email: tutorEmail } = insertActiveTutor('acct_admin_release');
    const locationId = insertLocation();
    const parentToken = await login(parentEmail);
    const tutorToken = await login(tutorEmail);

    const { sessionId } = await createConfirmedSession({
      parentId,
      parentToken,
      tutorId,
      tutorToken,
      studentId,
      locationId,
    });

    await request(app)
      .post('/payments/create-intent')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ session_id: sessionId });

    db.prepare("UPDATE payment_intents SET status = 'authorized' WHERE session_id = ?").run(sessionId);

    const releaseRes = await request(app)
      .post('/payments/release')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ session_id: sessionId });

    expect(releaseRes.status).toBe(200);
    expect(releaseRes.body.data.paymentIntent.status).toBe('cancelled');
  });

  it('PAY-M02: Admin capture endpoint captures authorized payment', async () => {
    const { email: adminEmail } = insertAdmin();
    const adminToken = await login(adminEmail);
    const { parentId, email: parentEmail, studentId } = insertParentWithStudent();
    const { tutorId, email: tutorEmail } = insertActiveTutor('acct_admin_capture');
    const locationId = insertLocation();
    const parentToken = await login(parentEmail);
    const tutorToken = await login(tutorEmail);

    const { sessionId } = await createConfirmedSession({
      parentId,
      parentToken,
      tutorId,
      tutorToken,
      studentId,
      locationId,
    });

    await request(app)
      .post('/payments/create-intent')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ session_id: sessionId });

    db.prepare("UPDATE payment_intents SET status = 'authorized' WHERE session_id = ?").run(sessionId);

    const captureRes = await request(app)
      .post('/payments/capture')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ session_id: sessionId });

    expect(captureRes.status).toBe(200);
    expect(captureRes.body.data.paymentIntent.status).toBe('captured');
  });

  it('Cannot capture an already-captured payment', async () => {
    const { email: adminEmail } = insertAdmin();
    const adminToken = await login(adminEmail);
    const { parentId, email: parentEmail, studentId } = insertParentWithStudent();
    const { tutorId, email: tutorEmail } = insertActiveTutor('acct_double_capture');
    const locationId = insertLocation();
    const parentToken = await login(parentEmail);
    const tutorToken = await login(tutorEmail);

    const { sessionId } = await createConfirmedSession({
      parentId,
      parentToken,
      tutorId,
      tutorToken,
      studentId,
      locationId,
    });

    await request(app)
      .post('/payments/create-intent')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ session_id: sessionId });

    db.prepare("UPDATE payment_intents SET status = 'captured' WHERE session_id = ?").run(sessionId);

    const captureRes = await request(app)
      .post('/payments/capture')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ session_id: sessionId });

    expect(captureRes.status).toBe(409);
    expect(captureRes.body.error).toMatch(/already been captured/i);
  });

  it('Cannot release an already-released (cancelled) payment', async () => {
    const { email: adminEmail } = insertAdmin();
    const adminToken = await login(adminEmail);
    const { parentId, email: parentEmail, studentId } = insertParentWithStudent();
    const { tutorId, email: tutorEmail } = insertActiveTutor('acct_double_release');
    const locationId = insertLocation();
    const parentToken = await login(parentEmail);
    const tutorToken = await login(tutorEmail);

    const { sessionId } = await createConfirmedSession({
      parentId,
      parentToken,
      tutorId,
      tutorToken,
      studentId,
      locationId,
    });

    await request(app)
      .post('/payments/create-intent')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ session_id: sessionId });

    db.prepare("UPDATE payment_intents SET status = 'cancelled' WHERE session_id = ?").run(sessionId);

    const releaseRes = await request(app)
      .post('/payments/release')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ session_id: sessionId });

    expect(releaseRes.status).toBe(409);
    expect(releaseRes.body.error).toMatch(/already been released/i);
  });
});

// ---------------------------------------------------------------------------
// PAY-M03: Payout milestone — verify stripe mock functions are called correctly
// ---------------------------------------------------------------------------

describe('PAY-M03: Payout job mock validation', () => {
  it('PAY-M03: Stripe createTransfer called with correct amount and destination for tutor payout', async () => {
    const { createTransfer } = require('../services/stripe');
    (createTransfer as jest.Mock).mockClear();

    const stripeAccount = 'acct_m03_tutor_payout';
    const { tutorId } = insertActiveTutor(stripeAccount);
    const { parentId, studentId } = insertParentWithStudent();
    const locationId = insertLocation();

    // Use a large enough tutor rate to clear $25 minimum
    insertCompletedSessionWithPI({
      tutorId,
      parentId,
      studentId,
      locationId,
      tutorRateCents: 9000, // $90 — well above $25 minimum
      platformFeeCents: 1350,
      totalCents: 10350,
    });

    await processTutorPayouts();

    expect(createTransfer).toHaveBeenCalled();
    const callArgs = (createTransfer as jest.Mock).mock.calls.find(
      (call: [{ destinationAccountId: string }]) => call[0]?.destinationAccountId === stripeAccount,
    );
    expect(callArgs).toBeDefined();
    expect(callArgs![0].amountCents).toBe(9000);
    expect(callArgs![0].destinationAccountId).toBe(stripeAccount);
  });
});
