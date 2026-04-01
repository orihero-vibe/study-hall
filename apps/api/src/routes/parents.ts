import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { authenticate } from '../middleware/auth.js';
import { requireRole } from '../middleware/roles.js';
import { validate } from '../middleware/validate.js';
import db from '../db.js';
import {
  createStudentSchema,
  updateStudentSchema,
  updateUserSchema,
  MAX_STUDENTS_PER_PARENT,
} from '@studyhall/shared';
import type { ParentProfile, StudentProfile } from '@studyhall/shared';

const router = Router();

// ============================================================
// GET /parents/profile
// Returns parent profile + all students for the authenticated user
// ============================================================
router.get(
  '/profile',
  authenticate,
  requireRole('parent'),
  (req: Request, res: Response): void => {
    const userId = req.user!.id;

    const parent = db
      .prepare<string, ParentProfile>(
        'SELECT id, full_name, phone, created_at, updated_at FROM parent_profiles WHERE id = ?'
      )
      .get(userId);

    if (!parent) {
      res.status(404).json({ success: false, error: 'Parent profile not found' });
      return;
    }

    const students = db
      .prepare<string, StudentProfile>(
        'SELECT id, parent_id, full_name, grade, subjects, created_at, updated_at FROM student_profiles WHERE parent_id = ? ORDER BY created_at ASC'
      )
      .all(userId);

    // Parse subjects JSON for each student
    const parsedStudents = students.map((s) => ({
      ...s,
      subjects: JSON.parse(s.subjects as unknown as string) as string[],
    }));

    res.json({ success: true, data: { parent, students: parsedStudents } });
  }
);

// ============================================================
// PATCH /parents/profile
// Update parent full_name and/or phone
// ============================================================
router.patch(
  '/profile',
  authenticate,
  requireRole('parent'),
  validate(updateUserSchema),
  (req: Request, res: Response): void => {
    const userId = req.user!.id;
    const { full_name, phone } = req.body as { full_name?: string; phone?: string };

    const existing = db
      .prepare<string, ParentProfile>(
        'SELECT id, full_name, phone, created_at, updated_at FROM parent_profiles WHERE id = ?'
      )
      .get(userId);

    if (!existing) {
      res.status(404).json({ success: false, error: 'Parent profile not found' });
      return;
    }

    const now = new Date().toISOString();
    const newFullName = full_name ?? existing.full_name;
    const newPhone = phone ?? existing.phone;

    db.prepare(
      'UPDATE parent_profiles SET full_name = ?, phone = ?, updated_at = ? WHERE id = ?'
    ).run(newFullName, newPhone, now, userId);

    // Also keep users table in sync
    db.prepare(
      'UPDATE users SET full_name = ?, phone = ?, updated_at = ? WHERE id = ?'
    ).run(newFullName, newPhone, now, userId);

    const updated = db
      .prepare<string, ParentProfile>(
        'SELECT id, full_name, phone, created_at, updated_at FROM parent_profiles WHERE id = ?'
      )
      .get(userId)!;

    res.json({ success: true, data: { parent: updated } });
  }
);

// ============================================================
// GET /parents/students
// List all students for this parent
// ============================================================
router.get(
  '/students',
  authenticate,
  requireRole('parent'),
  (req: Request, res: Response): void => {
    const userId = req.user!.id;

    const students = db
      .prepare<string, StudentProfile>(
        'SELECT id, parent_id, full_name, grade, subjects, created_at, updated_at FROM student_profiles WHERE parent_id = ? ORDER BY created_at ASC'
      )
      .all(userId);

    const parsedStudents = students.map((s) => ({
      ...s,
      subjects: JSON.parse(s.subjects as unknown as string) as string[],
    }));

    res.json({ success: true, data: { students: parsedStudents } });
  }
);

