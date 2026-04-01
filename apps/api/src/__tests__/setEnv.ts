/**
 * setEnv.ts — runs via Jest's `setupFiles` option.
 *
 * This file executes BEFORE any module is imported into the test worker,
 * so environment variables set here are visible when db.ts (which reads
 * DATABASE_PATH at module load time) is first required.
 */

process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = ':memory:';

process.env.JWT_SECRET = 'test-jwt-secret-256-bit-minimum-length-padding';
process.env.REFRESH_TOKEN_SECRET = 'test-refresh-secret-256-bit-minimum-length-pad';
process.env.QR_SECRET = 'test-qr-secret-256-bit-minimum-length-padding-xx';
