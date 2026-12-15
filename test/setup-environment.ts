// Syntactically valid test-only address. Fast tests override the database provider.
process.env.NODE_ENV = 'test';
process.env.TEST_DATABASE_URL =
  'postgresql://codelab_test:synthetic@db-test:5432/codelab_nest_test';