// ============================================================
// POST /parents/students
// Add a new student (max 3 per parent)
// ============================================================
router.post(
  '/students',
  authenticate,
  requireRole('parent'),
  validate(createStudentSchema),
  (req: Request, res: Response): void => {
    const userId = req.user!.id;
    const { full_name, grade, subjects } = req.body as {
      full_name: string;
      grade: string;
      subjects: string[];
    };

    // Enforce max student limit with COUNT check
    const countRow = db
      .prepare<string, { count: number }>(
        'SELECT COUNT(*) AS count FROM student_profiles WHERE parent_id = ?'
      )
      .get(userId)!;

    if (countRow.count >= MAX_STUDENTS_PER_PARENT) {
      res.status(400).json({
        success: false,
        error: `Maximum of ${MAX_STUDENTS_PER_PARENT} students per parent account`,
      });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const subjectsJson = JSON.stringify(subjects);

    db.prepare(
      'INSERT INTO student_profiles (id, parent_id, full_name, grade, subjects, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(id, userId, full_name, grade, subjectsJson, now, now);

    const created = db
      .prepare<string, StudentProfile>(
        'SELECT id, parent_id, full_name, grade, subjects, created_at, updated_at FROM student_profiles WHERE id = ?'
      )
      .get(id)!;

    res.status(201).json({
      success: true,
      data: {
        student: {
          ...created,
          subjects: JSON.parse(created.subjects as unknown as string) as string[],
        },
      },
    });
  }
);

// ============================================================
// PATCH /parents/students/:studentId
// Update a student — must belong to this parent
// ============================================================
router.patch(
  '/students/:studentId',
  authenticate,
  requireRole('parent'),
  validate(updateStudentSchema),
  (req: Request, res: Response): void => {
    const userId = req.user!.id;
    const { studentId } = req.params;
    const { full_name, grade, subjects } = req.body as {
      full_name?: string;
      grade?: string;
      subjects?: string[];
    };

    const existing = db
      .prepare<[string, string], StudentProfile>(
        'SELECT id, parent_id, full_name, grade, subjects, created_at, updated_at FROM student_profiles WHERE id = ? AND parent_id = ?'
      )
      .get(studentId, userId);

    if (!existing) {
      // Check whether student exists at all to return appropriate error
      const studentExists = db
        .prepare<string, { id: string }>(
          'SELECT id FROM student_profiles WHERE id = ?'
        )
        .get(studentId);

      if (!studentExists) {
        res.status(404).json({ success: false, error: 'Student not found' });
      } else {
        res.status(403).json({ success: false, error: 'Access denied' });
      }
      return;
    }

    const now = new Date().toISOString();
    const newFullName = full_name ?? existing.full_name;
    const newGrade = grade ?? existing.grade;
    const newSubjects =
      subjects !== undefined
        ? JSON.stringify(subjects)
        : (existing.subjects as unknown as string);

    db.prepare(
      'UPDATE student_profiles SET full_name = ?, grade = ?, subjects = ?, updated_at = ? WHERE id = ?'
    ).run(newFullName, newGrade, newSubjects, now, studentId);

    const updated = db
      .prepare<string, StudentProfile>(
        'SELECT id, parent_id, full_name, grade, subjects, created_at, updated_at FROM student_profiles WHERE id = ?'
      )
      .get(studentId)!;

    res.json({
      success: true,
      data: {
        student: {
          ...updated,
          subjects: JSON.parse(updated.subjects as unknown as string) as string[],
        },
      },
    });
  }
);

// ============================================================
// DELETE /parents/students/:studentId
// Remove a student — must belong to this parent
// ============================================================
router.delete(
  '/students/:studentId',
  authenticate,
  requireRole('parent'),
  (req: Request, res: Response): void => {
    const userId = req.user!.id;
    const { studentId } = req.params;

    const existing = db
      .prepare<[string, string], { id: string }>(
        'SELECT id FROM student_profiles WHERE id = ? AND parent_id = ?'
      )
      .get(studentId, userId);

    if (!existing) {
      const studentExists = db
        .prepare<string, { id: string }>(
          'SELECT id FROM student_profiles WHERE id = ?'
        )
        .get(studentId);

      if (!studentExists) {
        res.status(404).json({ success: false, error: 'Student not found' });
      } else {
        res.status(403).json({ success: false, error: 'Access denied' });
      }
      return;
    }

    db.prepare('DELETE FROM student_profiles WHERE id = ?').run(studentId);

    res.json({ success: true, data: { message: 'Student removed' } });
  }
);

export default router;
