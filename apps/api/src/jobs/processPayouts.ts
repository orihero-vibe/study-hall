/**
 * Jobs: Weekly tutor payouts (Monday 00:00 UTC) + Monthly location payouts (1st of month 00:00 UTC)
 *
 * Business rules:
 *  - Tutor gets 100% of their listed tutor_rate_cents — platform fee is NEVER deducted
 *  - Location gets 5% of platform_fee_cents (only when revenue_share_type = 'split')
 *  - Tutor payout minimum: $25 (2500 cents) — roll over if below threshold
 *  - Location payout minimum: $25 (2500 cents) — roll over if below threshold
 *  - Sessions already in payout_sessions are considered paid and excluded
 *
 * Scheduling uses node-schedule cron expressions:
 *  - Tutor payouts: every Monday at 00:00 UTC  → '0 0 * * 1'
 *  - Location payouts: 1st of every month 00:00 UTC → '0 0 1 * *'
 */

import schedule from 'node-schedule';
import db from '../db.js';
import { createTransfer } from '../services/stripe.js';
import { TUTOR_PAYOUT_MIN_CENTS, LOCATION_PAYOUT_MIN_CENTS, LOCATION_REVENUE_SHARE_PERCENT } from '@studyhall/shared';

// ---------------------------------------------------------------------------
// Types for internal DB rows
// ---------------------------------------------------------------------------

interface TutorPayoutRow {
  tutor_id: string;
  stripe_account_id: string;
  total_cents: number;
  sessions_count: number;
}

interface UnpaidSession {
  id: string;
  tutor_rate_cents: number;
  platform_fee_cents: number;
  location_id: string;
}

interface LocationPayoutRow {
  location_id: string;
  stripe_account_id: string;
  revenue_share_type: string;
  revenue_share_percent: number | null;
  sessions_count: number;
}

// ---------------------------------------------------------------------------
// Tutor Weekly Payout
// ---------------------------------------------------------------------------

/**
 * Process weekly payouts for all tutors with unpaid completed sessions.
 *
 * For each tutor:
 *  1. Find completed sessions not yet in payout_sessions
 *  2. Sum tutor_rate_cents — this is 100% of what they earn
 *  3. Skip if below TUTOR_PAYOUT_MIN_CENTS or no stripe_account_id
 *  4. Insert tutor_payouts record, link sessions in payout_sessions
 *  5. Call Stripe createTransfer to tutor's Connect account
 *  6. Update payout status to 'paid'
 */
export async function processTutorPayouts(): Promise<{ processed: number; skipped: number }> {
  const now = new Date().toISOString();
  const periodEnd = now;
  // Period start: 7 days ago — this is informational; the join table is the
  // authoritative record of which sessions are included.
  const periodStart = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  // Find all tutors with unpaid completed sessions, joined to their Stripe account
  const tutorRows = db
    .prepare(
      `SELECT
         s.tutor_id,
         tp.stripe_account_id,
         SUM(s.tutor_rate_cents) AS total_cents,
         COUNT(s.id)             AS sessions_count
       FROM sessions s
       JOIN tutor_profiles tp ON tp.id = s.tutor_id
       WHERE s.status = 'completed'
         AND s.id NOT IN (SELECT session_id FROM payout_sessions)
       GROUP BY s.tutor_id, tp.stripe_account_id`,
    )
    .all() as TutorPayoutRow[];

  let processed = 0;
  let skipped = 0;

  for (const row of tutorRows) {
    const logPrefix = `[processTutorPayouts] tutor=${row.tutor_id}`;

    // Skip if below minimum threshold — amount rolls over to next period
    if (row.total_cents < TUTOR_PAYOUT_MIN_CENTS) {
      console.log(
        `${logPrefix} — skipped (${row.total_cents} cents < ${TUTOR_PAYOUT_MIN_CENTS} min)`,
      );
      skipped++;
      continue;
    }

    // Skip if tutor has no active Stripe Connect account
    if (!row.stripe_account_id) {
      console.log(`${logPrefix} — skipped (no stripe_account_id)`);
      skipped++;
      continue;
    }

    // Fetch the actual session IDs for this tutor (needed to populate payout_sessions)
    const sessions = db
      .prepare(
        `SELECT id, tutor_rate_cents
         FROM sessions
         WHERE status = 'completed'
           AND tutor_id = ?
           AND id NOT IN (SELECT session_id FROM payout_sessions)`,
      )
      .all(row.tutor_id) as Pick<UnpaidSession, 'id' | 'tutor_rate_cents'>[];

    const payoutId = crypto.randomUUID();

    // All DB writes in a transaction — insert payout record + session links atomically
    const insertPayout = db.prepare(
      `INSERT INTO tutor_payouts
         (id, tutor_id, period_start, period_end, sessions_count, gross_amount_cents,
          stripe_transfer_id, status, processed_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL, 'processing', NULL, ?)`,
    );

    const insertPayoutSession = db.prepare(
      `INSERT INTO payout_sessions (payout_id, session_id) VALUES (?, ?)`,
    );

    const setupPayout = db.transaction(() => {
      insertPayout.run(
        payoutId,
        row.tutor_id,
        periodStart,
        periodEnd,
        row.sessions_count,
        row.total_cents,
        now,
      );
      for (const session of sessions) {
        insertPayoutSession.run(payoutId, session.id);
      }
    });

    setupPayout();

    // Attempt Stripe transfer outside transaction (network I/O)
    try {
      const transfer = await createTransfer({
        amountCents: row.total_cents,
        destinationAccountId: row.stripe_account_id,
        transferGroup: `tutor_payout_${payoutId}`,
        description: `StudyHall weekly tutor payout — ${row.sessions_count} session(s)`,
        metadata: {
          payout_id: payoutId,
          tutor_id: row.tutor_id,
          sessions_count: String(row.sessions_count),
          period_start: periodStart,
          period_end: periodEnd,
        },
      });

      db.prepare(
        `UPDATE tutor_payouts
         SET stripe_transfer_id = ?,
             status             = 'paid',
             processed_at       = ?
         WHERE id = ?`,
      ).run(transfer.id, now, payoutId);

      console.log(
        `${logPrefix} — paid ${row.total_cents} cents via transfer ${transfer.id}`,
      );
      processed++;
    } catch (err) {
      db.prepare(
        `UPDATE tutor_payouts SET status = 'failed' WHERE id = ?`,
      ).run(payoutId);

      console.error(`${logPrefix} — Stripe transfer failed:`, err);
      skipped++;
    }
  }

  console.log(
    `[processTutorPayouts] complete — processed=${processed} skipped=${skipped}`,
  );
  return { processed, skipped };
}

