import { Request, Response, NextFunction } from 'express';
import type { UserRole } from '@studyhall/shared';

/**
 * Role-based access control middleware.
 * Must be used AFTER `authenticate` — requires req.user to be populated.
 *
 * Usage:
 *   router.get('/admin-only', authenticate, requireRole('admin'), handler)
 *   router.get('/tutor-or-admin', authenticate, requireRole('tutor', 'admin'), handler)
 */
export function requireRole(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ success: false, error: 'Authentication required' });
      return;
    }

    if (!roles.includes(req.user.role)) {
      res.status(403).json({
        success: false,
        error: `Access denied. Required role(s): ${roles.join(', ')}`,
      });
      return;
    }

    next();
  };
}
