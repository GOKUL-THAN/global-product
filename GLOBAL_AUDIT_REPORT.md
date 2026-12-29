> **Superseded on 2026-12-29.** The only current status file is [PROGRESS.md](PROGRESS.md). This page is kept as history and may be wrong.

# Audit report

Written 2026-12-24. Method: searches of the schema, API and web code, plus the test suites.
Not every screen was checked by hand.

## Working, with evidence
- API end-to-end tests: 340 of 340 passing (54 suites), including tenant isolation and role checks.
- Browser tests: 55 of 55 passing.
- All 19 products have pages and API operations (see GLOBAL_PRODUCT_INVENTORY.md).

## Not verified
- Phone-width layout was only looked at for the notification panel and the candidates page.
- No performance or load testing; no responsive testing at phone widths for recent screens.
- Docker Compose, Nginx and CI files have never been run.
- Email, AI and single sign-on have not been tested against real providers.

## Risks
- A demo password is in the public repository's first commit; the live demo password should be changed.
- Background jobs run inside the API process, so a second API server would repeat scheduled work.
- Uploaded files stay on disk after their records are deleted.

## Missing or partial
Listed per product in GLOBAL_IMPLEMENTATION_TRACKER.md and MISSING_FEATURES.md.
