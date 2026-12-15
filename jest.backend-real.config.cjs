// Opt-in B14 flow: run only through scripts/test-backend-real (real Judge0).
const base = require('./jest.config.cjs');
module.exports = {
  ...base,
  setupFiles: [],
  testPathIgnorePatterns: ['/node_modules/'],
  testMatch: ['<rootDir>/test/backend-real/**/*.spec.ts'],
  testTimeout: 600000,
};
