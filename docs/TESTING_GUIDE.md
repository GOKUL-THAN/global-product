# Testing

| Command | What it runs |
|---|---|
| `npm run lint` | Type-check API and web |
| `npm test` | API tests (Jest + Supertest) against database `globalminds_test` |
| `npm run test:parallel` | The same API tests in three parts at once, each with its own database `globalminds_test_p1` to `_p3` and file folder. Reports go to `.data/test-logs`. `TEST_PARTS` changes the number |
| `npm run test:e2e` | Builds both apps into separate folders and runs Playwright (Edge) on ports 4100/3100 |

- Start PostgreSQL first with `npm run db:start`.
- `npm test` and the browser tests share `globalminds_test`: run one at a time.
- Browser test files run three at a time (`E2E_WORKERS`). Give every record that must be unique across organizations a `uniq()` name. Only `workflows.spec.ts` may use port 4199, the stand-in for Claude.
- `E2E_SKIP_BUILD=1` reuses the last build; `npm run test:e2e -- desk` runs matching files only.
- `timed-jobs.e2e-spec.ts` fails when a service starts a timer that `/cron/tick` does not also run.
- Tests create their own organizations; they do not use the seeded demo users.
- Not covered: load and stress, security scanning, web component tests, Docker, real mail, payment or AI providers.
