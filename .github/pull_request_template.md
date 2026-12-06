## Engineering Task Lifecycle Checklist

Every change follows the default 8-stage product lifecycle:
`New work assigned -> Triage -> Spec Writing -> Implementation -> Verification (Computer Use) -> Code review -> Ship -> Monitor Usage`

- [ ] **1. New Work Assigned** — Problem statement & user goal linked
- [ ] **2. Triage** — Root cause reproduced and severity (`P0`/`P1`/`P2`) documented
- [ ] **3. Spec Writing** — Design, edge cases, and acceptance criteria specified
- [ ] **4. Implementation** — Code + regression tests + usage telemetry instrumented
- [ ] **5. Verification (Computer Use)** — Live browser UI & multi-turn flows visually verified (`/chat` & `/dashboard`)
- [ ] **6. Code Review** — Self/automated review passed (`npm run build`, `apps/web/tests/*.test.mjs`, Python safety tests)
- [ ] **7. Ship** — Clean conventional commit(s) & CI green
- [ ] **8. Monitor Usage** — Post-ship `/api/telemetry/usage` & `/dashboard` Usage Monitor verified

## Summary of Changes
<!-- Describe root cause, implementation, verification evidence, and monitored metrics -->
