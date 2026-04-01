/**
 * setup.ts — runs via Jest's `setupFilesAfterEnv` option.
 *
 * Initialises the in-memory SQLite database schema before each test file.
 * We cannot use db-init.ts directly because it relies on import.meta.url
 * (ESM-only) which is not available in the CommonJS Jest environment.
 * Instead, we read the schema SQL file and exec it against the db singleton.
 */

import fs from 'fs';
import path from 'path';
import db from '../db';

const SCHEMA_PATH = path.resolve(__dirname, '../../../../database/schema.sql');

beforeAll(() => {
  // Apply the full schema to the in-memory database
  const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf-8');
  db.exec(schemaSql);

  // Apply the auth tables that may have been added post-initial schema
  // (mirrors the idempotent block in db-init.ts)
  db.exec(`
    CREATE TABLE IF NOT EXISTS login_attempts (
      id           TEXT PRIMARY KEY,
      email        TEXT NOT NULL,
      attempted_at TEXT NOT NULL,
      success      INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_login_attempts_email ON login_attempts(email, attempted_at);

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id         TEXT PRIMARY KEY,
      user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used       INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_password_reset_user ON password_reset_tokens(user_id);
  `);
});
