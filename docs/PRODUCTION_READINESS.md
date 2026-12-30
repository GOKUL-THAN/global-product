> **Superseded on 2026-12-29.** The only current status file is [PROGRESS.md](../PROGRESS.md). This page is kept as history and may be wrong.

# Production readiness — 2026-12-23
**Verdict: not ready for production.**

| Item | State |
|---|---|
| API and browser tests | pass on a developer machine |
| Production build | built by the browser test run |
| Git history | none (nothing committed) |
| Dockerfiles / Nginx / CI | written, never built or run |
| HTTPS | Nginx config only; no certificates |
| docker-compose | written, never run |
| Backups and restore test | script written, never run; no restore test |
| Monitoring, logging, error tracking | health endpoint only |
| Load testing | none |
| Email and AI against real services | never |
| Malware scanning, object storage | none |
