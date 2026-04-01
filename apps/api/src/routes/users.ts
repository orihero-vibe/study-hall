import { Router, Request, Response } from 'express';
import { authenticate } from '../middleware/auth.js';
import { requireRole } from '../middleware/roles.js';
import { validate } from '../middleware/validate.js';
import db from '../db.js';
import { updateUserSchema } from '@studyhall/shared';
import type { User, TutorProfile } from '@studyhall/shared';

const router = Router();

// ============================================================
// GET /users/:id
// Returns public user info.
// Own profile returns full details.
// Tutors: include verification_status, subjects, hourly_rate, bio.
// Parents: include student_count.
// ============================================================
router.get('/:id', authenticate, (req: Request, res: Response): void => {
  const requesterId = req.user!.id;
  const requesterRole = req.user!.role;
  const { id } = req.params;

  const user = db
    .prepare<string, User>(
      'SELECT id, email, role, full_name, phone, phone_verified, status, created_at, updated_at FROM users WHERE id = ?'
    )
    .get(id);

  if (!user) {
    res.status(404).json({ success: false, error: 'User not found' });
    return;
  }

  const isSelf = requesterId === id;
  const isAdmin = requesterRole === 'admin';

  // Base public shape — always returned
  const publicData: Record<string, unknown> = {
    id: user.id,
    role: user.role,
    full_name: user.full_name,
    created_at: user.created_at,
  };

  // Own profile or admin: include full user fields
  if (isSelf || isAdmin) {
    publicData.email = user.email;
    publicData.phone = user.phone;
    publicData.phone_verified = user.phone_verified;
    publicData.status = user.status;
    publicData.updated_at = user.updated_at;
  }

  // Role-specific extras
  if (user.role === 'tutor') {
    const tutor = db
      .prepare<string, TutorProfile>(
        `SELECT id, bio, subjects, hourly_rate_cents, photo_url,
                verification_status, created_at, updated_at
         FROM tutor_profiles WHERE id = ?`
      )
      .get(id);

    if (tutor) {
      publicData.bio = tutor.bio;
      publicData.subjects = JSON.parse(tutor.subjects as unknown as string) as string[];
      publicData.hourly_rate_cents = tutor.hourly_rate_cents;
      publicData.photo_url = tutor.photo_url;
      publicData.verification_status = tutor.verification_status;
    }
  } else if (user.role === 'parent') {
    const row = db
      .prepare<string, { count: number }>(
        'SELECT COUNT(*) AS count FROM student_profiles WHERE parent_id = ?'
      )
      .get(id)!;

    publicData.student_count = row.count;
  }

  res.json({ success: true, data: { user: publicData } });
});

// ============================================================
// PATCH /users/:id
// Update own profile (full_name, phone).
// Admin may update any user.
// ============================================================
router.patch(
  '/:id',
  authenticate,
  validate(updateUserSchema),
  (req: Request, res: Response): void => {
    const requesterId = req.user!.id;
    const requesterRole = req.user!.role;
    const { id } = req.params;

    const isSelf = requesterId === id;
    const isAdmin = requesterRole === 'admin';

    if (!isSelf && !isAdmin) {
      res.status(403).json({ success: false, error: 'Access denied' });
      return;
    }

    const user = db
      .prepare<string, User>(
        'SELECT id, email, role, full_name, phone, phone_verified, status, created_at, updated_at FROM users WHERE id = ?'
      )
      .get(id);

    if (!user) {
      res.status(404).json({ success: false, error: 'User not found' });
      return;
    }

    const { full_name, phone } = req.body as { full_name?: string; phone?: string };

    const newFullName = full_name ?? user.full_name;
    const newPhone = phone ?? user.phone;
    const now = new Date().toISOString();

    db.prepare(
      'UPDATE users SET full_name = ?, phone = ?, updated_at = ? WHERE id = ?'
    ).run(newFullName, newPhone, now, id);

    // Keep role-specific profile table in sync
    if (user.role === 'parent') {
      const parentExists = db
        .prepare<string, { id: string }>(
          'SELECT id FROM parent_profiles WHERE id = ?'
        )
        .get(id);

      if (parentExists) {
        db.prepare(
          'UPDATE parent_profiles SET full_name = ?, phone = ?, updated_at = ? WHERE id = ?'
        ).run(newFullName, newPhone, now, id);
      }
    } else if (user.role === 'tutor') {
      const tutorExists = db
        .prepare<string, { id: string }>(
          'SELECT id FROM tutor_profiles WHERE id = ?'
        )
        .get(id);

      if (tutorExists) {
        db.prepare(
          'UPDATE tutor_profiles SET full_name = ?, updated_at = ? WHERE id = ?'
        ).run(newFullName, now, id);
      }
    }

    const updated = db
      .prepare<string, User>(
        'SELECT id, email, role, full_name, phone, phone_verified, status, created_at, updated_at FROM users WHERE id = ?'
      )
      .get(id)!;

    const { password_hash: _omit, ...safeUser } = updated as User & { password_hash: string };
    void _omit;

    res.json({ success: true, data: { user: safeUser } });
  }
);

// Admin-only: list all users with optional role filter
router.get(
  '/',
  authenticate,
  requireRole('admin'),
  (req: Request, res: Response): void => {
    const { role, status } = req.query as { role?: string; status?: string };

    let query =
      'SELECT id, email, role, full_name, phone, phone_verified, status, created_at, updated_at FROM users WHERE 1=1';
    const params: string[] = [];

    if (role) {
      query += ' AND role = ?';
      params.push(role);
    }

    if (status) {
      query += ' AND status = ?';
      params.push(status);
    }

    query += ' ORDER BY created_at DESC';

    const users = db.prepare<string[], User>(query).all(...params);

    res.json({ success: true, data: { users } });
  }
);

export default router;
