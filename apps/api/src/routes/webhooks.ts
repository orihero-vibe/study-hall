import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import type Stripe from 'stripe';
import db from '../db.js';
import { logAdminAction } from '../utils/auditLog.js';
import { constructWebhookEvent } from '../services/stripe.js';
import type { PaymentIntent as DBPaymentIntent } from '@studyhall/shared';

const router = Router();

// ---------------------------------------------------------------------------
// POST /webhooks/stripe
// Raw body is parsed in app.ts via express.raw({ type: 'application/json' })
// for this path — this is required for Stripe signature verification.
// ---------------------------------------------------------------------------
router.post('/stripe', (req: Request, res: Response): void => {
  const sig = req.headers['stripe-signature'];

  if (!sig || typeof sig !== 'string') {
    res.status(400).json({ success: false, error: 'Missing Stripe signature' });
    return;
  }

  // In production the webhook secret must be present
  if (!process.env.STRIPE_WEBHOOK_SECRET && process.env.NODE_ENV === 'production') {
    console.error('[webhooks/stripe] STRIPE_WEBHOOK_SECRET is not set in production');
    res.status(500).json({ success: false, error: 'Webhook secret not configured' });
    return;
  }

  // Verify signature — constructWebhookEvent returns null if Stripe is not configured (dev)
  let event: Stripe.Event | null = null;

  if (process.env.STRIPE_WEBHOOK_SECRET) {
    try {
      // req.body is a raw Buffer when express.raw() is used for this path
      event = constructWebhookEvent(req.body as Buffer, sig, process.env.STRIPE_WEBHOOK_SECRET!);
    } catch (err) {
      console.error('[webhooks/stripe] Signature verification failed:', err);
      res.status(400).json({ success: false, error: 'Invalid Stripe signature' });
      return;
    }
  } else {
    // Dev/test: no secret — parse the body directly (already parsed as Buffer by express.raw)
    try {
      const raw = req.body instanceof Buffer ? req.body.toString('utf8') : JSON.stringify(req.body);
      event = JSON.parse(raw) as Stripe.Event;
    } catch {
      res.status(400).json({ success: false, error: 'Invalid JSON body' });
      return;
    }
  }

  if (!event) {
    res.json({ success: true, data: { received: true } });
    return;
  }

  const now = new Date().toISOString();

  switch (event.type) {
    // -----------------------------------------------------------------------
    // payment_intent.succeeded
    // Stripe fires this after a PaymentIntent is captured. We treat this as a
    // confirmation that our local 'captured' status is correct.
    // -----------------------------------------------------------------------
    case 'payment_intent.succeeded': {
      const pi = event.data.object as Stripe.PaymentIntent;
      const sessionId = pi.metadata?.session_id;

      if (!sessionId) break;

      const localPi = db
        .prepare('SELECT * FROM payment_intents WHERE stripe_payment_intent_id = ?')
        .get(pi.id) as DBPaymentIntent | undefined;

      if (!localPi) {
        console.warn(`[webhooks/stripe] No local PI for stripe_id=${pi.id}`);
        break;
      }

      if (localPi.status !== 'captured') {
        db.prepare(
          "UPDATE payment_intents SET status = 'captured', captured_at = ?, updated_at = ? WHERE id = ?",
        ).run(
          pi.amount_received ? now : localPi.captured_at,
          now,
          localPi.id,
        );
      }

      logAdminAction(
        'system',
        'STRIPE_PAYMENT_INTENT_SUCCEEDED',
        'payment_intent',
        localPi.id,
        { stripe_payment_intent_id: pi.id, session_id: sessionId, amount: pi.amount_received },
      );
      break;
    }

    // -----------------------------------------------------------------------
    // payment_intent.canceled
    // PaymentIntent was cancelled (auth released). Update local status.
    // -----------------------------------------------------------------------
    case 'payment_intent.canceled': {
      const pi = event.data.object as Stripe.PaymentIntent;
      const sessionId = pi.metadata?.session_id;

      if (!sessionId) break;

      const localPi = db
        .prepare('SELECT * FROM payment_intents WHERE stripe_payment_intent_id = ?')
        .get(pi.id) as DBPaymentIntent | undefined;

      if (!localPi) {
        console.warn(`[webhooks/stripe] No local PI for stripe_id=${pi.id}`);
        break;
      }

      if (localPi.status !== 'cancelled') {
        db.prepare(
          "UPDATE payment_intents SET status = 'cancelled', updated_at = ? WHERE id = ?",
        ).run(now, localPi.id);
      }

      logAdminAction(
        'system',
        'STRIPE_PAYMENT_INTENT_CANCELED',
        'payment_intent',
        localPi.id,
        { stripe_payment_intent_id: pi.id, session_id: sessionId, cancellation_reason: pi.cancellation_reason },
      );
      break;
    }

    // -----------------------------------------------------------------------
    // payment_intent.payment_failed
    // Mark the local payment intent as failed so it can be retried.
    // -----------------------------------------------------------------------
    case 'payment_intent.payment_failed': {
      const pi = event.data.object as Stripe.PaymentIntent;
      const sessionId = pi.metadata?.session_id;

      if (!sessionId) break;

      const localPi = db
        .prepare('SELECT * FROM payment_intents WHERE stripe_payment_intent_id = ?')
        .get(pi.id) as DBPaymentIntent | undefined;

      if (!localPi) {
        console.warn(`[webhooks/stripe] No local PI for stripe_id=${pi.id}`);
        break;
      }

      db.prepare(
        "UPDATE payment_intents SET status = 'failed', updated_at = ? WHERE id = ?",
      ).run(now, localPi.id);

      logAdminAction(
        'system',
        'STRIPE_PAYMENT_INTENT_FAILED',
        'payment_intent',
        localPi.id,
        {
          stripe_payment_intent_id: pi.id,
          session_id: sessionId,
          last_payment_error: (pi as Stripe.PaymentIntent & { last_payment_error?: { message?: string } }).last_payment_error?.message,
        },
      );
      break;
    }

    // -----------------------------------------------------------------------
    // account.updated
    // A tutor's Connect account status changed. Sync stripe_account_active.
    // -----------------------------------------------------------------------
    case 'account.updated': {
      const account = event.data.object as Stripe.Account;
      const isActive = account.charges_enabled && account.payouts_enabled ? 1 : 0;

      const tutor = db
        .prepare('SELECT id, stripe_account_active FROM tutor_profiles WHERE stripe_account_id = ?')
        .get(account.id) as { id: string; stripe_account_active: number } | undefined;

      if (!tutor) {
        // Could be a location account — no tutor_profile row to update
        break;
      }

      if (tutor.stripe_account_active !== isActive) {
        db.prepare(
          'UPDATE tutor_profiles SET stripe_account_active = ?, updated_at = ? WHERE id = ?',
        ).run(isActive, now, tutor.id);

        logAdminAction(
          'system',
          'STRIPE_ACCOUNT_UPDATED',
          'tutor_profile',
          tutor.id,
          {
            stripe_account_id: account.id,
            charges_enabled: account.charges_enabled,
            payouts_enabled: account.payouts_enabled,
            stripe_account_active: isActive,
          },
        );
      }
      break;
    }

    default:
      // Acknowledge all other Stripe events without processing
      break;
  }

  // Always acknowledge receipt quickly — Stripe retries on non-2xx
  res.json({ success: true, data: { received: true } });
});

