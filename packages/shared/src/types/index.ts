// ============================================================
// UNION / ENUM TYPES
// ============================================================

export type UserRole = 'parent' | 'tutor' | 'admin';

export type UserStatus = 'active' | 'suspended' | 'deleted';

export type PushTokenPlatform = 'ios' | 'android';

export type VerificationStatus =
  | 'pending_review'
  | 'bg_check_in_progress'
  | 'active'
  | 'rejected';

export type TutorCredentialType = 'degree' | 'teaching_license' | 'state_id';

export type LocationStatus = 'active' | 'inactive';

export type RevenueShareType = 'platform' | 'split';

export type SessionStatus =
  | 'pending_tutor_confirmation'
  | 'confirmed'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export type CancelledBy = 'parent' | 'tutor' | 'admin' | 'system';

export type PaymentIntentStatus =
  | 'requires_payment_method'
  | 'requires_confirmation'
  | 'authorized'
  | 'captured'
  | 'cancelled'
  | 'failed';

export type PayoutStatus = 'pending' | 'processing' | 'paid' | 'failed';

// ============================================================
// USERS & AUTH
// ============================================================

export interface User {
  id: string;                 // TEXT UUID
  email: string;
  password_hash: string;
  role: UserRole;
  full_name: string;
  phone: string;
  phone_verified: number;     // INTEGER 0|1
  status: UserStatus;
  created_at: string;         // TEXT ISO-8601
  updated_at: string;         // TEXT ISO-8601
}

export interface OtpCode {
  id: string;                 // TEXT UUID
  phone: string;
  code_hash: string;
  expires_at: string;         // TEXT ISO-8601
  used: number;               // INTEGER 0|1
  created_at: string;         // TEXT ISO-8601
}

export interface RefreshToken {
  id: string;                 // TEXT UUID
  user_id: string;
  token_hash: string;
  device_info: string | null;
  expires_at: string;         // TEXT ISO-8601
  revoked: number;            // INTEGER 0|1
  created_at: string;         // TEXT ISO-8601
}

export interface PushToken {
  id: string;                 // TEXT UUID
  user_id: string;
  token: string;
  platform: PushTokenPlatform;
  created_at: string;         // TEXT ISO-8601
}

// ============================================================
// PARENT & STUDENT PROFILES
// ============================================================

export interface ParentProfile {
  id: string;                 // TEXT UUID — same as users.id
  full_name: string;
  phone: string;
  created_at: string;         // TEXT ISO-8601
  updated_at: string;         // TEXT ISO-8601
}

export interface StudentProfile {
  id: string;                 // TEXT UUID
  parent_id: string;
  full_name: string;
  grade: string;              // 'K','1','2',...,'12'
  subjects: string;           // JSON array as TEXT e.g. '["Math","Reading"]'
  created_at: string;         // TEXT ISO-8601
  updated_at: string;         // TEXT ISO-8601
}

// ============================================================
// TUTOR PROFILES
// ============================================================

export interface TutorProfile {
  id: string;                   // TEXT UUID — same as users.id
  full_name: string;
  bio: string | null;
  subjects: string;             // JSON array as TEXT
  hourly_rate_cents: number;    // INTEGER cents
  photo_url: string | null;
  verification_status: VerificationStatus;
  checkr_candidate_id: string | null;
  checkr_report_id: string | null;
  rejection_reason: string | null;
  stripe_account_id: string | null;
  stripe_account_active: number; // INTEGER 0|1
  created_at: string;           // TEXT ISO-8601
  updated_at: string;           // TEXT ISO-8601
}

export interface TutorCredential {
  id: string;                   // TEXT UUID
  tutor_id: string;
  type: TutorCredentialType;
  file_url: string;
  uploaded_at: string;          // TEXT ISO-8601
}

export interface TutorAvailability {
  id: string;                   // TEXT UUID
  tutor_id: string;
  day_of_week: number;          // INTEGER 0=Sun … 6=Sat
  start_time: string;           // 'HH:MM'
  end_time: string;             // 'HH:MM'
}

export interface TutorAvailabilityOverride {
  id: string;                   // TEXT UUID
  tutor_id: string;
  override_date: string;        // 'YYYY-MM-DD'
  is_available: number;         // INTEGER 0=blocked, 1=extra slots
  start_time: string | null;    // 'HH:MM'
  end_time: string | null;      // 'HH:MM'
}

// ============================================================
// LOCATIONS
// ============================================================

export interface Location {
  id: string;                   // TEXT UUID
  name: string;
  address: string;
  latitude: number;             // REAL
  longitude: number;            // REAL
  description: string | null;
  house_rules: string | null;
  seating_capacity: number;     // INTEGER
  status: LocationStatus;
  revenue_share_type: RevenueShareType;
  stripe_account_id: string | null;
  created_at: string;           // TEXT ISO-8601
  updated_at: string;           // TEXT ISO-8601
}

export interface LocationPhoto {
  id: string;                   // TEXT UUID
  location_id: string;
  url: string;
  sort_order: number;           // INTEGER
  uploaded_at: string;          // TEXT ISO-8601
}

export interface LocationAvailability {
  id: string;                   // TEXT UUID
  location_id: string;
  day_of_week: number;          // INTEGER 0=Sun … 6=Sat
  start_time: string;           // 'HH:MM'
  end_time: string;             // 'HH:MM'
}

