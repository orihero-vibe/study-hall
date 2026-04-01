import Database, { type Database as DatabaseType } from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

// ESM-compatible __dirname resolution — safe to call at module init in ESM mode.
// In CJS / Jest test mode this is never reached because DATABASE_PATH is always set.
function getDefaultDbPath(): string {
  try {
    // new URL(import.meta.url) is ESM-only; evaluate lazily via Function to avoid
    // a syntax error when this file is transpiled to CommonJS by ts-jest.
    // eslint-disable-next-line no-new-func
    const metaUrl: string = new Function('return import.meta.url')();
    const __dirname = path.dirname(fileURLToPath(metaUrl));
    return path.join(__dirname, '../../../database/studyhall.db');
  } catch {
    // Fallback for CJS / test environments
    return path.join(process.cwd(), 'database/studyhall.db');
  }
}

const DB_PATH: string = process.env.DATABASE_PATH === ':memory:'
  ? ':memory:'
  : process.env.DATABASE_PATH
    ? path.resolve(process.cwd(), process.env.DATABASE_PATH)
    : getDefaultDbPath();

// Ensure the directory exists before opening the database (skip for :memory:)
if (DB_PATH !== ':memory:') {
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

const db: DatabaseType = new Database(DB_PATH);

// Non-negotiable PRAGMAs — must be set on every connection
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export default db;