// ---------------------------------------------------------------------------
// POST /webhooks/checkr
// Verifies HMAC-SHA256 signature and handles report.completed events
// ---------------------------------------------------------------------------
router.post('/checkr', (req: Request, res: Response): void => {
  const sig = req.headers['x-checkr-signature'] as string | undefined;
  const secret = process.env.CHECKR_WEBHOOK_SECRET;

  if (!sig) {
    res.status(400).json({ success: false, error: 'Missing Checkr signature' });
    return;
  }

  // Verify webhook signature
  if (secret) {
    const body = JSON.stringify(req.body);
    const expected = crypto.createHmac('sha256', secret).update(body).digest('hex');
    const trusted = `sha256=${expected}`;

    // Use timing-safe comparison to prevent timing attacks
    let signaturesMatch: boolean;
    try {
      signaturesMatch = crypto.timingSafeEqual(
        Buffer.from(sig),
        Buffer.from(trusted),
      );
    } catch {
      // Buffers of different length — definitely mismatch
      signaturesMatch = false;
    }

    if (!signaturesMatch) {
      res.status(401).json({ success: false, error: 'Invalid Checkr signature' });
      return;
    }
  } else if (process.env.NODE_ENV === 'production') {
    // In production the secret is mandatory
    console.error('[webhooks/checkr] CHECKR_WEBHOOK_SECRET is not set in production');
    res.status(500).json({ success: false, error: 'Webhook secret not configured' });
    return;
  }

  const event = req.body as {
    type?: string;
    data?: {
      object?: {
        id?: string;       // report_id
        status?: string;   // 'pending' | 'clear' | 'consider' | 'suspended' | 'complete'
        result?: string;   // 'clear' | 'consider' etc.
        candidate_id?: string;
      };
    };
  };

  if (event.type !== 'report.completed') {
    // Acknowledge unknown event types without processing
    res.json({ success: true, data: { received: true } });
    return;
  }

  const report = event.data?.object;
  if (!report || !report.id) {
    res.status(400).json({ success: false, error: 'Missing report in event payload' });
    return;
  }

  // Look up the tutor by checkr_report_id
  const tutor = db
    .prepare(
      `SELECT id, verification_status FROM tutor_profiles WHERE checkr_report_id = ?`,
    )
    .get(report.id) as { id: string; verification_status: string } | undefined;

  if (!tutor) {
    // No matching tutor — acknowledge and move on
    console.warn(`[webhooks/checkr] No tutor found for report_id=${report.id}`);
    res.json({ success: true, data: { received: true } });
    return;
  }

  const now = new Date().toISOString();

  // Per spec: if 'clear' → set active; otherwise leave as bg_check_in_progress for manual review
  if (report.result === 'clear' || report.status === 'clear') {
    db.prepare(
      `UPDATE tutor_profiles
       SET verification_status = 'active',
           updated_at = ?
       WHERE id = ?`,
    ).run(now, tutor.id);

    // Use 'system' as admin_id since this is automated
    logAdminAction(
      'system',
      'BG_CHECK_CLEARED',
      'tutor_profile',
      tutor.id,
      { report_id: report.id, result: report.result, status: report.status },
      req.ip,
    );
  } else {
    // Not clear — admin must review manually; just log the event
    logAdminAction(
      'system',
      'BG_CHECK_COMPLETED_REVIEW_REQUIRED',
      'tutor_profile',
      tutor.id,
      {
        report_id: report.id,
        result: report.result,
        status: report.status,
        previous_status: tutor.verification_status,
      },
      req.ip,
    );
  }

  res.json({ success: true, data: { received: true } });
});

export default router;
