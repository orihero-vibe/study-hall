import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import db from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SCHEMA_PATH = path.resolve(__dirname, '../../../database/schema.sql');

export function initializeDatabase(): void {
  // Check whether the users table already exists — if so, schema is applied
  const tableExists = db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='users'"
    )
    .get();

  if (!tableExists) {
    console.log('[db-init] Applying schema...');

    if (!fs.existsSync(SCHEMA_PATH)) {
      throw new Error(`Schema file not found at: ${SCHEMA_PATH}`);
    }

    const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf-8');
    db.exec(schemaSql);
    console.log('[db-init] Schema applied successfully.');
  } else {
    console.log('[db-init] Database already initialized — skipping schema.');
  }

  // Ensure auth-related tables added after initial schema exist
  // (handles databases created before these tables were added to schema.sql)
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
}

// Allow running directly: tsx src/db-init.ts
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  initializeDatabase();
}
