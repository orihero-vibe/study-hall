import rateLimit from 'express-rate-limit';
import type { Request, Response, NextFunction } from 'express';

// In test mode, bypass all rate limiting so tests are not flaky
const isTest = process.env.NODE_ENV === 'test';

function noopMiddleware(_req: Request, _res: Response, next: NextFunction): void {
  next();
}

/**
 * Default rate limiter: 100 requests per 15 minutes.
 * Applied globally in app.ts.
 * Disabled in NODE_ENV=test.
 */
export const defaultLimiter = isTest
  ? noopMiddleware
  : rateLimit({
      windowMs: 15 * 60 * 1000, // 15 minutes
      max: 100,
      standardHeaders: true,
      legacyHeaders: false,
      message: {
        success: false,
        error: 'Too many requests. Please try again later.',
      },
    });

/**
 * Stricter limiter for auth endpoints: 10 requests per 15 minutes.
 * Applied to /auth routes.
 * Disabled in NODE_ENV=test.
 */
export const authLimiter = isTest
  ? noopMiddleware
  : rateLimit({
      windowMs: 15 * 60 * 1000, // 15 minutes
      max: 10,
      standardHeaders: true,
      legacyHeaders: false,
      message: {
        success: false,
        error: 'Too many authentication attempts. Please try again in 15 minutes.',
      },
    });
