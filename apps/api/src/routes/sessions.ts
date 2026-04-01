import crypto from 'crypto';
import { Router, Request, Response } from 'express';
import { authenticate } from '../middleware/auth.js';
import { requireRole } from '../middleware/roles.js';
import { validate } from '../middleware/validate.js';
import db from '../db.js';
import { createSessionSchema, cancelSessionSchema } from '@studyhall/shared';
import {
  PLATFORM_FEE_PERCENT,
  SESSION_DURATION_MINUTES,
} from '@studyhall/shared';
import type {
  Session,
  TutorProfile,
  StudentProfile,
  Location,
  TutorAvailability,
  TutorAvailabilityOverride,
  LocationAvailability,
  QrCode,
  PaymentIntent as DBPaymentIntent,
} from '@studyhall/shared';
import {
  capturePaymentIntent,
  cancelPaymentIntent,
  createTransfer,
} from '../services/stripe.js';
import {
  generateQRCode,
  generateQRDataUrl,
  validateQR,
  invalidateQR,
} from '../services/qr.js';
import { LOCATION_REVENUE_SHARE_PERCENT } from '@studyhall/shared';

const router = Router();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function calculateSessionCost(
  tutorRateCents: number,
  durationMinutes: number,
  platformFeePercent: number,
): { tutor_rate_cents: number; platform_fee_cents: number; total_cents: number } {
  const tutorCost = Math.round((tutorRateCents * durationMinutes) / 60);
  const platformFee = Math.round((tutorCost * platformFeePercent) / 100);
  const total = tutorCost + platformFee;
  return { tutor_rate_cents: tutorCost, platform_fee_cents: platformFee, total_cents: total };
}

/**
 * Returns the duration_minutes from platform_config, falling back to the
 * constant default if the row is missing.
 */
function getSessionDuration(): number {
  const row = db
    .prepare('SELECT value FROM platform_config WHERE key = ?')
    .get('session_duration_minutes') as { value: string } | undefined;
  return row ? parseInt(row.value, 10) : SESSION_DURATION_MINUTES;
}

/**
 * Returns the platform_fee_percent from platform_config, falling back to the
 * constant default.
 */
function getPlatformFeePercent(): number {
  const row = db
    .prepare('SELECT value FROM platform_config WHERE key = ?')
    .get('platform_fee_percent') as { value: string } | undefined;
  return row ? parseInt(row.value, 10) : PLATFORM_FEE_PERCENT;
}

/**
 * Derives the ISO date string ("YYYY-MM-DD") and the "HH:MM" time string from
 * a full ISO-8601 datetime string, treating the value as-is (no TZ shift).
 */
function splitDateTime(isoString: string): { date: string; time: string } {
  // isoString is like "2026-05-01T14:30:00.000Z" or "2026-05-01T14:30:00"
  const dt = new Date(isoString);
  const date = dt.toISOString().slice(0, 10); // "YYYY-MM-DD"
  const time = dt.toISOString().slice(11, 16); // "HH:MM"
  return { date, time };
}

/** 0=Sunday … 6=Saturday */
function getDayOfWeek(isoString: string): number {
  return new Date(isoString).getUTCDay();
}

/**
 * Check whether a requested time slot falls within any availability window for
 * the given set of windows (either tutor_availability or location_availability
 * rows).  The slot runs from `startTime` to `endTime` (both "HH:MM").
 */
function slotFitsInWindows(
  startTime: string,
  endTime: string,
  windows: Array<{ start_time: string; end_time: string }>,
): boolean {
  return windows.some(
    (w) => startTime >= w.start_time && endTime <= w.end_time,
  );
}

// ---------------------------------------------------------------------------
// POST /sessions — create booking (parent)
// ---------------------------------------------------------------------------

