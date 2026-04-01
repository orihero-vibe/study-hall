import crypto from 'crypto';
import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth.js';
import { requireRole } from '../middleware/roles.js';
import { validate } from '../middleware/validate.js';
import db from '../db.js';
import {
  createPaymentIntent,
  capturePaymentIntent,
  cancelPaymentIntent,
  createConnectAccount,
  createAccountLink,
  retrieveConnectAccount,
} from '../services/stripe.js';
import { LOCATION_REVENUE_SHARE_PERCENT } from '@studyhall/shared';
import type {
  Session,
  TutorProfile,
  Location,
  PaymentIntent as DBPaymentIntent,
} from '@studyhall/shared';

const router = Router();

// ---------------------------------------------------------------------------
// Validation schemas
// ---------------------------------------------------------------------------

const createIntentSchema = z.object({
  session_id: z.string().uuid(),
});

const confirmIntentSchema = z.object({
  session_id: z.string().uuid(),
  payment_intent_id: z.string().min(1),
});

const internalActionSchema = z.object({
  session_id: z.string().uuid(),
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Look up the location_revenue_share_percent from platform_config.
 * Falls back to the shared constant (5).
 */
function getLocationRevenueSharePercent(): number {
  const row = db
    .prepare('SELECT value FROM platform_config WHERE key = ?')
    .get('location_revenue_share_percent') as { value: string } | undefined;
  return row ? parseInt(row.value, 10) : LOCATION_REVENUE_SHARE_PERCENT;
}

/**
 * Calculate how many cents the location should receive.
 * Only applicable when revenue_share_type = 'split'.
 * Formula: 5% of platform_fee_cents (rounded down).
 */
function calcLocationPayout(platformFeeCents: number): number {
  const pct = getLocationRevenueSharePercent();
  return Math.floor((platformFeeCents * pct) / 100);
}

// ---------------------------------------------------------------------------
// POST /payments/create-intent — create a Stripe PaymentIntent (parent)
// ---------------------------------------------------------------------------

router.post(
  '/create-intent',
  authenticate,
  requireRole('parent'),
  validate(createIntentSchema),
  async (req: Request, res: Response): Promise<void> => {
    const parentId = req.user!.id;
    const { session_id } = req.body as { session_id: string };

    // 1. Verify the session belongs to this parent
    const session = db
      .prepare('SELECT * FROM sessions WHERE id = ? AND parent_id = ?')
      .get(session_id, parentId) as Session | undefined;

    if (!session) {
      res.status(404).json({ success: false, error: 'Session not found or access denied' });
      return;
    }

    // 2. Session must be confirmed — payment is authorised after tutor confirms
    if (session.status !== 'confirmed') {
      res.status(409).json({
        success: false,
        error: `Cannot create payment intent for session with status '${session.status}'. Session must be confirmed first.`,
      });
      return;
    }

    // 3. Check no existing payment_intent for this session
    const existing = db
      .prepare('SELECT id FROM payment_intents WHERE session_id = ?')
      .get(session_id) as { id: string } | undefined;

    if (existing) {
      res.status(409).json({
        success: false,
        error: 'A payment intent already exists for this session',
      });
      return;
    }

    // 4. Get the tutor's Stripe account (use mock ID if not set in dev)
    const tutor = db
      .prepare('SELECT stripe_account_id FROM tutor_profiles WHERE id = ?')
      .get(session.tutor_id) as Pick<TutorProfile, 'stripe_account_id'> | undefined;

    if (!tutor) {
      res.status(404).json({ success: false, error: 'Tutor not found' });
      return;
    }

    const tutorStripeAccountId =
      tutor.stripe_account_id ?? `mock_acct_${session.tutor_id}`;

    // 5. Get location to determine location_payout_cents
    const location = db
      .prepare('SELECT revenue_share_type, stripe_account_id FROM locations WHERE id = ?')
      .get(session.location_id) as Pick<Location, 'revenue_share_type' | 'stripe_account_id'> | undefined;

    const locationPayoutCents =
      location?.revenue_share_type === 'split'
        ? calcLocationPayout(session.platform_fee_cents)
        : 0;

    // 6. Tutor payout = 100% of tutor_rate_cents (never deduct platform fee from tutor)
    const tutorPayoutCents = session.tutor_rate_cents;

    // 7. Call Stripe to create the PaymentIntent (capture_method: 'manual' enforced in service)
    let stripeResult: { id: string; client_secret: string | null; status: string };
    try {
      stripeResult = await createPaymentIntent({
        amountCents: session.total_cents,
        platformFeeCents: session.platform_fee_cents,
        tutorStripeAccountId,
        sessionId: session_id,
        tutorId: session.tutor_id,
        parentId,
        customerId: undefined,
        paymentMethodId: undefined,
      });
    } catch (err) {
      console.error('[payments/create-intent] Stripe error:', err);
      res.status(502).json({ success: false, error: 'Payment provider error. Please try again.' });
      return;
    }

    // 8. Persist to payment_intents table
    const paymentIntentRowId = crypto.randomUUID();
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO payment_intents (
        id, session_id, stripe_payment_intent_id,
        amount_cents, platform_fee_cents, tutor_payout_cents, location_payout_cents,
        status, stripe_charge_id, captured_at, refund_id, refunded_at,
        created_at, updated_at
      ) VALUES (
        ?, ?, ?,
        ?, ?, ?, ?,
        ?, NULL, NULL, NULL, NULL,
        ?, ?
      )`,
    ).run(
      paymentIntentRowId,
      session_id,
      stripeResult.id,
      session.total_cents,
      session.platform_fee_cents,
      tutorPayoutCents,
      locationPayoutCents,
      stripeResult.status,
      now,
      now,
    );

    const paymentIntentRow = db
      .prepare('SELECT * FROM payment_intents WHERE id = ?')
      .get(paymentIntentRowId) as DBPaymentIntent;

    res.status(201).json({
      success: true,
      data: {
        clientSecret: stripeResult.client_secret,
        paymentIntentId: stripeResult.id,
        paymentIntent: paymentIntentRow,
      },
    });
  },
);

// ---------------------------------------------------------------------------
// POST /payments/confirm — mark payment intent as authorized (parent)
// Called after client-side Stripe.js confirmation succeeds.
// ---------------------------------------------------------------------------

router.post(
  '/confirm',
  authenticate,
  requireRole('parent'),
  validate(confirmIntentSchema),
  (req: Request, res: Response): void => {
    const parentId = req.user!.id;
    const { session_id, payment_intent_id } = req.body as {
      session_id: string;
      payment_intent_id: string;
    };

    // Verify session belongs to this parent
    const session = db
      .prepare('SELECT id FROM sessions WHERE id = ? AND parent_id = ?')
      .get(session_id, parentId) as { id: string } | undefined;

    if (!session) {
      res.status(404).json({ success: false, error: 'Session not found or access denied' });
      return;
    }

    // Find the payment intent
    const pi = db
      .prepare(
        'SELECT * FROM payment_intents WHERE session_id = ? AND stripe_payment_intent_id = ?',
      )
      .get(session_id, payment_intent_id) as DBPaymentIntent | undefined;

    if (!pi) {
      res.status(404).json({ success: false, error: 'Payment intent not found' });
      return;
    }

    // Only update if currently in a pre-authorised state
    if (pi.status === 'captured' || pi.status === 'cancelled') {
      res.status(409).json({
        success: false,
        error: `Payment intent is already in status '${pi.status}'`,
      });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      "UPDATE payment_intents SET status = 'authorized', updated_at = ? WHERE id = ?",
    ).run(now, pi.id);

    const updated = db
      .prepare('SELECT * FROM payment_intents WHERE id = ?')
      .get(pi.id) as DBPaymentIntent;

    res.status(200).json({ success: true, data: { paymentIntent: updated } });
  },
);

// ---------------------------------------------------------------------------
// GET /payments/session/:sessionId — get payment status for a session
// ---------------------------------------------------------------------------

router.get(
  '/session/:sessionId',
  authenticate,
  (req: Request, res: Response): void => {
    const userId = req.user!.id;
    const userRole = req.user!.role;
    const { sessionId } = req.params;

    // Look up session first to enforce access control
    const session = db
      .prepare('SELECT id, parent_id, tutor_id FROM sessions WHERE id = ?')
      .get(sessionId) as Pick<Session, 'id' | 'parent_id' | 'tutor_id'> | undefined;

    if (!session) {
      res.status(404).json({ success: false, error: 'Session not found' });
      return;
    }

    const isParent = userRole === 'parent' && session.parent_id === userId;
    const isTutor = userRole === 'tutor' && session.tutor_id === userId;
    const isAdmin = userRole === 'admin';

    if (!isParent && !isTutor && !isAdmin) {
      res.status(403).json({ success: false, error: 'Access denied' });
      return;
    }

    const pi = db
      .prepare('SELECT * FROM payment_intents WHERE session_id = ?')
      .get(sessionId) as DBPaymentIntent | undefined;

    if (!pi) {
      res.status(404).json({ success: false, error: 'No payment intent found for this session' });
      return;
    }

    // Never expose client_secret after initial creation — only return safe fields
    res.status(200).json({ success: true, data: { paymentIntent: pi } });
  },
);

// ---------------------------------------------------------------------------
// POST /payments/capture — capture authorized payment (internal use)
// Called by QR check-out handler and 2hr auto-complete job.
// Accessible by admin role only (internal callers use service-to-service or
// admin credentials; Phase 4 QR routes call the capture helper directly).
// ---------------------------------------------------------------------------

router.post(
  '/capture',
  authenticate,
  requireRole('admin'),
  validate(internalActionSchema),
  async (req: Request, res: Response): Promise<void> => {
    const { session_id } = req.body as { session_id: string };

    const pi = db
      .prepare('SELECT * FROM payment_intents WHERE session_id = ?')
      .get(session_id) as DBPaymentIntent | undefined;

    if (!pi) {
      res.status(404).json({ success: false, error: 'No payment intent found for this session' });
      return;
    }

    if (pi.status === 'captured') {
      res.status(409).json({ success: false, error: 'Payment has already been captured' });
      return;
    }

    if (pi.status === 'cancelled' || pi.status === 'failed') {
      res.status(409).json({
        success: false,
        error: `Cannot capture payment in status '${pi.status}'`,
      });
      return;
    }

    try {
      await capturePaymentIntent(pi.stripe_payment_intent_id);
    } catch (err) {
      console.error('[payments/capture] Stripe error:', err);
      res.status(502).json({ success: false, error: 'Payment capture failed. Please try again.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      "UPDATE payment_intents SET status = 'captured', captured_at = ?, updated_at = ? WHERE id = ?",
    ).run(now, now, pi.id);

    // Trigger location payout transfer if applicable
    if (pi.location_payout_cents > 0) {
      const session = db
        .prepare('SELECT location_id FROM sessions WHERE id = ?')
        .get(session_id) as { location_id: string } | undefined;

      if (session) {
        const location = db
          .prepare(
            "SELECT stripe_account_id FROM locations WHERE id = ? AND revenue_share_type = 'split'",
          )
          .get(session.location_id) as { stripe_account_id: string | null } | undefined;

        if (location?.stripe_account_id) {
          try {
            const { createTransfer } = await import('../services/stripe.js');
            await createTransfer({
              amountCents: pi.location_payout_cents,
              destinationAccountId: location.stripe_account_id,
              transferGroup: session_id,
              description: `Location revenue share for session ${session_id}`,
              metadata: { session_id, payment_intent_id: pi.id },
            });
          } catch (transferErr) {
            // Log but don't fail the capture — location payout can be retried
            console.error('[payments/capture] Location transfer error:', transferErr);
          }
        }
      }
    }

    const updated = db
      .prepare('SELECT * FROM payment_intents WHERE id = ?')
      .get(pi.id) as DBPaymentIntent;

    res.status(200).json({ success: true, data: { paymentIntent: updated } });
  },
);

// ---------------------------------------------------------------------------
// POST /payments/release — cancel/release an authorized payment (internal use)
// Called by cancellation handler for full-refund scenarios.
// ---------------------------------------------------------------------------

router.post(
  '/release',
  authenticate,
  requireRole('admin'),
  validate(internalActionSchema),
  async (req: Request, res: Response): Promise<void> => {
    const { session_id } = req.body as { session_id: string };

    const pi = db
      .prepare('SELECT * FROM payment_intents WHERE session_id = ?')
      .get(session_id) as DBPaymentIntent | undefined;

    if (!pi) {
      res.status(404).json({ success: false, error: 'No payment intent found for this session' });
      return;
    }

    if (pi.status === 'cancelled') {
      res.status(409).json({ success: false, error: 'Payment has already been released' });
      return;
    }

    if (pi.status === 'captured') {
      res.status(409).json({
        success: false,
        error: 'Cannot release an already-captured payment. Use a refund instead.',
      });
      return;
    }

    try {
      await cancelPaymentIntent(pi.stripe_payment_intent_id);
    } catch (err) {
      console.error('[payments/release] Stripe error:', err);
      res.status(502).json({ success: false, error: 'Payment release failed. Please try again.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      "UPDATE payment_intents SET status = 'cancelled', updated_at = ? WHERE id = ?",
    ).run(now, pi.id);

    const updated = db
      .prepare('SELECT * FROM payment_intents WHERE id = ?')
      .get(pi.id) as DBPaymentIntent;

    res.status(200).json({ success: true, data: { paymentIntent: updated } });
  },
);

// ---------------------------------------------------------------------------
// GET /payments/earnings — tutor earnings summary
// ---------------------------------------------------------------------------

router.get(
  '/earnings',
  authenticate,
  requireRole('tutor'),
  (req: Request, res: Response): void => {
    const tutorId = req.user!.id;

    // All-time totals from captured payment intents for this tutor's sessions
    const totalsRow = db
      .prepare(
        `SELECT
           COUNT(pi.id)                  AS total_sessions,
           COALESCE(SUM(pi.tutor_payout_cents), 0) AS total_earned_cents,
           COALESCE(SUM(CASE WHEN pi.status = 'captured' THEN pi.tutor_payout_cents ELSE 0 END), 0) AS captured_cents
         FROM payment_intents pi
         JOIN sessions s ON s.id = pi.session_id
         WHERE s.tutor_id = ?
           AND pi.status = 'captured'`,
      )
      .get(tutorId) as {
        total_sessions: number;
        total_earned_cents: number;
        captured_cents: number;
      };

    // Pending (authorized but not yet captured) — in-flight sessions
    const pendingRow = db
      .prepare(
        `SELECT COALESCE(SUM(pi.tutor_payout_cents), 0) AS pending_cents
         FROM payment_intents pi
         JOIN sessions s ON s.id = pi.session_id
         WHERE s.tutor_id = ?
           AND pi.status = 'authorized'`,
      )
      .get(tutorId) as { pending_cents: number };

    // Recent payout records
    const recentPayouts = db
      .prepare(
        `SELECT id, period_start, period_end, sessions_count,
                gross_amount_cents, stripe_transfer_id, status, processed_at, created_at
         FROM tutor_payouts
         WHERE tutor_id = ?
         ORDER BY created_at DESC
         LIMIT 10`,
      )
      .all(tutorId);

    res.status(200).json({
      success: true,
      data: {
        total_sessions: totalsRow.total_sessions,
        total_earned_cents: totalsRow.total_earned_cents,
        pending_payout_cents: pendingRow.pending_cents,
        recent_payouts: recentPayouts,
      },
    });
  },
);

// ---------------------------------------------------------------------------
// POST /payments/connect/onboard — Stripe Connect onboarding for tutors
// ---------------------------------------------------------------------------

router.post(
  '/connect/onboard',
  authenticate,
  requireRole('tutor'),
  async (req: Request, res: Response): Promise<void> => {
    const tutorId = req.user!.id;
    const tutorEmail = req.user!.email;

    // Check if tutor already has a Connect account
    const tutor = db
      .prepare('SELECT stripe_account_id, stripe_account_active FROM tutor_profiles WHERE id = ?')
      .get(tutorId) as Pick<TutorProfile, 'stripe_account_id' | 'stripe_account_active'> | undefined;

    if (!tutor) {
      res.status(404).json({ success: false, error: 'Tutor profile not found' });
      return;
    }

    let accountId = tutor.stripe_account_id;

    if (!accountId) {
      // Create a new Express Connect account
      let newAccount: { id: string };
      try {
        newAccount = await createConnectAccount({ email: tutorEmail });
      } catch (err) {
        console.error('[payments/connect/onboard] Stripe account creation error:', err);
        res.status(502).json({ success: false, error: 'Failed to create Stripe account. Please try again.' });
        return;
      }

      accountId = newAccount.id;

      const now = new Date().toISOString();
      db.prepare(
        'UPDATE tutor_profiles SET stripe_account_id = ?, stripe_account_active = 0, updated_at = ? WHERE id = ?',
      ).run(accountId, now, tutorId);
    }

    // Generate an onboarding link (fresh link each time — they expire)
    const appUrl = process.env.APP_URL ?? 'http://localhost:3000';
    let link: { url: string };
    try {
      link = await createAccountLink(
        accountId,
        `${appUrl}/stripe/refresh`,
        `${appUrl}/stripe/return`,
      );
    } catch (err) {
      console.error('[payments/connect/onboard] Stripe account link error:', err);
      res.status(502).json({ success: false, error: 'Failed to generate onboarding link. Please try again.' });
      return;
    }

    res.status(200).json({
      success: true,
      data: {
        onboardingUrl: link.url,
        stripeAccountId: accountId,
      },
    });
  },
);

// ---------------------------------------------------------------------------
// GET /payments/connect/status — check tutor's Stripe Connect account status
// ---------------------------------------------------------------------------

router.get(
  '/connect/status',
  authenticate,
  requireRole('tutor'),
  async (req: Request, res: Response): Promise<void> => {
    const tutorId = req.user!.id;

    const tutor = db
      .prepare('SELECT stripe_account_id, stripe_account_active FROM tutor_profiles WHERE id = ?')
      .get(tutorId) as Pick<TutorProfile, 'stripe_account_id' | 'stripe_account_active'> | undefined;

    if (!tutor) {
      res.status(404).json({ success: false, error: 'Tutor profile not found' });
      return;
    }

    if (!tutor.stripe_account_id) {
      res.status(200).json({
        success: true,
        data: {
          connected: false,
          active: false,
          stripe_account_id: null,
        },
      });
      return;
    }

    // Sync account status from Stripe
    let chargesEnabled = false;
    let payoutsEnabled = false;
    try {
      const account = await retrieveConnectAccount(tutor.stripe_account_id);
      chargesEnabled = account.charges_enabled ?? false;
      payoutsEnabled = account.payouts_enabled ?? false;

      // Update local active flag if it changed
      const isActive = chargesEnabled && payoutsEnabled ? 1 : 0;
      if (isActive !== tutor.stripe_account_active) {
        const now = new Date().toISOString();
        db.prepare(
          'UPDATE tutor_profiles SET stripe_account_active = ?, updated_at = ? WHERE id = ?',
        ).run(isActive, now, tutorId);
      }
    } catch (err) {
      console.error('[payments/connect/status] Stripe account retrieve error:', err);
      // Return local data if Stripe is unreachable
    }

    res.status(200).json({
      success: true,
      data: {
        connected: true,
        active: tutor.stripe_account_active === 1,
        stripe_account_id: tutor.stripe_account_id,
        charges_enabled: chargesEnabled,
        payouts_enabled: payoutsEnabled,
      },
    });
  },
);

export default router;
