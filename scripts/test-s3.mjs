// The same API suite with file storage in S3 (the in-memory fake started by test/global-setup.ts).
process.env.TEST_STORAGE = 's3';
await import('./test-api.mjs');
