import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import db from '../db.js';
import { authenticate, optionalAuth } from '../middleware/auth.js';
import { requireRole } from '../middleware/roles.js';
import { validate } from '../middleware/validate.js';
import {
  updateTutorProfileSchema,
  credentialUploadSchema,
  availabilitySlotSchema,
  availabilityOverrideSchema,
} from '@studyhall/shared';
import { z } from 'zod';
import { generateUploadUrl, generateDownloadUrl } from '../services/s3.js';

const router = Router();

const S3_BUCKET_CREDENTIALS = process.env.S3_BUCKET_CREDENTIALS ?? 'studyhall-credentials';

// ---------------------------------------------------------------------------
// GET /tutors — public, active tutors only (business rule #13)
// ---------------------------------------------------------------------------
router.get('/', (req: Request, res: Response): void => {
  const { subject, page: pageRaw, limit: limitRaw } = req.query as Record<string, string | undefined>;

  const page = Math.max(1, parseInt(pageRaw ?? '1', 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(limitRaw ?? '20', 10) || 20));
  const offset = (page - 1) * limit;

  let whereClause = `WHERE tp.verification_status = 'active'`;
  const params: unknown[] = [];

  if (subject && subject.trim()) {
    // JSON array contains check — subjects is stored as '["Math","Science"]'
    whereClause += ` AND tp.subjects LIKE ?`;
    params.push(`%"${subject.trim()}"%`);
  }

  const countRow = db
    .prepare(
      `SELECT COUNT(*) AS total
       FROM tutor_profiles tp
       ${whereClause}`,
    )
    .get(...params) as { total: number };

  const tutors = db
    .prepare(
      `SELECT
         tp.id,
         u.full_name,
         tp.bio,
         tp.subjects,
         tp.hourly_rate_cents,
         tp.photo_url,
         tp.verification_status
       FROM tutor_profiles tp
       JOIN users u ON u.id = tp.id
       ${whereClause}
       ORDER BY u.full_name ASC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset) as Array<{
      id: string;
      full_name: string;
      bio: string | null;
      subjects: string;
      hourly_rate_cents: number;
      photo_url: string | null;
      verification_status: string;
    }>;

  const parsed = tutors.map((t) => ({
    ...t,
    subjects: (() => {
      try {
        return JSON.parse(t.subjects);
      } catch {
        return [];
      }
    })(),
  }));

  res.json({ success: true, data: { tutors: parsed, total: countRow.total, page, limit } });
});

// ---------------------------------------------------------------------------
// GET /tutors/credentials — list credentials for authenticated tutor
// MUST be defined before /:id to avoid route conflict
// ---------------------------------------------------------------------------
router.get(
  '/credentials',
  authenticate,
  requireRole('tutor'),
  async (req: Request, res: Response): Promise<void> => {
    const tutorId = req.user!.id;

    const credentials = db
      .prepare(
        `SELECT id, tutor_id, type, file_url, uploaded_at
         FROM tutor_credentials
         WHERE tutor_id = ?
         ORDER BY uploaded_at DESC`,
      )
      .all(tutorId) as Array<{
        id: string;
        tutor_id: string;
        type: string;
        file_url: string;
        uploaded_at: string;
      }>;

    // Generate download URLs for each credential
    const withUrls = await Promise.all(
      credentials.map(async (cred) => ({
        ...cred,
        download_url: await generateDownloadUrl(S3_BUCKET_CREDENTIALS, cred.file_url),
      })),
    );

    res.json({ success: true, data: { credentials: withUrls } });
  },
);

// ---------------------------------------------------------------------------
// PATCH /tutors/profile — update own tutor profile
// ---------------------------------------------------------------------------
router.patch(
  '/profile',
  authenticate,
  requireRole('tutor'),
  validate(updateTutorProfileSchema),
  (req: Request, res: Response): void => {
    const tutorId = req.user!.id;
    const { bio, subjects, hourly_rate_cents, photo_url } = req.body as {
      bio?: string;
      subjects?: string[];
      hourly_rate_cents?: number;
      photo_url?: string;
    };

    const existing = db
      .prepare(`SELECT * FROM tutor_profiles WHERE id = ?`)
      .get(tutorId) as { id: string } | undefined;

    if (!existing) {
      res.status(404).json({ success: false, error: 'Tutor profile not found' });
      return;
    }

    const updates: Record<string, unknown> = {};
    if (bio !== undefined) updates.bio = bio;
    if (subjects !== undefined) updates.subjects = JSON.stringify(subjects);
    if (hourly_rate_cents !== undefined) updates.hourly_rate_cents = hourly_rate_cents;
    if (photo_url !== undefined) updates.photo_url = photo_url;

    if (Object.keys(updates).length === 0) {
      res.status(400).json({ success: false, error: 'No fields to update' });
      return;
    }

    updates.updated_at = new Date().toISOString();

    const setClauses = Object.keys(updates)
      .map((k) => `${k} = ?`)
      .join(', ');
    const values = Object.values(updates);

    db.prepare(`UPDATE tutor_profiles SET ${setClauses} WHERE id = ?`).run(...values, tutorId);

    const updated = db
      .prepare(
        `SELECT tp.*, u.full_name
         FROM tutor_profiles tp
         JOIN users u ON u.id = tp.id
         WHERE tp.id = ?`,
      )
      .get(tutorId) as Record<string, unknown>;

    res.json({
      success: true,
      data: {
        tutor: {
          ...updated,
          subjects: (() => {
            try {
              return JSON.parse(updated.subjects as string);
            } catch {
              return [];
            }
          })(),
        },
      },
    });
  },
);

// ---------------------------------------------------------------------------
// POST /tutors/credentials — request S3 upload URL for a credential
// ---------------------------------------------------------------------------
router.post(
  '/credentials',
  authenticate,
  requireRole('tutor'),
  validate(credentialUploadSchema),
  async (req: Request, res: Response): Promise<void> => {
    const tutorId = req.user!.id;
    const { type } = req.body as { type: 'degree' | 'teaching_license' | 'state_id' };

    const credentialId = crypto.randomUUID();
    const s3Key = `credentials/${tutorId}/${credentialId}/${type}`;

    const uploadUrl = await generateUploadUrl(
      S3_BUCKET_CREDENTIALS,
      s3Key,
      'application/octet-stream',
    );

    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO tutor_credentials (id, tutor_id, type, file_url, uploaded_at)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(credentialId, tutorId, type, s3Key, now);

    const credential = db
      .prepare(`SELECT * FROM tutor_credentials WHERE id = ?`)
      .get(credentialId);

    res.status(201).json({ success: true, data: { uploadUrl, credential } });
  },
);

// ---------------------------------------------------------------------------
// PUT /tutors/availability — replace all availability slots
// ---------------------------------------------------------------------------
router.put(
  '/availability',
  authenticate,
  requireRole('tutor'),
  validate(z.array(availabilitySlotSchema)),
  (req: Request, res: Response): void => {
    const tutorId = req.user!.id;
    const slots = req.body as Array<{
      day_of_week: number;
      start_time: string;
      end_time: string;
    }>;

    const replaceAvailability = db.transaction(() => {
      db.prepare(`DELETE FROM tutor_availability WHERE tutor_id = ?`).run(tutorId);

      const insert = db.prepare(
        `INSERT INTO tutor_availability (id, tutor_id, day_of_week, start_time, end_time)
         VALUES (?, ?, ?, ?, ?)`,
      );

      for (const slot of slots) {
        insert.run(crypto.randomUUID(), tutorId, slot.day_of_week, slot.start_time, slot.end_time);
      }
    });

    replaceAvailability();

    const availability = db
      .prepare(
        `SELECT id, tutor_id, day_of_week, start_time, end_time
         FROM tutor_availability
         WHERE tutor_id = ?
         ORDER BY day_of_week, start_time`,
      )
      .all(tutorId);

    res.json({ success: true, data: { availability } });
  },
);

// ---------------------------------------------------------------------------
// POST /tutors/availability/overrides — upsert a date override
// ---------------------------------------------------------------------------
router.post(
  '/availability/overrides',
  authenticate,
  requireRole('tutor'),
  validate(availabilityOverrideSchema),
  (req: Request, res: Response): void => {
    const tutorId = req.user!.id;
    const { override_date, is_available, start_time, end_time } = req.body as {
      override_date: string;
      is_available: number;
      start_time?: string;
      end_time?: string;
    };

    // Check if override already exists for this tutor+date
    const existing = db
      .prepare(
        `SELECT id FROM tutor_availability_overrides WHERE tutor_id = ? AND override_date = ?`,
      )
      .get(tutorId, override_date) as { id: string } | undefined;

    if (existing) {
      db.prepare(
        `UPDATE tutor_availability_overrides
         SET is_available = ?, start_time = ?, end_time = ?
         WHERE id = ?`,
      ).run(is_available, start_time ?? null, end_time ?? null, existing.id);
    } else {
      db.prepare(
        `INSERT INTO tutor_availability_overrides
           (id, tutor_id, override_date, is_available, start_time, end_time)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(
        crypto.randomUUID(),
        tutorId,
        override_date,
        is_available,
        start_time ?? null,
        end_time ?? null,
      );
    }

    const override = db
      .prepare(
        `SELECT * FROM tutor_availability_overrides
         WHERE tutor_id = ? AND override_date = ?`,
      )
      .get(tutorId, override_date);

    res.json({ success: true, data: { override } });
  },
);

