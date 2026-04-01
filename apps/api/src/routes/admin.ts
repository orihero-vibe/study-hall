import { Router, Request, Response } from 'express';
import db from '../db.js';
import { authenticate } from '../middleware/auth.js';
import { requireRole } from '../middleware/roles.js';
import { validate } from '../middleware/validate.js';
import { rejectTutorSchema } from '@studyhall/shared';
import { logAdminAction } from '../utils/auditLog.js';
import { createCandidate, createBackgroundCheck } from '../services/checkr.js';
import { generateDownloadUrl } from '../services/s3.js';
import { sendTutorApprovalEmail, sendTutorRejectionEmail } from '../services/sendgrid.js';
import { processTutorPayouts, processLocationPayouts } from '../jobs/processPayouts.js';

const router = Router();

// All admin routes require authentication + admin role
router.use(authenticate, requireRole('admin'));

const S3_BUCKET_CREDENTIALS = process.env.S3_BUCKET_CREDENTIALS ?? 'studyhall-credentials';

// ---------------------------------------------------------------------------
// GET /admin/tutors/pending — tutors awaiting review
// ---------------------------------------------------------------------------
router.get('/tutors/pending', async (_req: Request, res: Response): Promise<void> => {
  const tutors = db
    .prepare(
      `SELECT
         tp.*,
         u.full_name,
         u.email,
         u.phone,
         u.status AS user_status
       FROM tutor_profiles tp
       JOIN users u ON u.id = tp.id
       WHERE tp.verification_status = 'pending_review'
       ORDER BY tp.created_at ASC`,
    )
    .all() as Array<Record<string, unknown> & { id: string; subjects: string }>;

  // Fetch credentials for each tutor and generate download URLs
  const tutorsWithCredentials = await Promise.all(
    tutors.map(async (tutor) => {
      const credentials = db
        .prepare(
          `SELECT id, tutor_id, type, file_url, uploaded_at
           FROM tutor_credentials
           WHERE tutor_id = ?
           ORDER BY uploaded_at DESC`,
        )
        .all(tutor.id) as Array<{
          id: string;
          tutor_id: string;
          type: string;
          file_url: string;
          uploaded_at: string;
        }>;

      const credentialsWithUrls = await Promise.all(
        credentials.map(async (cred) => ({
          ...cred,
          download_url: await generateDownloadUrl(S3_BUCKET_CREDENTIALS, cred.file_url),
        })),
      );

      return {
        ...tutor,
        subjects: (() => {
          try {
            return JSON.parse(tutor.subjects as string);
          } catch {
            return [];
          }
        })(),
        credentials: credentialsWithUrls,
      };
    }),
  );

  res.json({ success: true, data: { tutors: tutorsWithCredentials } });
});

// ---------------------------------------------------------------------------
// GET /admin/tutors — list all tutors (filter by status)
// ---------------------------------------------------------------------------
router.get('/tutors', async (req: Request, res: Response): Promise<void> => {
  const { status } = req.query as { status?: string };

  let whereClause = '';
  const params: unknown[] = [];

  if (status) {
    whereClause = `WHERE tp.verification_status = ?`;
    params.push(status);
  }

  const tutors = db
    .prepare(
      `SELECT
         tp.*,
         u.full_name,
         u.email,
         u.phone,
         u.status AS user_status
       FROM tutor_profiles tp
       JOIN users u ON u.id = tp.id
       ${whereClause}
       ORDER BY tp.created_at DESC`,
    )
    .all(...params) as Array<Record<string, unknown> & { subjects: string }>;

  const parsed = tutors.map((t) => ({
    ...t,
    subjects: (() => {
      try {
        return JSON.parse(t.subjects as string);
      } catch {
        return [];
      }
    })(),
  }));

  res.json({ success: true, data: { tutors: parsed } });
});

