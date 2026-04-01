-- Migration 001: Add otp_rate_limits table for per-phone OTP rate limiting
CREATE TABLE IF NOT EXISTS otp_rate_limits (
  id      TEXT PRIMARY KEY,
  phone   TEXT NOT NULL,
  sent_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_otp_rate_limits_phone ON otp_rate_limits(phone, sent_at);