router.post(
  '/',
  authenticate,
  requireRole('parent'),
  validate(createSessionSchema),
  (req: Request, res: Response): void => {
    const parentId = req.user!.id;
    const { tutor_id, student_id, location_id, subject, scheduled_start } = req.body as {
      tutor_id: string;
      student_id: string;
      location_id: string;
      subject: string;
      scheduled_start: string;
    };

    // 1. Verify the student belongs to this parent
    const student = db
      .prepare('SELECT * FROM student_profiles WHERE id = ? AND parent_id = ?')
      .get(student_id, parentId) as StudentProfile | undefined;

    if (!student) {
      res.status(403).json({ success: false, error: 'Student not found or does not belong to this parent' });
      return;
    }

    // 2. Verify tutor is active
    const tutor = db
      .prepare('SELECT * FROM tutor_profiles WHERE id = ? AND verification_status = ?')
      .get(tutor_id, 'active') as TutorProfile | undefined;

    if (!tutor) {
      res.status(404).json({ success: false, error: 'Tutor not found or is not active' });
      return;
    }

    // 3. Verify location is active
    const location = db
      .prepare('SELECT * FROM locations WHERE id = ? AND status = ?')
      .get(location_id, 'active') as Location | undefined;

    if (!location) {
      res.status(404).json({ success: false, error: 'Location not found or is not active' });
      return;
    }

    // 4. Calculate scheduled_end
    const durationMinutes = getSessionDuration();
    const startMs = new Date(scheduled_start).getTime();
    const scheduled_end = new Date(startMs + durationMinutes * 60 * 1000).toISOString();

    const { date: sessionDate, time: startTime } = splitDateTime(scheduled_start);
    const { time: endTime } = splitDateTime(scheduled_end);
    const dayOfWeek = getDayOfWeek(scheduled_start);

    // 5. Check tutor availability — first check for an override on the exact date
    const override = db
      .prepare(
        'SELECT * FROM tutor_availability_overrides WHERE tutor_id = ? AND override_date = ?',
      )
      .get(tutor_id, sessionDate) as TutorAvailabilityOverride | undefined;

    if (override) {
      // is_available = 0 means the tutor has blocked that day entirely
      if (override.is_available === 0) {
        res.status(409).json({ success: false, error: 'Tutor is not available on the requested date' });
        return;
      }
      // is_available = 1 — use override's time window if provided
      if (override.start_time && override.end_time) {
        if (
          !slotFitsInWindows(startTime, endTime, [
            { start_time: override.start_time, end_time: override.end_time },
          ])
        ) {
          res.status(409).json({ success: false, error: 'Requested time is outside tutor availability window' });
          return;
        }
      }
    } else {
      // No override — use regular weekly availability
      const tutorWindows = db
        .prepare(
          'SELECT * FROM tutor_availability WHERE tutor_id = ? AND day_of_week = ?',
        )
        .all(tutor_id, dayOfWeek) as TutorAvailability[];

      if (tutorWindows.length === 0) {
        res.status(409).json({ success: false, error: 'Tutor is not available on the requested day' });
        return;
      }

      if (!slotFitsInWindows(startTime, endTime, tutorWindows)) {
        res.status(409).json({ success: false, error: 'Requested time is outside tutor availability window' });
        return;
      }
    }

    // 6. Check location availability
    const locationWindows = db
      .prepare(
        'SELECT * FROM location_availability WHERE location_id = ? AND day_of_week = ?',
      )
      .all(location_id, dayOfWeek) as LocationAvailability[];

    if (locationWindows.length > 0 && !slotFitsInWindows(startTime, endTime, locationWindows)) {
      res.status(409).json({ success: false, error: 'Requested time is outside location availability window' });
      return;
    }

    // 7. Check for conflicting sessions for this tutor at the same time
    // A conflict exists when another non-cancelled session for the same tutor
    // overlaps with [scheduled_start, scheduled_end)
    const conflict = db
      .prepare(
        `SELECT id FROM sessions
         WHERE tutor_id = ?
           AND status NOT IN ('cancelled')
           AND scheduled_start < ?
           AND scheduled_end > ?`,
      )
      .get(tutor_id, scheduled_end, scheduled_start) as { id: string } | undefined;

    if (conflict) {
      res.status(409).json({ success: false, error: 'Tutor already has a session booked at this time' });
      return;
    }

    // 8. Calculate costs
    const feePercent = getPlatformFeePercent();
    const costs = calculateSessionCost(tutor.hourly_rate_cents, durationMinutes, feePercent);

    // 9. Insert session
    const sessionId = crypto.randomUUID();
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
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?, 'pending_tutor_confirmation',
        ?, ?, ?,
        NULL, NULL, 0,
        NULL, NULL, NULL,
        ?, ?
      )`,
    ).run(
      sessionId,
      tutor_id,
      student_id,
      parentId,
      location_id,
      subject,
      scheduled_start,
      scheduled_end,
      durationMinutes,
      costs.tutor_rate_cents,
      costs.platform_fee_cents,
      costs.total_cents,
      now,
      now,
    );

    const session = db
      .prepare('SELECT * FROM sessions WHERE id = ?')
      .get(sessionId) as Session;

    res.status(201).json({
      success: true,
      data: {
        session,
        costBreakdown: {
          tutor_rate_cents: costs.tutor_rate_cents,
          platform_fee_cents: costs.platform_fee_cents,
          total_cents: costs.total_cents,
        },
      },
    });
  },
);

// ---------------------------------------------------------------------------
// POST /sessions/:id/confirm — tutor confirms
// ---------------------------------------------------------------------------

router.post(
  '/:id/confirm',
  authenticate,
  requireRole('tutor'),
  (req: Request, res: Response): void => {
    const tutorId = req.user!.id;
    const sessionId = req.params.id;

    const session = db
      .prepare('SELECT * FROM sessions WHERE id = ?')
      .get(sessionId) as Session | undefined;

    if (!session) {
      res.status(404).json({ success: false, error: 'Session not found' });
      return;
    }

    if (session.tutor_id !== tutorId) {
      res.status(403).json({ success: false, error: 'Access denied' });
      return;
    }

    if (session.status !== 'pending_tutor_confirmation') {
      res.status(409).json({
        success: false,
        error: `Cannot confirm a session with status '${session.status}'`,
      });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      "UPDATE sessions SET status = 'confirmed', updated_at = ? WHERE id = ?",
    ).run(now, sessionId);

    const updated = db
      .prepare('SELECT * FROM sessions WHERE id = ?')
      .get(sessionId) as Session;

    res.status(200).json({ success: true, data: { session: updated } });
  },
);

// ---------------------------------------------------------------------------
// POST /sessions/:id/decline — tutor declines
// ---------------------------------------------------------------------------

router.post(
  '/:id/decline',
  authenticate,
  requireRole('tutor'),
  (req: Request, res: Response): void => {
    const tutorId = req.user!.id;
    const sessionId = req.params.id;

    const session = db
      .prepare('SELECT * FROM sessions WHERE id = ?')
      .get(sessionId) as Session | undefined;

    if (!session) {
      res.status(404).json({ success: false, error: 'Session not found' });
      return;
    }

    if (session.tutor_id !== tutorId) {
      res.status(403).json({ success: false, error: 'Access denied' });
      return;
    }

    if (session.status !== 'pending_tutor_confirmation') {
      res.status(409).json({
        success: false,
        error: `Cannot decline a session with status '${session.status}'`,
      });
      return;
    }

    const cancellationReason: string | null = req.body?.cancellation_reason ?? null;
    const now = new Date().toISOString();

    db.prepare(
      `UPDATE sessions
       SET status = 'cancelled',
           cancelled_by = 'tutor',
           cancellation_reason = ?,
           cancelled_at = ?,
           updated_at = ?
       WHERE id = ?`,
    ).run(cancellationReason, now, now, sessionId);

    const updated = db
      .prepare('SELECT * FROM sessions WHERE id = ?')
      .get(sessionId) as Session;

    res.status(200).json({ success: true, data: { session: updated } });
  },
);

// ---------------------------------------------------------------------------
// POST /sessions/:id/cancel — cancel session (parent or tutor)
// ---------------------------------------------------------------------------

router.post(
  '/:id/cancel',
  authenticate,
  validate(cancelSessionSchema),
  (req: Request, res: Response): void => {
    const userId = req.user!.id;
    const userRole = req.user!.role;
    const sessionId = req.params.id;
    const { cancellation_reason } = req.body as { cancellation_reason?: string };

    const session = db
      .prepare('SELECT * FROM sessions WHERE id = ?')
      .get(sessionId) as Session | undefined;

    if (!session) {
      res.status(404).json({ success: false, error: 'Session not found' });
      return;
    }

    // Access control: parent who owns the session, the tutor, or an admin
    const isParent = userRole === 'parent' && session.parent_id === userId;
    const isTutor = userRole === 'tutor' && session.tutor_id === userId;
    const isAdmin = userRole === 'admin';

    if (!isParent && !isTutor && !isAdmin) {
      res.status(403).json({ success: false, error: 'Access denied' });
      return;
    }

    // Only cancellable when not already cancelled or completed
    if (session.status === 'cancelled') {
      res.status(409).json({ success: false, error: 'Session is already cancelled' });
      return;
    }
    if (session.status === 'completed') {
      res.status(409).json({ success: false, error: 'Cannot cancel a completed session' });
      return;
    }

    const now = new Date();
    const nowIso = now.toISOString();

    // Determine cancelled_by
    let cancelledBy: 'parent' | 'tutor' | 'admin';
    if (isParent) cancelledBy = 'parent';
    else if (isTutor) cancelledBy = 'tutor';
    else cancelledBy = 'admin';

    // Determine payment action flag (stored for Phase 3 use)
    // Parent >24hr before start → release auth (full refund)
    // Parent <24hr before start → capture auth (full charge)
    // Tutor or admin → always release auth (full refund to parent)
    const sessionStart = new Date(session.scheduled_start);
    const hoursUntilStart = (sessionStart.getTime() - now.getTime()) / (1000 * 60 * 60);

    let paymentAction: 'release' | 'capture';
    if (cancelledBy === 'tutor' || cancelledBy === 'admin') {
      paymentAction = 'release';
    } else {
      // parent
      paymentAction = hoursUntilStart >= 24 ? 'release' : 'capture';
    }

    db.prepare(
      `UPDATE sessions
       SET status = 'cancelled',
           cancelled_by = ?,
           cancellation_reason = ?,
           cancelled_at = ?,
           updated_at = ?
       WHERE id = ?`,
    ).run(cancelledBy, cancellation_reason ?? null, nowIso, nowIso, sessionId);

    const updated = db
      .prepare('SELECT * FROM sessions WHERE id = ?')
      .get(sessionId) as Session;

    // --- Phase 3: Payment integration ---
    // Look up any authorized payment intent for this session and act on it.
    // This runs asynchronously — we respond to the client first and handle
    // Stripe errors via logging so a Stripe blip never blocks the cancellation.
    const pi = db
      .prepare(
        "SELECT * FROM payment_intents WHERE session_id = ? AND status NOT IN ('captured', 'cancelled', 'failed')",
      )
      .get(sessionId) as DBPaymentIntent | undefined;

    if (pi) {
      // Fire-and-forget: payment action runs after the response is sent.
      // If Stripe fails it will be retried via webhook or manual reconciliation.
      setImmediate(async () => {
        try {
          const nowPayment = new Date().toISOString();
          if (paymentAction === 'release') {
            // Release the auth hold — full refund to parent
            await cancelPaymentIntent(pi.stripe_payment_intent_id);
            db.prepare(
              "UPDATE payment_intents SET status = 'cancelled', updated_at = ? WHERE id = ?",
            ).run(nowPayment, pi.id);
          } else {
            // capture: parent cancelled <24hr — charge the full amount
            await capturePaymentIntent(pi.stripe_payment_intent_id);
            db.prepare(
              "UPDATE payment_intents SET status = 'captured', captured_at = ?, updated_at = ? WHERE id = ?",
            ).run(nowPayment, nowPayment, pi.id);
          }
        } catch (err) {
          console.error(
            `[sessions/cancel] Payment ${paymentAction} failed for session ${sessionId}:`,
            err,
          );
        }
      });
    }

    res.status(200).json({
      success: true,
      data: {
        session: updated,
        payment_action: paymentAction,
      },
    });
  },
);

// ---------------------------------------------------------------------------
// GET /sessions — list sessions (authenticate, role-based)
// ---------------------------------------------------------------------------

router.get('/', authenticate, (req: Request, res: Response): void => {
  const userId = req.user!.id;
  const userRole = req.user!.role;

  // Query params
  const rawStatus = req.query.status as string | undefined;
  const fromDate = req.query.from_date as string | undefined;
  const toDate = req.query.to_date as string | undefined;
  const tab = req.query.tab as string | undefined; // 'upcoming' | 'pending' | 'past'
  const page = Math.max(1, parseInt((req.query.page as string) ?? '1', 10));
  const limit = Math.min(100, Math.max(1, parseInt((req.query.limit as string) ?? '20', 10)));
  const offset = (page - 1) * limit;

  // Build WHERE clauses
  const conditions: string[] = [];
  const params: unknown[] = [];

  // Role-based scope
  if (userRole === 'parent') {
    conditions.push('s.parent_id = ?');
    params.push(userId);
  } else if (userRole === 'tutor') {
    conditions.push('s.tutor_id = ?');
    params.push(userId);
  }
  // admin sees all — no scope filter

  // Tab shortcuts
  if (tab === 'upcoming') {
    conditions.push("s.status IN ('confirmed','in_progress')");
    conditions.push('s.scheduled_start >= ?');
    params.push(new Date().toISOString());
  } else if (tab === 'pending') {
    conditions.push("s.status = 'pending_tutor_confirmation'");
  } else if (tab === 'past') {
    conditions.push("s.status IN ('completed','cancelled')");
  } else if (rawStatus) {
    // Support comma-separated statuses or single value
    const statuses = rawStatus.split(',').map((s) => s.trim()).filter(Boolean);
    if (statuses.length === 1) {
      conditions.push('s.status = ?');
      params.push(statuses[0]);
    } else if (statuses.length > 1) {
      const placeholders = statuses.map(() => '?').join(', ');
      conditions.push(`s.status IN (${placeholders})`);
      params.push(...statuses);
    }
  }

  // Date range filters
  if (fromDate) {
    conditions.push('s.scheduled_start >= ?');
    params.push(fromDate);
  }
  if (toDate) {
    conditions.push('s.scheduled_start <= ?');
    params.push(toDate);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  // Order: past sessions DESC, everything else ASC
  const isPastTab = tab === 'past';
  const orderDir = isPastTab ? 'DESC' : 'ASC';

  const baseQuery = `
    FROM sessions s
    LEFT JOIN tutor_profiles tp ON s.tutor_id = tp.id
    LEFT JOIN users tu ON s.tutor_id = tu.id
    LEFT JOIN student_profiles sp ON s.student_id = sp.id
    LEFT JOIN locations l ON s.location_id = l.id
    ${whereClause}
  `;

  // Count total
  const countRow = db
    .prepare(`SELECT COUNT(*) as total ${baseQuery}`)
    .get(...params) as { total: number };
  const total = countRow.total;

  // Fetch page
  const rows = db
    .prepare(
      `SELECT
        s.*,
        tu.full_name  AS tutor_full_name,
        sp.full_name  AS student_full_name,
        l.name        AS location_name
       ${baseQuery}
       ORDER BY s.scheduled_start ${orderDir}
       LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset) as Array<
    Session & {
      tutor_full_name: string;
      student_full_name: string;
      location_name: string;
    }
  >;

  res.status(200).json({
    success: true,
    data: {
      sessions: rows,
      total,
      page,
      limit,
    },
  });
});