// ---------------------------------------------------------------------------
// GET /admin/tutors/:id — full profile + credentials with download URLs
// ---------------------------------------------------------------------------
router.get('/tutors/:id', async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params;

  const tutor = db
    .prepare(
      `SELECT
         tp.*,
         u.full_name,
         u.email,
         u.phone,
         u.status AS user_status
       FROM tutor_profiles tp
       JOIN users u ON u.id = tp.id
       WHERE tp.id = ?`,
    )
    .get(id) as (Record<string, unknown> & { id: string; subjects: string }) | undefined;

  if (!tutor) {
    res.status(404).json({ success: false, error: 'Tutor not found' });
    return;
  }

  const credentials = db
    .prepare(
      `SELECT id, tutor_id, type, file_url, uploaded_at
       FROM tutor_credentials
       WHERE tutor_id = ?
       ORDER BY uploaded_at DESC`,
    )
    .all(id) as Array<{
      id: string;
      tutor_id: string;
      type: string;
      file_url: string;
      uploaded_at: string;
    }>;

  const credentialsWithUrls = await Promise.all(
    credentials.map(async (cred) => ({
      ...cred,
      download_url: await generateDownloadUrl(S3_BUCKET_CREDENTIALS, cred.file_url),
    })),
  );

  res.json({
    success: true,
    data: {
      tutor: {
        ...tutor,
        subjects: (() => {
          try {
            return JSON.parse(tutor.subjects as string);
          } catch {
            return [];
          }
        })(),
      },
      credentials: credentialsWithUrls,
    },
  });
});

// ---------------------------------------------------------------------------
// POST /admin/tutors/:id/initiate-bg-check
// Admin MUST manually initiate — NEVER auto-trigger (business rule #12)
// ---------------------------------------------------------------------------
router.post('/tutors/:id/initiate-bg-check', async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params;
  const adminId = req.user!.id;

  const tutor = db
    .prepare(
      `SELECT tp.id, tp.verification_status, tp.checkr_candidate_id,
              u.full_name, u.email
       FROM tutor_profiles tp
       JOIN users u ON u.id = tp.id
       WHERE tp.id = ?`,
    )
    .get(id) as
    | {
        id: string;
        verification_status: string;
        checkr_candidate_id: string | null;
        full_name: string;
        email: string;
      }
    | undefined;

  if (!tutor) {
    res.status(404).json({ success: false, error: 'Tutor not found' });
    return;
  }

  if (tutor.verification_status === 'active') {
    res.status(409).json({ success: false, error: 'Tutor is already active' });
    return;
  }

  if (tutor.verification_status === 'bg_check_in_progress') {
    res.status(409).json({
      success: false,
      error: 'Background check already in progress',
    });
    return;
  }

  try {
    // Parse full_name into first/last for Checkr
    const nameParts = tutor.full_name.trim().split(/\s+/);
    const first_name = nameParts[0] ?? tutor.full_name;
    const last_name = nameParts.length > 1 ? nameParts.slice(1).join(' ') : '';

    const candidate = await createCandidate({
      first_name,
      last_name,
      email: tutor.email,
    });

    const invitation = await createBackgroundCheck(candidate.id);

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE tutor_profiles
       SET verification_status = 'bg_check_in_progress',
           checkr_candidate_id = ?,
           checkr_report_id = ?,
           updated_at = ?
       WHERE id = ?`,
    ).run(candidate.id, invitation.report_id ?? null, now, id);

    logAdminAction(
      adminId,
      'INITIATE_BG_CHECK',
      'tutor_profile',
      id,
      { checkr_candidate_id: candidate.id, report_id: invitation.report_id },
      req.ip,
    );

    res.json({ success: true, data: { message: 'Background check initiated' } });
  } catch (err) {
    console.error('[admin] initiate-bg-check error:', err);
    res.status(502).json({ success: false, error: 'Failed to initiate background check' });
  }
});

// ---------------------------------------------------------------------------
// POST /admin/tutors/:id/approve
// ---------------------------------------------------------------------------
router.post('/tutors/:id/approve', async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params;
  const adminId = req.user!.id;

  const tutor = db
    .prepare(
      `SELECT tp.id, tp.verification_status, u.email
       FROM tutor_profiles tp
       JOIN users u ON u.id = tp.id
       WHERE tp.id = ?`,
    )
    .get(id) as { id: string; verification_status: string; email: string } | undefined;

  if (!tutor) {
    res.status(404).json({ success: false, error: 'Tutor not found' });
    return;
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE tutor_profiles
     SET verification_status = 'active',
         rejection_reason = NULL,
         updated_at = ?
     WHERE id = ?`,
  ).run(now, id);

  logAdminAction(
    adminId,
    'APPROVE_TUTOR',
    'tutor_profile',
    id,
    { previous_status: tutor.verification_status },
    req.ip,
  );

  await sendTutorApprovalEmail(tutor.email);

  res.json({ success: true, data: { message: 'Tutor approved' } });
});