// ============================================================
// SESSIONS
// ============================================================

export interface Session {
  id: string;                   // TEXT UUID
  tutor_id: string;
  student_id: string;
  parent_id: string;
  location_id: string;
  subject: string;
  scheduled_start: string;      // TEXT ISO-8601
  scheduled_end: string;        // TEXT ISO-8601
  duration_minutes: number;     // INTEGER
  status: SessionStatus;
  tutor_rate_cents: number;     // INTEGER cents
  platform_fee_cents: number;   // INTEGER cents
  total_cents: number;          // INTEGER cents
  checked_in_at: string | null; // TEXT ISO-8601
  checked_out_at: string | null;// TEXT ISO-8601
  auto_completed: number;       // INTEGER 0|1
  cancellation_reason: string | null;
  cancelled_by: CancelledBy | null;
  cancelled_at: string | null;  // TEXT ISO-8601
  created_at: string;           // TEXT ISO-8601
  updated_at: string;           // TEXT ISO-8601
}

export interface QrCode {
  id: string;                   // TEXT UUID
  session_id: string;
  token: string;                // random 32-byte hex
  hmac: string;                 // HMAC-SHA256 of token
  active_from: string;          // TEXT ISO-8601
  expires_at: string;           // TEXT ISO-8601
  invalidated: number;          // INTEGER 0|1
  created_at: string;           // TEXT ISO-8601
}

// ============================================================
// PAYMENTS
// ============================================================

export interface PaymentIntent {
  id: string;                         // TEXT UUID
  session_id: string;
  stripe_payment_intent_id: string;
  amount_cents: number;               // INTEGER cents
  platform_fee_cents: number;         // INTEGER cents
  tutor_payout_cents: number;         // INTEGER cents
  location_payout_cents: number;      // INTEGER cents
  status: PaymentIntentStatus;
  stripe_charge_id: string | null;
  captured_at: string | null;         // TEXT ISO-8601
  refund_id: string | null;
  refunded_at: string | null;         // TEXT ISO-8601
  created_at: string;                 // TEXT ISO-8601
  updated_at: string;                 // TEXT ISO-8601
}

export interface TutorPayout {
  id: string;                         // TEXT UUID
  tutor_id: string;
  period_start: string;               // TEXT ISO-8601
  period_end: string;                 // TEXT ISO-8601
  sessions_count: number;             // INTEGER
  gross_amount_cents: number;         // INTEGER cents
  stripe_transfer_id: string | null;
  status: PayoutStatus;
  processed_at: string | null;        // TEXT ISO-8601
  created_at: string;                 // TEXT ISO-8601
}

export interface PayoutSession {
  payout_id: string;
  session_id: string;
}

export interface LocationPayout {
  id: string;                         // TEXT UUID
  location_id: string;
  period_start: string;               // TEXT ISO-8601
  period_end: string;                 // TEXT ISO-8601
  sessions_count: number;             // INTEGER
  gross_amount_cents: number;         // INTEGER cents
  stripe_transfer_id: string | null;
  status: PayoutStatus;
  processed_at: string | null;        // TEXT ISO-8601
  created_at: string;                 // TEXT ISO-8601
}

// ============================================================
// MESSAGING
// ============================================================

export interface Message {
  id: string;                   // TEXT UUID
  session_id: string;
  sender_id: string;
  content: string;
  sent_at: string;              // TEXT ISO-8601
  delivered_at: string | null;  // TEXT ISO-8601
  read_at: string | null;       // TEXT ISO-8601
}

// ============================================================
// ADMIN
// ============================================================

export interface AdminAuditLog {
  id: string;                   // TEXT UUID
  admin_id: string;             // intentionally not FK
  action: string;
  target_type: string;
  target_id: string;
  details: string | null;       // JSON blob as TEXT
  ip_address: string | null;
  created_at: string;           // TEXT ISO-8601
}

export interface PlatformConfig {
  key: string;
  value: string;
  updated_at: string;           // TEXT ISO-8601
}

// ============================================================
// API REQUEST / RESPONSE TYPES
// ============================================================

export interface RegisterRequest {
  email: string;
  password: string;
  full_name: string;
  phone: string;
  role: UserRole;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface OtpVerifyRequest {
  phone: string;
  code: string;
}

export interface OtpSendRequest {
  phone: string;
}

export interface RefreshTokenRequest {
  refresh_token: string;
}

export interface LoginResponse {
  access_token: string;
  refresh_token: string;
  user: PublicUser;
}

export interface RegisterResponse {
  message: string;
  user_id: string;
}

export interface RefreshTokenResponse {
  access_token: string;
  refresh_token: string;
}

// Publicly safe user shape (no password_hash)
export interface PublicUser {
  id: string;
  email: string;
  role: UserRole;
  full_name: string;
  phone: string;
  phone_verified: number;
  status: UserStatus;
  created_at: string;
  updated_at: string;
}

export interface ApiSuccessResponse<T = unknown> {
  success: true;
  data: T;
}

export interface ApiErrorResponse {
  success: false;
  error: string;
  details?: unknown;
}

export type ApiResponse<T = unknown> = ApiSuccessResponse<T> | ApiErrorResponse;
