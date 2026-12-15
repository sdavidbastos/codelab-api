const base = require('./jest.config.cjs');
// Opt-in burst test (R2): ./scripts/api test-load, against a disposable PostgreSQL.
module.exports = {
  ...base,
  setupFiles: ['<rootDir>/test/load/setup-load.ts'],
  testPathIgnorePatterns: ['/node_modules/'],
  testMatch: ['<rootDir>/test/load/**/*.spec.ts'],
  testTimeout: 180000,
};