// ---------------------------------------------------------------------------
// GET /sessions/:id — session detail
// ---------------------------------------------------------------------------

router.get('/:id', authenticate, (req: Request, res: Response): void => {
  const userId = req.user!.id;
  const userRole = req.user!.role;
  const sessionId = req.params.id;

  const session = db
    .prepare('SELECT * FROM sessions WHERE id = ?')
    .get(sessionId) as Session | undefined;

  if (!session) {
    res.status(404).json({ success: false, error: 'Session not found' });
    return;
  }

  // Access control
  const isParent = userRole === 'parent' && session.parent_id === userId;
  const isTutor = userRole === 'tutor' && session.tutor_id === userId;
  const isAdmin = userRole === 'admin';

  if (!isParent && !isTutor && !isAdmin) {
    res.status(403).json({ success: false, error: 'Access denied' });
    return;
  }

  // Fetch related data
  const tutor = db
    .prepare('SELECT * FROM tutor_profiles WHERE id = ?')
    .get(session.tutor_id) as TutorProfile | undefined;

  const student = db
    .prepare('SELECT * FROM student_profiles WHERE id = ?')
    .get(session.student_id) as StudentProfile | undefined;

  const location = db
    .prepare('SELECT * FROM locations WHERE id = ?')
    .get(session.location_id) as Location | undefined;

  const qrCode = db
    .prepare('SELECT * FROM qr_codes WHERE session_id = ?')
    .get(sessionId) as QrCode | undefined;

  // Strip sensitive fields from tutor before returning
  let tutorPublic: Omit<TutorProfile, 'checkr_candidate_id' | 'checkr_report_id'> | undefined;
  if (tutor) {
    const { checkr_candidate_id: _c, checkr_report_id: _r, ...rest } = tutor;
    tutorPublic = rest;
  }

  // Summarise QR status without leaking the raw token
  let qrStatus: {
    exists: boolean;
    active_from: string | null;
    expires_at: string | null;
    invalidated: boolean;
    is_active: boolean;
  } | null = null;

  if (qrCode) {
    const now = new Date().toISOString();
    qrStatus = {
      exists: true,
      active_from: qrCode.active_from,
      expires_at: qrCode.expires_at,
      invalidated: qrCode.invalidated === 1,
      is_active:
        !qrCode.invalidated &&
        now >= qrCode.active_from &&
        now <= qrCode.expires_at,
    };
  } else {
    qrStatus = { exists: false, active_from: null, expires_at: null, invalidated: false, is_active: false };
  }

  res.status(200).json({
    success: true,
    data: {
      session,
      tutor: tutorPublic ?? null,
      student: student ?? null,
      location: location ?? null,
      qr_status: qrStatus,
    },
  });
});

