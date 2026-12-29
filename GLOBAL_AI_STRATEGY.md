# AI strategy

## Today
- One assistant (`apps/api/src/ai`). Its tools name a product and permission and act as the signed-in user.
- Tools that change data run only after that user confirms.
- Not tested against a real model provider.

## Policy
| Level | Meaning | Status |
|---|---|---|
| 0 Read-only insights | Read tools | In place |
| 1 Recommendations | Forecast and risk tools | In place |
| 2 Drafts needing approval | Confirm-before-write | In place for the write tools |
| 3 Approved low-risk actions | Per-tool allow list, limits, undo | Not built |
| 4 Autonomous workflows | Strict policies | Not built |

Never autonomous: moving money, payroll, legal signature, hiring or dismissal, deletion,
permission changes.

## Before more agents
Real-provider tests including prompt-injection cases (ticket, mail and form text reaching the model),
a record of every tool call, per-tenant spend limits and a way to switch AI off. Multi-agent
orchestration comes after these.

## Not started
Knowledge graph, document retrieval, multiple model providers and routing, cost and token quotas,
prompt versions, evaluations, multiple agents. A company-wide risk analysis (brief, scenario 5) needs
retrieval and evaluation first.