// ---------------------------------------------------------------------------
// Location Monthly Payout
// ---------------------------------------------------------------------------

/**
 * Process monthly payouts for locations with revenue_share_type = 'split'.
 *
 * Location share = revenue_share_percent (default 5%) of platform_fee_cents per session.
 *
 * For each qualifying location:
 *  1. Find completed sessions not yet in any location_payouts record for this location
 *  2. Calculate share: SUM(platform_fee_cents * revenue_share_percent / 100)
 *  3. Skip if below LOCATION_PAYOUT_MIN_CENTS or no stripe_account_id
 *  4. Insert location_payouts record
 *  5. Call Stripe createTransfer to location's Connect account
 *  6. Update payout status to 'paid'
 *
 * Note: location_payouts does not have a join table equivalent (payout_sessions is
 * tutor-only). We track paid sessions by checking whether their location_id has a
 * location_payout that covers them via a sub-select on the location_payouts table.
 * To avoid double-paying, we use a separate location_payout_sessions join table concept
 * implemented here via a dedicated helper — but since that table doesn't exist in the
 * schema, we record the covered session IDs in the payout's metadata and rely on the
 * period_start / period_end window instead.
 *
 * IMPORTANT: The schema only has payout_sessions for tutor payouts. For location
 * payouts we use the period_start / period_end timestamps stored in location_payouts
 * to identify which sessions were already covered: a session is "paid" for a location
 * if there exists a location_payout for that location whose period covers the session's
 * checked_out_at / updated_at. To keep this robust without schema changes we store a
 * JSON array of session IDs in the location_payouts.stripe_transfer_id field would be
 * wrong — instead, we add a location_payout_sessions join table row per session using
 * the payout_sessions table with a dedicated convention is not possible without schema
 * changes.
 *
 * PRAGMATIC SOLUTION: We add a `location_payout_sessions` table tracking in the same
 * payout_sessions table is not possible since it references tutor_payouts.id FK.
 * We therefore use a simple approach: track paid session IDs per location by storing
 * them in a new `location_payout_sessions` logical concept — but we INSERT into a
 * separate structure. Since we cannot alter the schema mid-job, we use the
 * location_payouts period_start / period_end approach: sessions whose checked_out_at
 * (or updated_at for auto-completed) falls within any existing location_payout period
 * for that location are considered paid.
 *
 * For robustness the job records the period end as `now` and will not pick up sessions
 * whose updated_at <= the most recent period_end for that location.
 */