// ---------------------------------------------------------------------------
// GET /sessions/:id/qr — get or generate QR code for session (parent)
// ---------------------------------------------------------------------------

router.get(
  '/:id/qr',
  authenticate,
  requireRole('parent'),
  (req: Request, res: Response): void => {
    const parentId = req.user!.id;
    const sessionId = req.params.id;

    const session = db
      .prepare('SELECT * FROM sessions WHERE id = ?')
      .get(sessionId) as Session | undefined;

    if (!session) {
      res.status(404).json({ success: false, error: 'Session not found' });
      return;
    }

    // Only the parent who owns this session may retrieve its QR code
    if (session.parent_id !== parentId) {
      res.status(403).json({ success: false, error: 'Access denied' });
      return;
    }

    // QR is only meaningful for confirmed or in-progress sessions
    if (session.status !== 'confirmed' && session.status !== 'in_progress') {
      res.status(409).json({
        success: false,
        error: `QR code is not available for sessions with status '${session.status}'`,
      });
      return;
    }

    // Fetch or generate the QR record (synchronous DB ops)
    let qrRecord = db
      .prepare('SELECT * FROM qr_codes WHERE session_id = ?')
      .get(sessionId) as QrCode | undefined;

    let token: string;
    let hmac: string;

    if (!qrRecord) {
      // Generate a fresh QR code and persist it
      const generated = generateQRCode(
        sessionId,
        session.scheduled_start,
        session.scheduled_end,
      );
      token = generated.token;
      hmac = generated.hmac;

      // Re-fetch so we have the full DB row
      qrRecord = db
        .prepare('SELECT * FROM qr_codes WHERE session_id = ?')
        .get(sessionId) as QrCode;
    } else {
      token = qrRecord.token;
      hmac = qrRecord.hmac;
    }

    // Build the visual QR data URL (async)
    generateQRDataUrl(token, hmac)
      .then((qrDataUrl) => {
        res.status(200).json({
          success: true,
          data: {
            qrCode: {
              active_from: qrRecord!.active_from,
              expires_at: qrRecord!.expires_at,
              invalidated: qrRecord!.invalidated === 1,
            },
            qrDataUrl,
          },
        });
      })
      .catch((err) => {
        console.error('[sessions/qr] Failed to generate QR data URL:', err);
        res.status(500).json({ success: false, error: 'Failed to generate QR code image' });
      });
  },
);

