const base = require('./jest.config.cjs');
module.exports = {
  ...base,
  setupFiles: [],
  testPathIgnorePatterns: ['/node_modules/'],
  testMatch: ['<rootDir>/test/integration/**/*.spec.ts'],
  testTimeout: 15000,
};
