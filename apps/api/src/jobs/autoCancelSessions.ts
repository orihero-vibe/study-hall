/**
 * Jobs: Auto-cancel and auto-complete sessions.
 *
 * Auto-cancel  — runs every 5 minutes.
 *   Business rule #7: 24hr tutor confirmation window — auto-cancel + release
 *   auth if tutor does not respond.
 *
 * Auto-complete — runs every 10 minutes.
 *   Business rule #8: If no QR check-out 2 hours after session end → mark
 *   completed + capture payment.
 *
 * Both jobs use better-sqlite3 synchronous API — no async/await for DB calls.
 * Payment capture (Stripe) is async; it is fired asynchronously so a Stripe
 * error never crashes the job or delays the next run.
 */

import db from '../db.js';
import { AUTO_COMPLETE_HOURS } from '@studyhall/shared';
import {
  capturePaymentIntent,
  createTransfer,
} from '../services/stripe.js';
import { invalidateQR } from '../services/qr.js';
import { LOCATION_REVENUE_SHARE_PERCENT } from '@studyhall/shared';
import type { PaymentIntent as DBPaymentIntent, Location } from '@studyhall/shared';

const AUTO_CANCEL_INTERVAL_MS  = 5  * 60 * 1000; // every 5 minutes
const AUTO_COMPLETE_INTERVAL_MS = 10 * 60 * 1000; // every 10 minutes

// ---------------------------------------------------------------------------
// Auto-cancel: pending_tutor_confirmation sessions past the 24hr window
// ---------------------------------------------------------------------------

/**
 * Find all sessions that are still pending_tutor_confirmation but whose
 * 24-hour confirmation window has elapsed, then mark them cancelled.
 *
 * Returns the number of sessions cancelled in this run.
 */
export function autoCancelExpiredSessions(): number {
  const now = new Date().toISOString();

  // created_at + 24 hours < now  →  deadline has passed
  const result = db
    .prepare(
      `UPDATE sessions
       SET status              = 'cancelled',
           cancelled_by        = 'system',
           cancellation_reason = 'Tutor did not respond within 24 hours',
           cancelled_at        = ?,
           updated_at          = ?
       WHERE status = 'pending_tutor_confirmation'
         AND datetime(created_at, '+24 hours') < datetime(?)`,
    )
    .run(now, now, now);

  const count = result.changes;

  if (count > 0) {
    console.log(
      `[autoCancelSessions] ${new Date().toISOString()} — cancelled ${count} expired session(s)`,
    );

    // Release auth holds for the newly cancelled sessions (fire-and-forget)
    releaseAuthForCancelledSessions();
  }

  return count;
}

/**
 * For any recently auto-cancelled sessions that still have an authorized
 * payment intent, cancel (release) the hold.
 * Runs asynchronously — errors are logged but do not affect the job run.
 */
function releaseAuthForCancelledSessions(): void {
  // We only act on intents in 'authorized' state for sessions cancelled by system
  const pendingIntents = db
    .prepare(
      `SELECT pi.*
         FROM payment_intents pi
         JOIN sessions s ON s.id = pi.session_id
        WHERE s.status = 'cancelled'
          AND s.cancelled_by = 'system'
          AND pi.status = 'authorized'`,
    )
    .all() as DBPaymentIntent[];

  if (pendingIntents.length === 0) return;

  setImmediate(async () => {
    for (const pi of pendingIntents) {
      try {
        const { cancelPaymentIntent } = await import('../services/stripe.js');
        await cancelPaymentIntent(pi.stripe_payment_intent_id);
        const releaseNow = new Date().toISOString();
        db.prepare(
          "UPDATE payment_intents SET status = 'cancelled', updated_at = ? WHERE id = ?",
        ).run(releaseNow, pi.id);
      } catch (err) {
        console.error(
          `[autoCancelSessions] Failed to release auth for payment_intent ${pi.id}:`,
          err,
        );
      }
    }
  });
}

// ---------------------------------------------------------------------------
// Auto-complete: in_progress sessions 2+ hours past their scheduled_end
// ---------------------------------------------------------------------------

/**
 * Find all sessions with status 'in_progress' where
 *   scheduled_end + AUTO_COMPLETE_HOURS < now
 * and mark them completed with auto_completed = 1.
 *
 * Also triggers payment capture for each, same as the QR check-out path.
 *
 * Returns the number of sessions auto-completed in this run.
 */
