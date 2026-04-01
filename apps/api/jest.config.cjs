/** @type {import('jest').Config} */
const config = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/__tests__/**/*.test.ts'],
  moduleNameMapper: {
    // Resolve shared package directly to its TS source so ts-jest can compile it
    '^@studyhall/shared$': '<rootDir>/../../packages/shared/src/index.ts',
    // Strip .js extensions from relative imports — ts-jest resolves .ts files
    '^(\\.{1,2}/.*)\\.js$': '$1',
  },
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        tsconfig: '<rootDir>/tsconfig.test.json',
        diagnostics: {
          // TS1343: import.meta not allowed in CommonJS module — we guard this
          // usage at runtime in db.ts; the code path is never reached in tests.
          ignoreCodes: ['TS151001', 1343],
        },
      },
    ],
  },
  // Runs before the test framework is installed — critical for setting env vars
  // before db.ts singleton is imported (db.ts reads DATABASE_PATH at module load time)
  setupFiles: ['<rootDir>/src/__tests__/setEnv.ts'],
  // Runs after the Jest test framework is installed — DB schema initialization
  setupFilesAfterEnv: ['<rootDir>/src/__tests__/setup.ts'],
};

module.exports = config;