// ---------------------------------------------------------------------------
// POST /admin/tutors/:id/reject
// ---------------------------------------------------------------------------
router.post(
  '/tutors/:id/reject',
  validate(rejectTutorSchema),
  async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    const adminId = req.user!.id;
    const { reason } = req.body as { reason: string };

    const tutor = db
      .prepare(
        `SELECT tp.id, tp.verification_status, u.email
         FROM tutor_profiles tp
         JOIN users u ON u.id = tp.id
         WHERE tp.id = ?`,
      )
      .get(id) as { id: string; verification_status: string; email: string } | undefined;

    if (!tutor) {
      res.status(404).json({ success: false, error: 'Tutor not found' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE tutor_profiles
       SET verification_status = 'rejected',
           rejection_reason = ?,
           updated_at = ?
       WHERE id = ?`,
    ).run(reason, now, id);

    logAdminAction(
      adminId,
      'REJECT_TUTOR',
      'tutor_profile',
      id,
      { reason, previous_status: tutor.verification_status },
      req.ip,
    );

    await sendTutorRejectionEmail(tutor.email, reason);

    res.json({ success: true, data: { message: 'Tutor rejected' } });
  },
);

// ---------------------------------------------------------------------------
// GET /admin/users — list all users (filter by role, status)
// ---------------------------------------------------------------------------
router.get('/users', (req: Request, res: Response): void => {
  const { role, status } = req.query as { role?: string; status?: string };

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (role) {
    conditions.push(`role = ?`);
    params.push(role);
  }
  if (status) {
    conditions.push(`status = ?`);
    params.push(status);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const users = db
    .prepare(
      `SELECT id, email, role, full_name, phone, phone_verified, status, created_at, updated_at
       FROM users
       ${whereClause}
       ORDER BY created_at DESC`,
    )
    .all(...params);

  res.json({ success: true, data: { users } });
});

// ---------------------------------------------------------------------------
// PATCH /admin/users/:id/suspend
// ---------------------------------------------------------------------------
router.patch('/users/:id/suspend', (req: Request, res: Response): void => {
  const { id } = req.params;
  const adminId = req.user!.id;

  const user = db
    .prepare(`SELECT id, status FROM users WHERE id = ?`)
    .get(id) as { id: string; status: string } | undefined;

  if (!user) {
    res.status(404).json({ success: false, error: 'User not found' });
    return;
  }

  const now = new Date().toISOString();
  db.prepare(`UPDATE users SET status = 'suspended', updated_at = ? WHERE id = ?`).run(now, id);

  logAdminAction(
    adminId,
    'SUSPEND_USER',
    'user',
    id,
    { previous_status: user.status },
    req.ip,
  );

  res.json({ success: true, data: { message: 'User suspended' } });
});

// ---------------------------------------------------------------------------
// PATCH /admin/users/:id/activate
// ---------------------------------------------------------------------------
router.patch('/users/:id/activate', (req: Request, res: Response): void => {
  const { id } = req.params;
  const adminId = req.user!.id;

  const user = db
    .prepare(`SELECT id, status FROM users WHERE id = ?`)
    .get(id) as { id: string; status: string } | undefined;

  if (!user) {
    res.status(404).json({ success: false, error: 'User not found' });
    return;
  }

  const now = new Date().toISOString();
  db.prepare(`UPDATE users SET status = 'active', updated_at = ? WHERE id = ?`).run(now, id);

  logAdminAction(
    adminId,
    'ACTIVATE_USER',
    'user',
    id,
    { previous_status: user.status },
    req.ip,
  );

  res.json({ success: true, data: { message: 'User activated' } });
});

// ---------------------------------------------------------------------------
// GET /admin/sessions — session monitoring
// ---------------------------------------------------------------------------
router.get('/sessions', (req: Request, res: Response): void => {
  const { status, date } = req.query as { status?: string; date?: string };

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (status) {
    conditions.push(`s.status = ?`);
    params.push(status);
  }
  if (date) {
    // Filter by date prefix on scheduled_start
    conditions.push(`s.scheduled_start LIKE ?`);
    params.push(`${date}%`);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const sessions = db
    .prepare(
      `SELECT
         s.*,
         u_tutor.full_name AS tutor_name,
         u_parent.full_name AS parent_name,
         sp.full_name AS student_name,
         l.name AS location_name
       FROM sessions s
       JOIN tutor_profiles tp ON tp.id = s.tutor_id
       JOIN users u_tutor ON u_tutor.id = s.tutor_id
       JOIN parent_profiles pp ON pp.id = s.parent_id
       JOIN users u_parent ON u_parent.id = s.parent_id
       JOIN student_profiles sp ON sp.id = s.student_id
       JOIN locations l ON l.id = s.location_id
       ${whereClause}
       ORDER BY s.scheduled_start DESC`,
    )
    .all(...params);

  res.json({ success: true, data: { sessions } });
});

// ---------------------------------------------------------------------------
// GET /admin/audit-log
// ---------------------------------------------------------------------------
router.get('/audit-log', (req: Request, res: Response): void => {
  const { page: pageRaw, limit: limitRaw, admin_id, target_type } = req.query as Record<
    string,
    string | undefined
  >;

  const page = Math.max(1, parseInt(pageRaw ?? '1', 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(limitRaw ?? '50', 10) || 50));
  const offset = (page - 1) * limit;

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (admin_id) {
    conditions.push(`admin_id = ?`);
    params.push(admin_id);
  }
  if (target_type) {
    conditions.push(`target_type = ?`);
    params.push(target_type);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const countRow = db
    .prepare(`SELECT COUNT(*) AS total FROM admin_audit_log ${whereClause}`)
    .get(...params) as { total: number };

  const logs = db
    .prepare(
      `SELECT * FROM admin_audit_log
       ${whereClause}
       ORDER BY created_at DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset);

  res.json({ success: true, data: { logs, total: countRow.total, page, limit } });
});

// ---------------------------------------------------------------------------
// GET /admin/dashboard — aggregated stats
// ---------------------------------------------------------------------------
router.get('/dashboard', (_req: Request, res: Response): void => {
  const totalUsers = (
    db.prepare('SELECT COUNT(*) AS total FROM users').get() as { total: number }
  ).total;

  const activeTutors = (
    db
      .prepare("SELECT COUNT(*) AS total FROM tutor_profiles WHERE verification_status = 'active'")
      .get() as { total: number }
  ).total;

  const pendingTutors = (
    db
      .prepare("SELECT COUNT(*) AS total FROM tutor_profiles WHERE verification_status = 'pending_review'")
      .get() as { total: number }
  ).total;

  const activeLocations = (
    db.prepare("SELECT COUNT(*) AS total FROM locations WHERE status = 'active'").get() as {
      total: number;
    }
  ).total;

  const totalSessions = (
    db.prepare('SELECT COUNT(*) AS total FROM sessions').get() as { total: number }
  ).total;

  const completedSessions = (
    db
      .prepare("SELECT COUNT(*) AS total FROM sessions WHERE status = 'completed'")
      .get() as { total: number }
  ).total;

  const inProgressSessions = (
    db
      .prepare("SELECT COUNT(*) AS total FROM sessions WHERE status = 'in_progress'")
      .get() as { total: number }
  ).total;

  const revenueRow = db
    .prepare(
      "SELECT COALESCE(SUM(total_cents), 0) AS total FROM sessions WHERE status = 'completed'",
    )
    .get() as { total: number };

  res.json({
    success: true,
    data: {
      total_users: totalUsers,
      active_tutors: activeTutors,
      pending_tutors: pendingTutors,
      active_locations: activeLocations,
      total_sessions: totalSessions,
      completed_sessions: completedSessions,
      in_progress_sessions: inProgressSessions,
      total_revenue_cents: revenueRow.total,
    },
  });
});

// ---------------------------------------------------------------------------
// GET /admin/config — platform config
// ---------------------------------------------------------------------------
router.get('/config', (_req: Request, res: Response): void => {
  const config = db.prepare(`SELECT key, value, updated_at FROM platform_config`).all() as Array<{
    key: string;
    value: string;
    updated_at: string;
  }>;

  // Convert to object for ergonomic access
  const configMap: Record<string, string> = {};
  for (const row of config) {
    configMap[row.key] = row.value;
  }

  res.json({ success: true, data: { config: configMap } });
});

// ---------------------------------------------------------------------------
// PATCH /admin/config — update platform config key
// ---------------------------------------------------------------------------
router.patch('/config', (req: Request, res: Response): void => {
  const adminId = req.user!.id;
  const updates = req.body as Record<string, string>;

  if (!updates || typeof updates !== 'object' || Object.keys(updates).length === 0) {
    res.status(400).json({ success: false, error: 'No config keys provided' });
    return;
  }

  const now = new Date().toISOString();
  const upsert = db.prepare(
    `INSERT INTO platform_config (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  );

  const applyUpdates = db.transaction(() => {
    for (const [key, value] of Object.entries(updates)) {
      upsert.run(key, String(value), now);
    }
  });

  applyUpdates();

  logAdminAction(adminId, 'UPDATE_CONFIG', 'platform_config', 'platform_config', updates, req.ip);

  const config = db.prepare(`SELECT key, value, updated_at FROM platform_config`).all() as Array<{
    key: string;
    value: string;
    updated_at: string;
  }>;

  const configMap: Record<string, string> = {};
  for (const row of config) {
    configMap[row.key] = row.value;
  }

  res.json({ success: true, data: { config: configMap } });
});

// ---------------------------------------------------------------------------
// POST /admin/payouts/tutors/process — manually trigger tutor payout run
// ---------------------------------------------------------------------------
router.post('/payouts/tutors/process', async (req: Request, res: Response): Promise<void> => {
  const adminId = req.user!.id;

  logAdminAction(adminId, 'TRIGGER_TUTOR_PAYOUTS', 'platform_config', 'tutor_payouts', null, req.ip);

  try {
    const result = await processTutorPayouts();
    res.json({ success: true, data: result });
  } catch (err) {
    console.error('[admin] processTutorPayouts error:', err);
    res.status(502).json({ success: false, error: 'Tutor payout run failed' });
  }
});

// ---------------------------------------------------------------------------
// POST /admin/payouts/locations/process — manually trigger location payout run
// ---------------------------------------------------------------------------
router.post('/payouts/locations/process', async (req: Request, res: Response): Promise<void> => {
  const adminId = req.user!.id;

  logAdminAction(
    adminId,
    'TRIGGER_LOCATION_PAYOUTS',
    'platform_config',
    'location_payouts',
    null,
    req.ip,
  );

  try {
    const result = await processLocationPayouts();
    res.json({ success: true, data: result });
  } catch (err) {
    console.error('[admin] processLocationPayouts error:', err);
    res.status(502).json({ success: false, error: 'Location payout run failed' });
  }
});

// ---------------------------------------------------------------------------
// GET /admin/payouts/tutors — list tutor payouts (filters: tutor_id, status)
// ---------------------------------------------------------------------------
router.get('/payouts/tutors', (req: Request, res: Response): void => {
  const { tutor_id, status, page: pageRaw, limit: limitRaw } = req.query as Record<
    string,
    string | undefined
  >;

  const page = Math.max(1, parseInt(pageRaw ?? '1', 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(limitRaw ?? '50', 10) || 50));
  const offset = (page - 1) * limit;

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (tutor_id) {
    conditions.push(`tp.tutor_id = ?`);
    params.push(tutor_id);
  }
  if (status) {
    conditions.push(`tp.status = ?`);
    params.push(status);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const countRow = db
    .prepare(`SELECT COUNT(*) AS total FROM tutor_payouts tp ${whereClause}`)
    .get(...params) as { total: number };

  const payouts = db
    .prepare(
      `SELECT
         tp.*,
         u.full_name AS tutor_name,
         u.email     AS tutor_email
       FROM tutor_payouts tp
       JOIN users u ON u.id = tp.tutor_id
       ${whereClause}
       ORDER BY tp.created_at DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset);

  res.json({
    success: true,
    data: { payouts, total: countRow.total, page, limit },
  });
});

// ---------------------------------------------------------------------------
// GET /admin/payouts/locations — list location payouts (filters: location_id, status)
// ---------------------------------------------------------------------------
router.get('/payouts/locations', (req: Request, res: Response): void => {
  const { location_id, status, page: pageRaw, limit: limitRaw } = req.query as Record<
    string,
    string | undefined
  >;

  const page = Math.max(1, parseInt(pageRaw ?? '1', 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(limitRaw ?? '50', 10) || 50));
  const offset = (page - 1) * limit;

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (location_id) {
    conditions.push(`lp.location_id = ?`);
    params.push(location_id);
  }
  if (status) {
    conditions.push(`lp.status = ?`);
    params.push(status);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const countRow = db
    .prepare(`SELECT COUNT(*) AS total FROM location_payouts lp ${whereClause}`)
    .get(...params) as { total: number };

  const payouts = db
    .prepare(
      `SELECT
         lp.*,
         l.name    AS location_name,
         l.address AS location_address
       FROM location_payouts lp
       JOIN locations l ON l.id = lp.location_id
       ${whereClause}
       ORDER BY lp.created_at DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset);

  res.json({
    success: true,
    data: { payouts, total: countRow.total, page, limit },
  });
});

export default router;
