# AGENTS.md — Default Engineering Task Lifecycle

Every task assigned in this repository follows the **8-Stage Product Engineering Lifecycle** by default:

```text
New work assigned -> Triage -> Spec Writing -> Implementation -> Verification (Computer Use) -> Code review -> Ship -> Monitor Usage of my building
```

## Mandatory 8-Stage Execution Protocol

1. **New Work Assigned**
   - Record task scope, user intent, attached screenshots/logs, and target product surfaces (`apps/web`, `ml/single-cell-foundation-model`, `packages/*`).
2. **Triage**
   - Reproduce issues deterministically via CLI or tests before editing files.
   - Classify severity (`P0` scientific accuracy / safety / broken UX, `P1` workflow gap, `P2` polish) and pinpoint exact file/line root causes.
3. **Spec Writing**
   - Author a concise spec covering root causes, design decisions, acceptance criteria, Computer Use browser test cases, and usage metrics.
4. **Implementation**
   - Ship type-safe, modular changes across RAG/workflow/UI layers.
   - Ensure every user-facing feature emits privacy-safe operational metrics to [`usage-monitor.ts`](apps/web/src/lib/usage-monitor.ts) (`/api/telemetry/usage`).
   - Add regression tests under `apps/web/tests/` or `ml/single-cell-foundation-model/tests/`.
5. **Verification (Computer Use)**
   - Run the Next.js server locally and verify real multi-turn user journeys visually in a live browser (Computer Use):
     - `/chat`: starter prompts, multi-turn follow-ups vs. standalone new topics, `Verified` / `Sources` / `15-Agent Check` badges, and message actions.
     - `/dashboard`: confirm live **Usage Monitor** counters, latency, verification rate, and event stream reflect the browser test session.
6. **Code Review**
   - Run full automated gates:
     ```bash
     node --experimental-strip-types --test apps/web/tests/*.test.mjs
     npm run build
     python3 -m unittest discover -s ml/single-cell-foundation-model/tests -v
     ```
   - Audit `git diff` for biosecurity guardrails, citation accuracy, strict user isolation, and zero TypeScript/lint errors.
7. **Ship**
   - Create clean conventional commits and push / open PR to trigger `.github/workflows/parallel-ci.yml` and Vercel deployment.
8. **Monitor Usage of My Building**
   - Inspect `/api/telemetry/usage`, `/dashboard` (**Usage Monitor**), and GitHub Actions (`gh run list`) to verify post-ship request health, latency (`avg` / `p95`), citation verification rate, and user feedback signals.
