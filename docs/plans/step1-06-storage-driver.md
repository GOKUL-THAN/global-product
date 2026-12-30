# Step 1 item 6: storage driver

Plan written by a read-only agent on 2026-12-29. Nothing in it has been built or tested; check claims against the code before relying on them.

PLAN: Step 1 item 6, storage driver (nothing modified or run). Paths are under D:\global product.
CURRENT: apps\api\src\common\storage.service.ts has put(org,file,{allow}), get(org,key), remove(org,key), with fs calls inside. There are 12 feature services calling it, plus storage-refs.ts (only calls remove). No test reads the disk; test\setup-env.ts only sets STORAGE_DIR.
INTERFACE: new common\storage-drivers.ts. Keys stay `<orgId>/<uuid>`, so there is no DB migration and no caller changes.
  interface StorageDriver { put(key: string, body: Buffer): Promise<void>; get(key: string): Promise<Buffer | null>; delete(key: string): Promise<void>; usedBytes(orgId: string): Promise<number> }
- StorageService keeps the name, type, scan, quota and key/tenant checks. Only the I/O moves to LocalDriver (current code, `wx` flag) and S3Driver.
- get: null becomes 404. Any other S3 failure becomes 503, never "no content". Local keeps current behaviour.
- remove: catch and log failures, so a storage outage cannot turn an already committed record delete into a 500.
SDK OR OWN SIGNING: own small module, common\s3-client.ts (SigV4 with node crypto, plus fetch). Only PUT, GET, DELETE and ListObjectsV2 are needed, and keys need no escaping (list query values do).
- This fits the lean dependencies and the hand-written scan.ts, and avoids @aws-sdk/client-s3's large tree (Vercel bundle size, npm audit).
- Cost: we own signing correctness, and a fake server cannot prove it. Pin the signer to AWS's published S3 SigV4 examples in a unit test.
- Switch to the SDK if the owner needs IAM instance roles, multipart or presigned URLs.
CONFIG (read at construction):
- STORAGE_DRIVER=local (default) | s3. An unknown value fails at startup.
- S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY: required for s3. S3_SESSION_TOKEN: optional.
- S3_REGION (default us-east-1; R2 uses auto). S3_ENDPOINT (default AWS; keep any base path). S3_FORCE_PATH_STYLE (default true when an endpoint is set). S3_TIMEOUT_MS (default 20000).
- s3 selected but incomplete: the app still boots, logs it, and file operations return 503 "File storage is not configured" (MASTER_PROMPT section 6). Never fall back to disk.
TESTS:
- apps\api\test\fake-s3.ts: in-memory node:http server. Checks signature, credentials and body sha256; returns NoSuchKey XML; paginates lists (small page size); can inject 403, 500, timeout and dropped connection.
- src\common\s3-client.spec.ts (matched by jest testMatch): AWS vectors.
- test\storage.e2e-spec.ts: runs both drivers directly: round trip, missing key, delete twice, cross-tenant key, quota over several pages, failures, incomplete config. In s3 mode it asserts the app really uses S3Driver.
- Whole suite on both: with TEST_STORAGE=s3, global-setup.ts starts the fake on a free port and sets the env (a new global teardown closes it). Each parallel shard then gets its own fake.
- setup-env.ts: when TEST_STORAGE is not s3, delete STORAGE_DRIVER and S3_* after dotenv. In s3 mode never let .env real credentials through (global setup overrides them all, including the session token).
- Gate: `npm run test:parallel` passes twice, plain and with TEST_STORAGE=s3, with equal totals. Lint and build pass.
ORDERED STEPS:
1. Extract StorageDriver and LocalDriver with no behaviour change; run the suite.
2. Write s3-client.ts with its vector spec, then fake-s3.ts.
3. Add S3Driver (usedBytes follows continuation tokens), driver selection and error mapping.
4. Wire up the test switch, storage.e2e-spec.ts and a "test:s3" script in root package.json (cross-platform, not `VAR=x cmd`).
5. scripts\backup.mjs: with s3, list and download all objects into <backup>/files/ so manifest and verify still work. Reuse the built apps\api\dist\common\s3-client.js and fail loudly if it is missing. Read STORAGE_DRIVER and S3_* from env or apps/api/.env.
6. Add scripts\storage-copy.mjs (local to bucket, same keys, safe to rerun) for switching an existing install. Document restore as copying files/ back.
7. Docs: .env.example, docs\ENVIRONMENT_VARIABLES.md, render.yaml, OWNER_ACTIONS.md (bucket, variables, "BLOCKED: not tried against the real service"), PROGRESS.md row 6, TECHNICAL_DECISIONS.md, the StorageService comment, .github\workflows\ci.yml (if present; not checked) for the s3 run.
RISKS:
- Today backup.mjs would back up an empty or stale folder under s3, and verify would still pass. Step 5 must ship with the driver.
- Signing may differ on real providers (path style, base path, region, clock skew). Only a real bucket settles this.
- The quota check lists the whole org prefix on every upload when ORG_STORAGE_QUOTA_MB is set, so it is slow for large orgs. It is also racy, as now. A later option is a DB byte total.
- S3 has no write-once flag like `wx`. Random UUID keys make collisions negligible; do not depend on If-None-Match across providers.
- Switching the driver without running storage-copy makes old files return 404.
- Files are buffered in memory, as today (25 MB cap). Require https for non-localhost endpoints and never log credentials or Authorization headers.
### Critical Files for Implementation
- D:\global product\apps\api\src\common\storage.service.ts
- D:\global product\apps\api\src\common\s3-client.ts (new)
- D:\global product\apps\api\test\global-setup.ts
- D:\global product\apps\api\test\setup-env.ts
- D:\global product\scripts\backup.mjs
