import crypto from 'crypto';
import db from '../db.js';

/**
 * Append an immutable record to admin_audit_log.
 * Never update or delete rows in this table.
 */
export function logAdminAction(
  adminId: string,
  action: string,
  targetType: string,
  targetId: string,
  details?: unknown,
  ipAddress?: string,
): void {
  db.prepare(
    `INSERT INTO admin_audit_log
       (id, admin_id, action, target_type, target_id, details, ip_address, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    crypto.randomUUID(),
    adminId,
    action,
    targetType,
    targetId,
    details != null ? JSON.stringify(details) : null,
    ipAddress ?? null,
    new Date().toISOString(),
  );
}