export function autoCompleteSessions(): number {
  const now = new Date().toISOString();

  // Fetch the sessions we are about to complete so we can process payments
  const sessions = db
    .prepare(
      `SELECT *
         FROM sessions
        WHERE status = 'in_progress'
          AND datetime(scheduled_end, '+${AUTO_COMPLETE_HOURS} hours') < datetime(?)`,
    )
    .all(now) as Array<{
      id: string;
      location_id: string;
      tutor_id: string;
      scheduled_start: string;
      scheduled_end: string;
    }>;

  if (sessions.length === 0) return 0;

  const completedAt = new Date().toISOString();

  for (const session of sessions) {
    db.prepare(
      `UPDATE sessions
         SET status         = 'completed',
             auto_completed = 1,
             checked_out_at = ?,
             updated_at     = ?
       WHERE id = ?`,
    ).run(completedAt, completedAt, session.id);

    // Invalidate the session's QR code if one exists
    invalidateQR(session.id);
  }

  console.log(
    `[autoCompleteSessions] ${new Date().toISOString()} — auto-completed ${sessions.length} session(s)`,
  );

  // Capture payments asynchronously for all auto-completed sessions
  capturePaymentsForAutoCompleted(sessions.map((s) => s.id));

  return sessions.length;
}

/**
 * Capture authorized payment intents for a list of auto-completed session IDs,
 * then create any applicable location revenue-share transfers.
 * Errors are logged per-session and do not abort the remaining captures.
 */
function capturePaymentsForAutoCompleted(sessionIds: string[]): void {
  setImmediate(async () => {
    for (const sessionId of sessionIds) {
      try {
        const pi = db
          .prepare(
            "SELECT * FROM payment_intents WHERE session_id = ? AND status = 'authorized'",
          )
          .get(sessionId) as DBPaymentIntent | undefined;

        if (!pi) {
          console.warn(
            `[autoCompleteSessions] No authorized payment intent for session ${sessionId}`,
          );
          continue;
        }

        const captureNow = new Date().toISOString();

        await capturePaymentIntent(pi.stripe_payment_intent_id);
        db.prepare(
          "UPDATE payment_intents SET status = 'captured', captured_at = ?, updated_at = ? WHERE id = ?",
        ).run(captureNow, captureNow, pi.id);

        // Location revenue share — only when revenue_share_type = 'split'
        const session = db
          .prepare('SELECT location_id FROM sessions WHERE id = ?')
          .get(sessionId) as { location_id: string } | undefined;

        if (!session) continue;

        const location = db
          .prepare('SELECT * FROM locations WHERE id = ?')
          .get(session.location_id) as Location | undefined;

        if (
          location &&
          location.revenue_share_type === 'split' &&
          location.stripe_account_id
        ) {
          const locationPayoutCents = Math.round(
            (pi.platform_fee_cents * LOCATION_REVENUE_SHARE_PERCENT) / 100,
          );

          if (locationPayoutCents > 0) {
            await createTransfer({
              amountCents: locationPayoutCents,
              destinationAccountId: location.stripe_account_id,
              transferGroup: sessionId,
              description: `Location revenue share for auto-completed session ${sessionId}`,
              metadata: { session_id: sessionId, location_id: location.id },
            });

            db.prepare(
              'UPDATE payment_intents SET location_payout_cents = ?, updated_at = ? WHERE id = ?',
            ).run(locationPayoutCents, new Date().toISOString(), pi.id);
          }
        }
      } catch (err) {
        console.error(
          `[autoCompleteSessions] Payment capture failed for session ${sessionId}:`,
          err,
        );
      }
    }
  });
}

// ---------------------------------------------------------------------------
// Job starters — called once from index.ts at server startup
// ---------------------------------------------------------------------------

/**
 * Start the recurring auto-cancel job (every 5 minutes).
 * Runs once immediately on startup to catch sessions that expired while the
 * server was down.
 */
export function startAutoCancelJob(): void {
  console.log('[autoCancelSessions] Job started — runs every 5 minutes');

  autoCancelExpiredSessions();

  setInterval(() => {
    try {
      autoCancelExpiredSessions();
    } catch (err) {
      console.error('[autoCancelSessions] Unexpected error:', err);
    }
  }, AUTO_CANCEL_INTERVAL_MS);
}

/**
 * Start the recurring auto-complete job (every 10 minutes).
 * Runs once immediately on startup.
 */
export function startAutoCompleteJob(): void {
  console.log('[autoCompleteSessions] Job started — runs every 10 minutes');

  autoCompleteSessions();

  setInterval(() => {
    try {
      autoCompleteSessions();
    } catch (err) {
      console.error('[autoCompleteSessions] Unexpected error:', err);
    }
  }, AUTO_COMPLETE_INTERVAL_MS);
}
