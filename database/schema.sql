-- StudyHall Core MVP — Database Schema
-- All PKs: TEXT (UUID via crypto.randomUUID() in application layer)
-- All timestamps: TEXT ISO-8601
-- All monetary values: INTEGER cents
-- PRAGMA foreign_keys = ON and PRAGMA journal_mode = WAL set on every connection

-- ============================================================
-- USERS & AUTH
-- ============================================================

CREATE TABLE users (
  id            TEXT PRIMARY KEY,
  email         TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL CHECK(role IN ('parent','tutor','admin')),
  full_name     TEXT NOT NULL,
  phone         TEXT NOT NULL,
  phone_verified INTEGER NOT NULL DEFAULT 0,
  status        TEXT NOT NULL DEFAULT 'active'
                CHECK(status IN ('active','suspended','deleted')),
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_role  ON users(role);

CREATE TABLE otp_codes (
  id         TEXT PRIMARY KEY,
  phone      TEXT NOT NULL,
  code_hash  TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used       INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_otp_phone ON otp_codes(phone, created_at);

CREATE TABLE refresh_tokens (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL,
  device_info TEXT,
  expires_at  TEXT NOT NULL,
  revoked     INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL
);
CREATE INDEX idx_refresh_user ON refresh_tokens(user_id);

CREATE TABLE push_tokens (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token      TEXT NOT NULL,
  platform   TEXT NOT NULL CHECK(platform IN ('ios','android')),
  created_at TEXT NOT NULL,
  UNIQUE(user_id, token)
);

CREATE TABLE login_attempts (
  id           TEXT PRIMARY KEY,
  email        TEXT NOT NULL,
  attempted_at TEXT NOT NULL,
  success      INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_login_attempts_email ON login_attempts(email, attempted_at);

CREATE TABLE otp_rate_limits (
  id      TEXT PRIMARY KEY,
  phone   TEXT NOT NULL,
  sent_at TEXT NOT NULL
);
CREATE INDEX idx_otp_rate_limits_phone ON otp_rate_limits(phone, sent_at);

CREATE TABLE password_reset_tokens (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used       INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_password_reset_user ON password_reset_tokens(user_id);

-- ============================================================
-- PARENT & STUDENT PROFILES
-- ============================================================

CREATE TABLE parent_profiles (
  id         TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  full_name  TEXT NOT NULL,
  phone      TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE student_profiles (
  id         TEXT PRIMARY KEY,
  parent_id  TEXT NOT NULL REFERENCES parent_profiles(id) ON DELETE CASCADE,
  full_name  TEXT NOT NULL,
  grade      TEXT NOT NULL,  -- 'K','1','2',...,'12'
  subjects   TEXT NOT NULL,  -- JSON array: '["Math","Reading"]'
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_student_parent ON student_profiles(parent_id);

-- ============================================================
-- TUTOR PROFILES
-- ============================================================

CREATE TABLE tutor_profiles (
  id                   TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  full_name            TEXT NOT NULL,
  bio                  TEXT,
  subjects             TEXT NOT NULL DEFAULT '[]',  -- JSON array
  hourly_rate_cents    INTEGER NOT NULL DEFAULT 2000, -- $20 minimum
  photo_url            TEXT,
  verification_status  TEXT NOT NULL DEFAULT 'pending_review'
    CHECK(verification_status IN
      ('pending_review','bg_check_in_progress','active','rejected')),
  checkr_candidate_id  TEXT,
  checkr_report_id     TEXT,
  rejection_reason     TEXT,
  stripe_account_id    TEXT,
  stripe_account_active INTEGER NOT NULL DEFAULT 0,
  created_at           TEXT NOT NULL,
  updated_at           TEXT NOT NULL
);
CREATE INDEX idx_tutor_status ON tutor_profiles(verification_status);

CREATE TABLE tutor_credentials (
  id          TEXT PRIMARY KEY,
  tutor_id    TEXT NOT NULL REFERENCES tutor_profiles(id) ON DELETE CASCADE,
  type        TEXT NOT NULL CHECK(type IN ('degree','teaching_license','state_id')),
  file_url    TEXT NOT NULL,
  uploaded_at TEXT NOT NULL
);

CREATE TABLE tutor_availability (
  id          TEXT PRIMARY KEY,
  tutor_id    TEXT NOT NULL REFERENCES tutor_profiles(id) ON DELETE CASCADE,
  day_of_week INTEGER NOT NULL CHECK(day_of_week BETWEEN 0 AND 6),  -- 0=Sun
  start_time  TEXT NOT NULL,  -- 'HH:MM'
  end_time    TEXT NOT NULL,  -- 'HH:MM'
  UNIQUE(tutor_id, day_of_week, start_time)
);

CREATE TABLE tutor_availability_overrides (
  id            TEXT PRIMARY KEY,
  tutor_id      TEXT NOT NULL REFERENCES tutor_profiles(id) ON DELETE CASCADE,
  override_date TEXT NOT NULL,  -- 'YYYY-MM-DD'
  is_available  INTEGER NOT NULL DEFAULT 0,  -- 0=blocked, 1=extra slots
  start_time    TEXT,
  end_time      TEXT,
  UNIQUE(tutor_id, override_date)
);

-- ============================================================
-- LOCATIONS
-- ============================================================

CREATE TABLE locations (
  id                 TEXT PRIMARY KEY,
  name               TEXT NOT NULL,
  address            TEXT NOT NULL,
  latitude           REAL NOT NULL,
  longitude          REAL NOT NULL,
  description        TEXT,          -- max 300 chars (enforced in app)
  house_rules        TEXT,          -- max 500 chars (enforced in app)
  seating_capacity   INTEGER NOT NULL,
  status             TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active','inactive')),
  revenue_share_type TEXT NOT NULL DEFAULT 'platform'
    CHECK(revenue_share_type IN ('platform','split')),
  stripe_account_id  TEXT,
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL
);
CREATE INDEX idx_location_status ON locations(status);

CREATE TABLE location_photos (
  id          TEXT PRIMARY KEY,
  location_id TEXT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  url         TEXT NOT NULL,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  uploaded_at TEXT NOT NULL
);

CREATE TABLE location_availability (
  id          TEXT PRIMARY KEY,
  location_id TEXT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  day_of_week INTEGER NOT NULL CHECK(day_of_week BETWEEN 0 AND 6),
  start_time  TEXT NOT NULL,
  end_time    TEXT NOT NULL,
  UNIQUE(location_id, day_of_week, start_time)
);

-- ============================================================
-- SESSIONS
-- ============================================================

-- Session Status Lifecycle:
-- pending_tutor_confirmation → confirmed / cancelled
-- confirmed → in_progress (QR check-in)
-- in_progress → completed (QR check-out OR 2hr auto-complete)

CREATE TABLE sessions (
  id                  TEXT PRIMARY KEY,
  tutor_id            TEXT NOT NULL REFERENCES tutor_profiles(id),
  student_id          TEXT NOT NULL REFERENCES student_profiles(id),
  parent_id           TEXT NOT NULL REFERENCES parent_profiles(id),
  location_id         TEXT NOT NULL REFERENCES locations(id),
  subject             TEXT NOT NULL,
  scheduled_start     TEXT NOT NULL,
  scheduled_end       TEXT NOT NULL,
  duration_minutes    INTEGER NOT NULL DEFAULT 45,
  status              TEXT NOT NULL DEFAULT 'pending_tutor_confirmation'
    CHECK(status IN (
      'pending_tutor_confirmation','confirmed',
      'in_progress','completed','cancelled'
    )),
  tutor_rate_cents    INTEGER NOT NULL,
  platform_fee_cents  INTEGER NOT NULL,
  total_cents         INTEGER NOT NULL,
  checked_in_at       TEXT,
  checked_out_at      TEXT,
  auto_completed      INTEGER NOT NULL DEFAULT 0,
  cancellation_reason TEXT,
  cancelled_by        TEXT CHECK(cancelled_by IN ('parent','tutor','admin','system')),
  cancelled_at        TEXT,
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL
);
CREATE INDEX idx_sessions_tutor    ON sessions(tutor_id, status);
CREATE INDEX idx_sessions_parent   ON sessions(parent_id, status);
CREATE INDEX idx_sessions_status   ON sessions(status, scheduled_start);
CREATE INDEX idx_sessions_location ON sessions(location_id, scheduled_start);

CREATE TABLE qr_codes (
  id          TEXT PRIMARY KEY,
  session_id  TEXT NOT NULL UNIQUE REFERENCES sessions(id) ON DELETE CASCADE,
  token       TEXT NOT NULL UNIQUE,   -- random 32-byte hex
  hmac        TEXT NOT NULL,          -- HMAC-SHA256 of token with QR_SECRET
  active_from TEXT NOT NULL,          -- scheduled_start - 15 minutes
  expires_at  TEXT NOT NULL,          -- scheduled_end + 30 minutes
  invalidated INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL
);

-- ============================================================
-- PAYMENTS
-- ============================================================

CREATE TABLE payment_intents (
  id                       TEXT PRIMARY KEY,
  session_id               TEXT NOT NULL UNIQUE REFERENCES sessions(id),
  stripe_payment_intent_id TEXT NOT NULL UNIQUE,
  amount_cents             INTEGER NOT NULL,
  platform_fee_cents       INTEGER NOT NULL,
  tutor_payout_cents       INTEGER NOT NULL,
  location_payout_cents    INTEGER NOT NULL DEFAULT 0,
  status                   TEXT NOT NULL DEFAULT 'requires_payment_method'
    CHECK(status IN (
      'requires_payment_method','requires_confirmation',
      'authorized','captured','cancelled','failed'
    )),
  stripe_charge_id         TEXT,
  captured_at              TEXT,
  refund_id                TEXT,
  refunded_at              TEXT,
  created_at               TEXT NOT NULL,
  updated_at               TEXT NOT NULL
);

CREATE TABLE tutor_payouts (
  id                 TEXT PRIMARY KEY,
  tutor_id           TEXT NOT NULL REFERENCES tutor_profiles(id),
  period_start       TEXT NOT NULL,
  period_end         TEXT NOT NULL,
  sessions_count     INTEGER NOT NULL DEFAULT 0,
  gross_amount_cents INTEGER NOT NULL DEFAULT 0,
  stripe_transfer_id TEXT,
  status             TEXT NOT NULL DEFAULT 'pending'
    CHECK(status IN ('pending','processing','paid','failed')),
  processed_at       TEXT,
  created_at         TEXT NOT NULL
);

CREATE TABLE payout_sessions (
  payout_id  TEXT NOT NULL REFERENCES tutor_payouts(id),
  session_id TEXT NOT NULL REFERENCES sessions(id),
  PRIMARY KEY (payout_id, session_id)
);

CREATE TABLE location_payouts (
  id                 TEXT PRIMARY KEY,
  location_id        TEXT NOT NULL REFERENCES locations(id),
  period_start       TEXT NOT NULL,
  period_end         TEXT NOT NULL,
  sessions_count     INTEGER NOT NULL DEFAULT 0,
  gross_amount_cents INTEGER NOT NULL DEFAULT 0,
  stripe_transfer_id TEXT,
  status             TEXT NOT NULL DEFAULT 'pending'
    CHECK(status IN ('pending','processing','paid','failed')),
  processed_at       TEXT,
  created_at         TEXT NOT NULL
);

-- ============================================================
-- MESSAGING
-- ============================================================

CREATE TABLE messages (
  id           TEXT PRIMARY KEY,
  session_id   TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  sender_id    TEXT NOT NULL REFERENCES users(id),
  content      TEXT NOT NULL,  -- max 1000 chars enforced in app
  sent_at      TEXT NOT NULL,
  delivered_at TEXT,
  read_at      TEXT
);
CREATE INDEX idx_messages_session ON messages(session_id, sent_at);

-- ============================================================
-- ADMIN
-- ============================================================

-- Immutable append-only audit log — never UPDATE or DELETE
CREATE TABLE admin_audit_log (
  id          TEXT PRIMARY KEY,
  admin_id    TEXT NOT NULL,   -- intentionally NOT a FK (preserves log if admin deleted)
  action      TEXT NOT NULL,   -- e.g. 'APPROVE_TUTOR', 'SUSPEND_USER', 'INITIATE_BG_CHECK'
  target_type TEXT NOT NULL,   -- 'tutor_profile', 'user', 'session', 'location'
  target_id   TEXT NOT NULL,
  details     TEXT,            -- JSON blob with before/after state
  ip_address  TEXT,
  created_at  TEXT NOT NULL
);
CREATE INDEX idx_audit_admin  ON admin_audit_log(admin_id, created_at);
CREATE INDEX idx_audit_target ON admin_audit_log(target_type, target_id);

-- ============================================================
-- PLATFORM CONFIGURATION
-- ============================================================

CREATE TABLE platform_config (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Seed values
INSERT INTO platform_config VALUES ('session_duration_minutes', '45', datetime('now'));
INSERT INTO platform_config VALUES ('platform_fee_percent', '15', datetime('now'));
INSERT INTO platform_config VALUES ('tutor_payout_min_cents', '2500', datetime('now'));
INSERT INTO platform_config VALUES ('location_payout_min_cents', '2500', datetime('now'));
INSERT INTO platform_config VALUES ('tutor_min_rate_cents', '2000', datetime('now'));
INSERT INTO platform_config VALUES ('qr_active_before_minutes', '15', datetime('now'));
INSERT INTO platform_config VALUES ('qr_expires_after_minutes', '30', datetime('now'));
INSERT INTO platform_config VALUES ('tutor_confirm_window_hours', '24', datetime('now'));
INSERT INTO platform_config VALUES ('auto_complete_hours', '2', datetime('now'));
INSERT INTO platform_config VALUES ('stripe_auth_expiry_days', '7', datetime('now'));
