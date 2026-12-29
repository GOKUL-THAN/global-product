# Testing

| Command | What it runs |
|---|---|
| `npm run lint` | Type-check API and web |
| `npm test` | API tests (Jest + Supertest) against database `globalminds_test` |
| `npm run test:e2e` | Builds both apps into separate folders and runs Playwright (Edge) on ports 4100/3100 |

- Start PostgreSQL first with `npm run db:start`.
- API and browser tests share `globalminds_test`: run one at a time.
- Tests create their own organizations; they do not use the seeded demo users.
- Not covered: load and stress, security scanning, web component tests, Docker, real mail, payment or AI providers.