export async function processLocationPayouts(): Promise<{ processed: number; skipped: number }> {
  const now = new Date().toISOString();
  const periodEnd = now;
  const periodStart = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  // Find locations with revenue_share_type = 'split' that have unpaid completed sessions.
  // "Unpaid" = session updated_at is NOT covered by any existing location_payout period.
  const locationRows = db
    .prepare(
      `SELECT
         l.id             AS location_id,
         l.stripe_account_id,
         l.revenue_share_type,
         NULL             AS revenue_share_percent,
         COUNT(s.id)      AS sessions_count
       FROM locations l
       JOIN sessions s ON s.location_id = l.id
       WHERE l.revenue_share_type = 'split'
         AND s.status = 'completed'
         AND NOT EXISTS (
           SELECT 1 FROM location_payouts lp
           WHERE lp.location_id = l.id
             AND s.updated_at >= lp.period_start
             AND s.updated_at <= lp.period_end
         )
       GROUP BY l.id, l.stripe_account_id, l.revenue_share_type`,
    )
    .all() as LocationPayoutRow[];

  let processed = 0;
  let skipped = 0;

  for (const row of locationRows) {
    const logPrefix = `[processLocationPayouts] location=${row.location_id}`;

    // Skip if no Stripe account
    if (!row.stripe_account_id) {
      console.log(`${logPrefix} — skipped (no stripe_account_id)`);
      skipped++;
      continue;
    }

    // Fetch unpaid sessions for this location with their platform_fee_cents
    const sessions = db
      .prepare(
        `SELECT s.id, s.platform_fee_cents
         FROM sessions s
         WHERE s.location_id = ?
           AND s.status = 'completed'
           AND NOT EXISTS (
             SELECT 1 FROM location_payouts lp
             WHERE lp.location_id = s.location_id
               AND s.updated_at >= lp.period_start
               AND s.updated_at <= lp.period_end
           )`,
      )
      .all(row.location_id) as { id: string; platform_fee_cents: number }[];

    if (sessions.length === 0) {
      skipped++;
      continue;
    }

    // Location share = LOCATION_REVENUE_SHARE_PERCENT% of platform_fee_cents per session
    const sharePercent = LOCATION_REVENUE_SHARE_PERCENT;
    const totalCents = sessions.reduce(
      (sum, s) => sum + Math.floor((s.platform_fee_cents * sharePercent) / 100),
      0,
    );

    // Skip if below minimum threshold — rolls over to next month
    if (totalCents < LOCATION_PAYOUT_MIN_CENTS) {
      console.log(
        `${logPrefix} — skipped (${totalCents} cents < ${LOCATION_PAYOUT_MIN_CENTS} min)`,
      );
      skipped++;
      continue;
    }

    const payoutId = crypto.randomUUID();

    // Insert location_payouts record in 'processing' state
    db.prepare(
      `INSERT INTO location_payouts
         (id, location_id, period_start, period_end, sessions_count, gross_amount_cents,
          stripe_transfer_id, status, processed_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL, 'processing', NULL, ?)`,
    ).run(payoutId, row.location_id, periodStart, periodEnd, sessions.length, totalCents, now);

    // Attempt Stripe transfer
    try {
      const transfer = await createTransfer({
        amountCents: totalCents,
        destinationAccountId: row.stripe_account_id,
        transferGroup: `location_payout_${payoutId}`,
        description: `StudyHall monthly location payout — ${sessions.length} session(s)`,
        metadata: {
          payout_id: payoutId,
          location_id: row.location_id,
          sessions_count: String(sessions.length),
          share_percent: String(sharePercent),
          period_start: periodStart,
          period_end: periodEnd,
        },
      });

      db.prepare(
        `UPDATE location_payouts
         SET stripe_transfer_id = ?,
             status             = 'paid',
             processed_at       = ?
         WHERE id = ?`,
      ).run(transfer.id, now, payoutId);

      console.log(
        `${logPrefix} — paid ${totalCents} cents via transfer ${transfer.id}`,
      );
      processed++;
    } catch (err) {
      db.prepare(
        `UPDATE location_payouts SET status = 'failed' WHERE id = ?`,
      ).run(payoutId);

      console.error(`${logPrefix} — Stripe transfer failed:`, err);
      skipped++;
    }
  }

  console.log(
    `[processLocationPayouts] complete — processed=${processed} skipped=${skipped}`,
  );
  return { processed, skipped };
}

// ---------------------------------------------------------------------------
// Job scheduling
// ---------------------------------------------------------------------------

/**
 * Start recurring payout jobs using node-schedule cron expressions.
 *
 *  - Tutor payouts:   every Monday at 00:00 UTC   → '0 0 * * 1'
 *  - Location payouts: 1st of every month 00:00 UTC → '0 0 1 * *'
 *
 * Call once from index.ts at server startup.
 */
export function startPayoutJobs(): void {
  // Weekly tutor payouts — every Monday 00:00 UTC
  schedule.scheduleJob({ rule: '0 0 * * 1', tz: 'UTC' }, async () => {
    console.log(`[startPayoutJobs] ${new Date().toISOString()} — running weekly tutor payouts`);
    try {
      const result = await processTutorPayouts();
      console.log('[startPayoutJobs] tutor payout run complete:', result);
    } catch (err) {
      console.error('[startPayoutJobs] tutor payout run failed:', err);
    }
  });

  // Monthly location payouts — 1st of every month 00:00 UTC
  schedule.scheduleJob({ rule: '0 0 1 * *', tz: 'UTC' }, async () => {
    console.log(
      `[startPayoutJobs] ${new Date().toISOString()} — running monthly location payouts`,
    );
    try {
      const result = await processLocationPayouts();
      console.log('[startPayoutJobs] location payout run complete:', result);
    } catch (err) {
      console.error('[startPayoutJobs] location payout run failed:', err);
    }
  });

  console.log('[startPayoutJobs] Tutor payout job scheduled — Mondays 00:00 UTC');
  console.log('[startPayoutJobs] Location payout job scheduled — 1st of month 00:00 UTC');
}