// ---------------------------------------------------------------------------
// POST /tutors/stripe-connect — initiate Stripe Connect onboarding (tutor)
// Creates a Connect Express account and returns an onboarding link.
// MUST be declared before /:id to avoid route conflict.
// ---------------------------------------------------------------------------
router.post(
  '/stripe-connect',
  authenticate,
  requireRole('tutor'),
  async (req: Request, res: Response): Promise<void> => {
    const tutorId = req.user!.id;
    const tutorEmail = req.user!.email;

    const tutor = db
      .prepare('SELECT stripe_account_id, stripe_account_active FROM tutor_profiles WHERE id = ?')
      .get(tutorId) as { stripe_account_id: string | null; stripe_account_active: number } | undefined;

    if (!tutor) {
      res.status(404).json({ success: false, error: 'Tutor profile not found' });
      return;
    }

    const { createConnectAccount: createAccount, createAccountLink: createLink } =
      await import('../services/stripe.js');

    let accountId = tutor.stripe_account_id;

    if (!accountId) {
      let newAccount: { id: string };
      try {
        newAccount = await createAccount({ email: tutorEmail });
      } catch (err) {
        console.error('[tutors/stripe-connect] Stripe account creation error:', err);
        res.status(502).json({ success: false, error: 'Failed to create Stripe account. Please try again.' });
        return;
      }

      accountId = newAccount.id;

      const now = new Date().toISOString();
      db.prepare(
        'UPDATE tutor_profiles SET stripe_account_id = ?, stripe_account_active = 0, updated_at = ? WHERE id = ?',
      ).run(accountId, now, tutorId);
    }

    const appUrl = process.env.APP_URL ?? 'http://localhost:3000';
    let link: { url: string };
    try {
      link = await createLink(
        accountId,
        `${appUrl}/stripe/refresh`,
        `${appUrl}/stripe/return`,
      );
    } catch (err) {
      console.error('[tutors/stripe-connect] Stripe account link error:', err);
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
// GET /tutors/:id — public profile detail (active only, or own/admin)
// ---------------------------------------------------------------------------
router.get('/:id', optionalAuth, (req: Request, res: Response): void => {
  const { id } = req.params;
  const requesterId = req.user?.id;
  const requesterRole = req.user?.role;

  const tutor = db
    .prepare(
      `SELECT
         tp.*,
         u.full_name,
         u.email,
         u.status AS user_status
       FROM tutor_profiles tp
       JOIN users u ON u.id = tp.id
       WHERE tp.id = ?`,
    )
    .get(id) as (Record<string, unknown> & { verification_status: string }) | undefined;

  if (!tutor) {
    res.status(404).json({ success: false, error: 'Tutor not found' });
    return;
  }

  // Enforce visibility: only active tutors visible publicly,
  // but the tutor themselves or an admin can always view
  const isSelf = requesterId === id;
  const isAdmin = requesterRole === 'admin';
  if (tutor.verification_status !== 'active' && !isSelf && !isAdmin) {
    res.status(404).json({ success: false, error: 'Tutor not found' });
    return;
  }

  const availability = db
    .prepare(
      `SELECT id, tutor_id, day_of_week, start_time, end_time
       FROM tutor_availability
       WHERE tutor_id = ?
       ORDER BY day_of_week, start_time`,
    )
    .all(id);

  const profile = {
    ...tutor,
    subjects: (() => {
      try {
        return JSON.parse(tutor.subjects as string);
      } catch {
        return [];
      }
    })(),
  };

  res.json({ success: true, data: { tutor: profile, availability } });
});

export default router;