// ---------------------------------------------------------------------------
// POST /sessions/:id/checkin — QR check-in (tutor scans parent's QR)
// ---------------------------------------------------------------------------

router.post(
  '/:id/checkin',
  authenticate,
  requireRole('tutor'),
  (req: Request, res: Response): void => {
    const tutorId = req.user!.id;
    const sessionId = req.params.id;
    const { qr_payload } = req.body as { qr_payload?: string };

    if (!qr_payload) {
      res.status(400).json({ success: false, error: 'qr_payload is required' });
      return;
    }

    const session = db
      .prepare('SELECT * FROM sessions WHERE id = ?')
      .get(sessionId) as Session | undefined;

    if (!session) {
      res.status(404).json({ success: false, error: 'Session not found' });
      return;
    }

    if (session.tutor_id !== tutorId) {
      res.status(403).json({ success: false, error: 'Access denied' });
      return;
    }

    if (session.status !== 'confirmed') {
      res.status(409).json({
        success: false,
        error: `Cannot check in a session with status '${session.status}'`,
      });
      return;
    }

    // Validate the QR payload — throws on any failure
    try {
      validateQR(qr_payload, sessionId);
    } catch (err) {
      res.status(400).json({
        success: false,
        error: err instanceof Error ? err.message : 'QR validation failed',
      });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE sessions
       SET status = 'in_progress', checked_in_at = ?, updated_at = ?
       WHERE id = ?`,
    ).run(now, now, sessionId);

    const updated = db
      .prepare('SELECT * FROM sessions WHERE id = ?')
      .get(sessionId) as Session;

    res.status(200).json({ success: true, data: { session: updated } });
  },
);

// ---------------------------------------------------------------------------
// POST /sessions/:id/checkout — QR check-out + payment capture (tutor)
// ---------------------------------------------------------------------------

router.post(
  '/:id/checkout',
  authenticate,
  requireRole('tutor'),
  (req: Request, res: Response): void => {
    const tutorId = req.user!.id;
    const sessionId = req.params.id;
    const { qr_payload } = req.body as { qr_payload?: string };

    if (!qr_payload) {
      res.status(400).json({ success: false, error: 'qr_payload is required' });
      return;
    }

    const session = db
      .prepare('SELECT * FROM sessions WHERE id = ?')
      .get(sessionId) as Session | undefined;

    if (!session) {
      res.status(404).json({ success: false, error: 'Session not found' });
      return;
    }

    if (session.tutor_id !== tutorId) {
      res.status(403).json({ success: false, error: 'Access denied' });
      return;
    }

    if (session.status !== 'in_progress') {
      res.status(409).json({
        success: false,
        error: `Cannot check out a session with status '${session.status}'`,
      });
      return;
    }

    // Validate the QR payload — throws on any failure
    try {
      validateQR(qr_payload, sessionId);
    } catch (err) {
      res.status(400).json({
        success: false,
        error: err instanceof Error ? err.message : 'QR validation failed',
      });
      return;
    }

    const now = new Date().toISOString();

    // 1. Mark session completed and record check-out time
    db.prepare(
      `UPDATE sessions
       SET status = 'completed', checked_out_at = ?, updated_at = ?
       WHERE id = ?`,
    ).run(now, now, sessionId);

    // 2. Invalidate the QR code — it must not be reusable after check-out
    invalidateQR(sessionId);

    const updated = db
      .prepare('SELECT * FROM sessions WHERE id = ?')
      .get(sessionId) as Session;

    // 3. Respond immediately — payment capture is fire-and-forget so a Stripe
    //    blip never blocks the tutor's check-out confirmation.
    res.status(200).json({ success: true, data: { session: updated } });

    // 4. Trigger payment capture asynchronously (business rule #2)
    setImmediate(async () => {
      try {
        const pi = db
          .prepare(
            "SELECT * FROM payment_intents WHERE session_id = ? AND status = 'authorized'",
          )
          .get(sessionId) as DBPaymentIntent | undefined;

        if (!pi) {
          console.warn(
            `[sessions/checkout] No authorized payment intent found for session ${sessionId}`,
          );
          return;
        }

        const captureNow = new Date().toISOString();

        // Capture the authorization
        await capturePaymentIntent(pi.stripe_payment_intent_id);
        db.prepare(
          "UPDATE payment_intents SET status = 'captured', captured_at = ?, updated_at = ? WHERE id = ?",
        ).run(captureNow, captureNow, pi.id);

        // Location revenue share — only when revenue_share_type = 'split'
        const location = db
          .prepare('SELECT * FROM locations WHERE id = ?')
          .get(session.location_id) as Location | undefined;

        if (
          location &&
          location.revenue_share_type === 'split' &&
          location.stripe_account_id
        ) {
          // 5% of the platform fee goes to the location
          const locationPayoutCents = Math.round(
            (pi.platform_fee_cents * LOCATION_REVENUE_SHARE_PERCENT) / 100,
          );

          if (locationPayoutCents > 0) {
            await createTransfer({
              amountCents: locationPayoutCents,
              destinationAccountId: location.stripe_account_id,
              transferGroup: sessionId,
              description: `Location revenue share for session ${sessionId}`,
              metadata: { session_id: sessionId, location_id: location.id },
            });

            // Persist the updated location payout amount on the payment intent row
            db.prepare(
              'UPDATE payment_intents SET location_payout_cents = ?, updated_at = ? WHERE id = ?',
            ).run(locationPayoutCents, new Date().toISOString(), pi.id);
          }
        }
      } catch (err) {
        console.error(
          `[sessions/checkout] Payment capture failed for session ${sessionId}:`,
          err,
        );
      }
    });
  },
);

export default router;
