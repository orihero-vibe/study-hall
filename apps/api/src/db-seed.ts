import path from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';
import db from './db.js';
import { initializeDatabase } from './db-init.js';

export function runSeeds(): void {
  initializeDatabase();

  seedAdminUser();

  console.log('[db-seed] All seeds completed.');
}

function seedAdminUser(): void {
  const existing = db
    .prepare("SELECT id FROM users WHERE email = ?")
    .get('admin@studyhall.app');

  if (existing) {
    console.log('[db-seed] Admin user already exists — skipping.');
    return;
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const passwordHash = bcrypt.hashSync('Admin123!', 12);

  db.prepare(`
    INSERT INTO users (id, email, password_hash, role, full_name, phone, phone_verified, status, created_at, updated_at)
    VALUES (?, ?, ?, 'admin', 'StudyHall Admin', '+10000000000', 1, 'active', ?, ?)
  `).run(id, 'admin@studyhall.app', passwordHash, now, now);

  console.log(`[db-seed] Admin user created — id: ${id}`);
}

// Allow running directly: tsx src/db-seed.ts
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  runSeeds();
}
