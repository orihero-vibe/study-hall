import type { UserRole, SessionStatus, VerificationStatus, PaymentIntentStatus } from '../types/index.js';

// ============================================================
// ROLE / STATUS ENUMS AS CONST ARRAYS
// ============================================================

export const USER_ROLES: readonly UserRole[] = ['parent', 'tutor', 'admin'] as const;

export const SESSION_STATUSES: readonly SessionStatus[] = [
  'pending_tutor_confirmation',
  'confirmed',
  'in_progress',
  'completed',
  'cancelled',
] as const;

export const VERIFICATION_STATUSES: readonly VerificationStatus[] = [
  'pending_review',
  'bg_check_in_progress',
  'active',
  'rejected',
] as const;

export const PAYMENT_STATUSES: readonly PaymentIntentStatus[] = [
  'requires_payment_method',
  'requires_confirmation',
  'authorized',
  'captured',
  'cancelled',
  'failed',
] as const;

// ============================================================
// BUSINESS CONSTANTS
// ============================================================

/** Platform fee charged on top of tutor rate, paid by parent — percent */
export const PLATFORM_FEE_PERCENT = 15;

/** Maximum number of student profiles per parent account */
export const MAX_STUDENTS_PER_PARENT = 3;

/** Minimum tutor hourly rate in cents ($20.00) */
export const TUTOR_MIN_RATE_CENTS = 2000;

/** Default session duration in minutes */
export const SESSION_DURATION_MINUTES = 45;

/** Minutes before scheduled_start that QR code becomes active */
export const QR_ACTIVE_BEFORE_MINUTES = 15;

/** Minutes after scheduled_end that QR code expires */
export const QR_EXPIRES_AFTER_MINUTES = 30;

/** Hours tutor has to confirm a booking before auto-cancel */
export const TUTOR_CONFIRM_WINDOW_HOURS = 24;

/** Hours after session end before auto-complete triggers */
export const AUTO_COMPLETE_HOURS = 2;

/** Minimum tutor payout amount in cents ($25.00) */
export const TUTOR_PAYOUT_MIN_CENTS = 2500;

/** Minimum location payout amount in cents ($25.00) */
export const LOCATION_PAYOUT_MIN_CENTS = 2500;

/** Location revenue share percentage of platform fee (when revenue_share_type = 'split') */
export const LOCATION_REVENUE_SHARE_PERCENT = 5;

/** Stripe PaymentIntent authorization hold window in days */
export const STRIPE_AUTH_EXPIRY_DAYS = 7;

/** OTP rate limit: max requests per phone per window */
export const OTP_MAX_REQUESTS = 3;

/** OTP rate limit window in minutes */
export const OTP_RATE_LIMIT_WINDOW_MINUTES = 15;

/** Account lockout: failed attempts before lockout */
export const MAX_FAILED_LOGIN_ATTEMPTS = 5;

/** Account lockout duration in minutes */
export const LOGIN_LOCKOUT_MINUTES = 15;

/** Access token expiry */
export const ACCESS_TOKEN_EXPIRES_IN = '15m';

/** Refresh token expiry in days */
export const REFRESH_TOKEN_EXPIRES_DAYS = 30;
