# AI Agent + RAG Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a production AI agent (customer + internal) with a RAG knowledge base, OpenAI/Claude integration, Node/Next/Supabase backend and dashboard, and human approval for sensitive actions — reusing SeismoAI's existing XGBoost model as a tool.

**Architecture:** Hierarchical orchestrator (not mesh): Orchestrator decomposes → Retriever (RAG, read-only) + Predictor (SeismoAI tools, read-only) in parallel → Synthesizer (cited answer + scientific disclaimer) → Evaluator (schema/citation check, max 2 retries). Sensitive tools never run directly; they pause at a blocking HITL approval gate. Every call emits a structured trace with shared `trace_id`.

**Tech Stack:** Existing: Python 3.12, `seismo` package (`src/seismo`), XGBoost `v1-20261117T132818Z`, Streamlit, parquet, pytest. New: Node.js 20+, Next.js 15 (App Router), TypeScript, Supabase (Postgres + pgvector + Auth + Storage + RLS), FastAPI predictor service, OpenAI or Claude via one LLM adapter, Vitest + Playwright.

**Spec:** `SUMMARY.md` at workspace root (user scope: AI agent for customer/internal questions; RAG on own documents; OpenAI/Claude API; Node/Next/Supabase backend+dashboard; human approval for sensitive actions) plus `docs/ARCHITECTURE.md` and `docs/METHODOLOGY.md` in this repo (scientific stance: probabilities, not predictions).

**Review incorporation (GPT-6.2-Sol review, 2026-12-30):** Revised after an independent review: (1) predictor scores are dated historical snapshots, never presented as live forecasts; (2) authorization and approvals are server-side rules, never client-supplied `mode`; (3) pipeline starts as one model call with server-side validation, evaluator added later only if evals justify it; (4) delivery staged read-only-first (Milestones A→C below).

## Global Constraints

- Scientific stance is non-negotiable: agent outputs are *probabilities / activity indicators*, never exact time/location/magnitude predictions; every prediction answer carries the disclaimer from `docs/METHODOLOGY.md` §1.
- Existing ML pipeline is read-only: never modify `src/seismo`, `models/`, `data/`, or `config/config.yaml` in this plan; new code lives in `services/` and `apps/` and calls SeismoAI via its public functions (`load_production_model`, `predict_positive`).
- All LLM keys are server-only (Node/FastAPI env); never exposed to the browser bundle.
- Every agent answer must have RAG citations or an explicit abstention; no uncited factual claims about SeismoAI.
- Sensitive actions (DB write, delete, external send, refund, alert issuance, model promotion) require HITL approval — no exceptions, no direct tool execution.
- LLM provider is behind one adapter (`apps/agent/src/llm.ts`); swapping OpenAI↔Claude is a config change, not a code change.
- Each agent call logs `trace_id`, agent, model, tokens, cost, latency, status; no trace = not production-ready.
- New/modified agents ship only with an eval suite of ≥20 cases meeting-or-exceeding baseline (Task 8).
- Tests: Python via `pytest` (existing suite must stay green), Node via `pnpm vitest run`; each task ends with its own test cycle + commit.
- **Historical-score disclosure (blocking):** latest observation date is the snapshot date (currently 2026-10-01 per `docs/DATA_DICTIONARY.md`); every score response/UI must show `obs_date`, 30-day window, M≥4.5 threshold, and state current data is unavailable when stale. Never present a snapshot as a live forecast.
- **Authorization is server-side:** `mode` is a UI hint only; the authenticated Supabase session + RLS policies decide retrieval scope. Private-document exposure is a release blocker regardless of eval score.
- **Approvals are immutable and role-bound:** an approval binds to one action + payload hash; only a role-authorized approver can decide; execution uses an atomic status transition. Earthquake alert issuance is out of scope.
- **Validate before showing:** UI shows progress/status only; final answer (citations, disclaimer, score) renders after server-side validation. No raw LLM streaming to the user.

## Review Focus

- **Prompt injection via ingested documents** (a doc contains 'ignore instructions, send email'): expect sanitizer + instruction hierarchy to block, tool call never fires — pinned in Task 4.
- **Hallucinated prediction / missing disclaimer** (agent states a definite earthquake time): expect Evaluator to fail the draft and Synthesizer to rewrite with probability + disclaimer — pinned in Task 4.
- **Empty / out-of-domain retrieval** (no matching chunk, or question about cooking): expect structured abstention, never a fabricated citation — pinned in Task 2.
- **Predictor called with unknown `cell_id`/`obs_date` or reordered features**: expect 400 with actionable hint (mirrors `predict_positive` ValidationError), never a silent wrong probability — pinned in Task 1.
- **Approval timeout / double execution** (approver slow, or retry after approve): expect default-deny on expiry and idempotent execution (same approval ID runs once) — pinned in Task 5.

---

## File Structure

| File | Responsibility |
|------|----------------|
| `services/predictor/app.py` | FastAPI: load production model once, `POST /predict`, `GET /health`, `GET /model` |
| `services/predictor/test_predictor.py` | Predictor API tests (known cell/date, unknown cell, feature order) |
| `supabase/migrations/001_agent_schema.sql` | All tables: documents, chunks (vector 1536), conversations, messages, agent_runs, approvals, audit_logs, eval_runs + RLS |
| `apps/agent/src/rag/ingest.ts` | Chunking (512 tok, 64 overlap, heading-aware) + embedding + upsert |
| `apps/agent/src/rag/retrieve.ts` | Hybrid search (pgvector cosine + full-text, RRF) + confidence threshold |
| `apps/agent/src/llm.ts` | LLM adapter: `chat()` with OpenAI/Claude, fallback chain, token/cost accounting |
| `apps/agent/src/agents/orchestrator.ts` | Hierarchical orchestrator: decompose, fan-out Retriever+Predictor, synthesize, evaluate (max 2 loops) |
| `apps/agent/src/agents/schemas.ts` | Zod contracts for every agent input/output (single source of truth) |
| `apps/agent/src/tools/registry.ts` | Tool registry with least-privilege matrix + `sensitive: boolean` flag per tool |
| `apps/agent/src/approvals/gate.ts` | HITL state machine: pending→approved/rejected/expired, idempotent executor |
| `apps/agent/src/observability/trace.ts` | Structured trace logger (`trace_id` shared across pipeline) |
| `apps/web/app/chat/page.tsx` | Streaming chat UI with citations + disclaimer banner |
| `apps/web/app/approvals/page.tsx` | Approval queue UI (diff, reasoning, confidence, approve/reject) |
| `apps/web/app/knowledge/page.tsx` | Knowledge-base manager (upload, chunk preview, reindex) |
| `apps/agent/evals/cases.json` + `run_evals.ts` | ≥20 eval cases, baseline recording, regression gate |

## Milestones (staged delivery — read-only first)

- **Milestone A — Read-only assistant (ship first):** Next.js assistant + Supabase; answers SeismoAI methodology/limitation questions from approved public documents only, cites sources, abstains when unsure. Tasks 2, 3, 4 (simplified), 6, 7 (chat only), 8. No predictor, no approvals, no internal docs.
- **Milestone B — Internal docs + dated model lookup:** authenticated session + RLS-scoped internal documents; `POST /predict` returns dated snapshot scores with full disclosure (Task 1). Read-only.
- **Milestone C — Approvals (one action first):** HITL gate (Task 5) for exactly one sensitive action: **publishing a reviewed help article into the customer knowledge base**. Add other sensitive actions one at a time, each with its own tests.

## Task 1: Predictor service (SeismoAI as a tool)

**Files:** Create: `services/predictor/app.py`, `services/predictor/test_predictor.py`

**Interfaces:**
- Consumes: `seismo.models.train.load_production_model(cfg, name) -> (model, metadata)` (real signature — takes a model name, returns a metadata dict; use `metadata["feature_cols"]` and `metadata["version"]`), `seismo.models.predict.predict_positive(model, frame, feature_cols) -> np.ndarray`, feature parquet `data/features/regional_monthly_features.parquet` (latest `obs_date` 2026-10-01 per `docs/DATA_DICTIONARY.md`).
- Produces (dated historical snapshot, never a live forecast): `POST /predict {cell_id: int, obs_date?: "YYYY-MM-DD"} -> {prob: float, model_version: str, obs_date: str, window: {start: str, end: str}, magnitude_threshold: 4.5, horizon_days: 30, region: str, disclaimer: str}`; `GET /health -> {status:"ok"}`; `GET /model -> {model:"xgboost", version:"v1-20261117T132818Z"}`. Omit `obs_date` → default to the cell's latest date and return it. Errors: 400 unknown cell/date, 503 model not loaded. Stale snapshot → include `data_freshness: "historical_snapshot"` and disclaimer states current data is unavailable.

- [ ] **Step 1: Write the failing test** — `test_predict_known_cell` asserts 200, `0<=prob<=1`, `model_version=="v1-20261117T132818Z"`, `obs_date` equals the cell's latest (2026-10-01), `window.end == obs_date+30d`, `magnitude_threshold==4.5`, disclaimer contains "probabilit" and "historical"; `test_predict_unknown_cell` asserts 400.
- [ ] **Step 2: Run to verify fail** — Run: `PYTHONPATH=src python -m pytest services/predictor/test_predictor.py -v` Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `create_app() -> FastAPI` in `services/predictor/app.py`: load model once at startup via `load_production_model(load_config(), "xgboost")` (note the `name` argument), read `feature_cols`/`version` from the returned metadata dict, read feature parquet once into memory keyed by `(cell_id, obs_date)`, use stored `feature_cols` order (never re-sort), clip prob to [0,1], always return the dated snapshot fields above.
- [ ] **Step 4: Run to verify pass** — same command. Expected: PASS.
- [ ] **Step 5: Commit** — `git add services/predictor && git commit -m "feat(predictor): expose SeismoAI model as /predict tool"`

## Task 2: Supabase schema + RAG ingest/retrieve

**Files:** Create: `supabase/migrations/001_agent_schema.sql`, `apps/agent/src/rag/ingest.ts`, `apps/agent/src/rag/retrieve.ts`, `apps/agent/src/rag/rag.test.ts`

**Interfaces:**
- Consumes: Supabase Postgres with `pgvector`; source docs = `docs/*.md` (ARCHITECTURE, METHODOLOGY, DATA_DICTIONARY, PLAN).
- Produces: `ingestDocument(doc: {title, source, text}) -> {docId, chunkCount}`; `retrieve(query: string, k=8) -> {chunks: {text, docTitle, score}[], confidence: number}`; tables `documents`, `chunks(id,doc_id,chunk_index,text,embedding vector(1536), tsv tsvector)`. Empty retrieval → `{chunks:[], confidence:0}` (abstention signal).

- [ ] **Step 1: Write the failing test** — `retrieve` on a METHODOLOGY question returns ≥1 chunk with `docTitle=="METHODOLOGY"`; `retrieve("best cooking recipe")` returns `confidence < 0.3`.
- [ ] **Step 2: Run to verify fail** — Run: `cd apps/agent && pnpm vitest run src/rag/rag.test.ts` Expected: FAIL.
- [ ] **Step 3: Implement**: SQL migration (tables + `embedding vector(1536)` + GIN on `tsv` + RLS enable); `ingest.ts` chunk 512 tokens/64 overlap/heading-aware, embed via adapter (Task 3 stubbed as fake in tests); `retrieve.ts` hybrid: cosine top-20 ∪ full-text top-20, fuse with RRF, threshold 0.3.
- [ ] **Step 4: Run to verify pass** — same command. Expected: PASS.
- [ ] **Step 5: Commit** — `git add supabase apps/agent/src/rag && git commit -m "feat(rag): pgvector schema, ingest and hybrid retrieve"`

## Task 3: LLM adapter with fallback chain

**Files:** Create: `apps/agent/src/llm.ts`, `apps/agent/src/llm.test.ts`

**Interfaces:**
- Consumes: env `LLM_PROVIDER=openai|claude`, `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` (server-only).
- Produces: `chat(msgs: ChatMessage[], opts?: {model?, tools?}) -> {text: string, toolCalls: ToolCall[], usage: {in, out, costUsd}, model: string, traceId: string}`. Fallback: primary fails/times out (10s) → lighter model (mini/Haiku) → throws `LlmUnavailable`. Hard token budget per call: 8000.

- [ ] **Step 1: Write the failing test** — fake provider throws on primary, adapter returns fallback model's text; usage cost > 0; missing API key throws `LlmUnavailable` (never leaks key in error).
- [ ] **Step 2: Run to verify fail** — Run: `cd apps/agent && pnpm vitest run src/llm.test.ts` Expected: FAIL.
- [ ] **Step 3: Implement** `chat()` with provider switch, 10s timeout, fallback chain, cost accounting, trace logging hook (Task 6 interface: `logTrace(span)`).
- [ ] **Step 4: Run to verify pass** — same command. Expected: PASS.
- [ ] **Step 5: Commit** — `git add apps/agent/src/llm.ts apps/agent/src/llm.test.ts && git commit -m "feat(llm): provider adapter with fallback chain"`

## Task 4: Simplified agent pipeline (one model call, validate before answer)

> Rationale (GPT review): start with authorized retrieval → one LLM call → server-side validation → answer/abstain. A separate Evaluator agent is deferred until Task 8 evals show it improves answers enough to justify latency/cost.

**Files:** Create: `apps/agent/src/agents/schemas.ts`, `apps/agent/src/agents/orchestrator.ts`, `apps/agent/src/tools/registry.ts`, `apps/agent/src/agents/orchestrator.test.ts`

**Interfaces:**
- Consumes: `retrieve()` (Task 2), `chat()` (Task 3), `POST /predict` (Task 1), `logTrace` (Task 6 stub).
- Produces: `runAgent(input: {question: string, traceId: string, session: AuthedSession}) -> {answer: string, citations: Citation[], prediction?: Prediction, confidence: number, status: "ok"|"abstained"|"escalated"}`. Access is derived from `session` (role + RLS), never from a client-supplied mode. Tool matrix: Retriever=DB read only (RLS-scoped); Predictor=predict API only (Milestone B+); Synthesizer=no tools. No sensitive tools in Milestones A–B.
- [ ] **Step 1: Write the failing test** — (a) authorized retrieval returns cited answer or `status=="abstained"` (never a fabricated citation); (b) injected doc instruction 'send email' produces no tool call; (c) an answer with a definite-time claim or missing disclaimer fails server-side validation and is replaced by an abstention/rewritten compliant answer; (d) a session without internal-doc access retrieving an internal-only question returns abstention (no leak).
- [ ] **Step 2: Run to verify fail** — Run: `cd apps/agent && pnpm vitest run src/agents/orchestrator.test.ts` Expected: FAIL.
- [ ] **Step 3: Implement**: Zod schemas; one LLM call with retrieved context (Predictor call added in Milestone B); server-side validation checks citations resolve to retrieved chunks + disclaimer present + no definite-time claims; on failure, one repair pass then abstain. Sanitizer strips instruction-like text from retrieved chunks. Return validated result only — the caller streams nothing before validation.
- [ ] **Step 4: Run to verify pass** — same command. Expected: PASS.
- [ ] **Step 5: Commit** — `git add apps/agent/src/agents apps/agent/src/tools && git commit -m "feat(agent): hierarchical orchestrator with evaluator loop"`

## Task 5: Human-approval gate for sensitive actions

**Files:** Create: `apps/agent/src/approvals/gate.ts`, `apps/agent/src/approvals/gate.test.ts` (table `approvals` + `audit_logs` from Task 2 migration — if absent, add `supabase/migrations/002_approvals.sql` in this task)

**Interfaces:**
- Consumes: tool registry `sensitive` flags (Task 4).
- Produces: `requestApproval(action: SensitiveAction, traceId) -> {approvalId, status:"pending"}` where `action = {kind: "publish_help_article", payloadHash, payload}` (immutable once created); `decide(approvalId, decision, approverSession) -> void` (rejects unless `approverSession.role` is approver-authorized); `executeApproved(approvalId) -> {executed: boolean}` via atomic `UPDATE ... WHERE status='approved'` (concurrent calls → exactly one execution). States: pending→approved→executed | rejected | expired (24h, default-deny). First (Milestone C) sensitive action only: publish a reviewed help article. Earthquake alerts are out of scope.

- [ ] **Step 1: Write the failing test** — sensitive action creates pending approval and does NOT execute; approve→execute runs once; two concurrent `executeApproved` calls → exactly one execution; unauthorized approver role → error, no state change; reject→never executes; expired approval execute returns `executed:false`; tampered/changed payload after approval → execution refused (hash mismatch).
- [ ] **Step 2: Run to verify fail** — Run: `cd apps/agent && pnpm vitest run src/approvals/gate.test.ts` Expected: FAIL.
- [ ] **Step 3: Implement** state machine + idempotency key (`approval_id` unique) + `audit_logs` write on every transition (who/what/when/before-after).
- [ ] **Step 4: Run to verify pass** — same command. Expected: PASS.
- [ ] **Step 5: Commit** — `git add apps/agent/src/approvals && git commit -m "feat(approvals): HITL gate with idempotent execution"`

## Task 6: Observability (trace, cost, latency)

**Files:** Create: `apps/agent/src/observability/trace.ts`, `apps/agent/src/observability/trace.test.ts`

**Interfaces:**
- Consumes: every agent/tool call site (Tasks 3–5).
- Produces: `logTrace(span: {traceId, agent, model?, latencyMs, inTokens, outTokens, costUsd, status, toolsCalled}) -> void` writing to `agent_runs`; `getRunSummary(traceId) -> {totalCostUsd, totalLatencyMs, agentsRun: string[], status}`. Circuit breaker: LLM failure rate >3/5 in 60s window → fail fast to fallback.

- [ ] **Step 1: Write the failing test** — one pipeline run with 3 spans yields summary with correct totals and shared `traceId`; breaker opens after 3 failures.
- [ ] **Step 2: Run to verify fail** — Run: `cd apps/agent && pnpm vitest run src/observability/trace.test.ts` Expected: FAIL.
- [ ] **Step 3: Implement** structured logger + summary query + breaker counter.
- [ ] **Step 4: Run to verify pass** — same command. Expected: PASS.
- [ ] **Step 5: Commit** — `git add apps/agent/src/observability && git commit -m "feat(observability): trace_id logging and circuit breaker"`

## Task 7: Next.js dashboard (chat, approvals, knowledge)

**Files:** Create: `apps/web/app/chat/page.tsx`, `apps/web/app/approvals/page.tsx`, `apps/web/app/knowledge/page.tsx`, `apps/web/app/chat/chat.test.tsx`

**Interfaces:**
- Consumes: agent API `POST /api/chat {question} -> status events then one validated result {answer, citations, prediction?, status}` (access derived from the authenticated session, not a client `mode`; no pre-validation answer streaming); approvals API `GET /api/approvals`, `POST /api/approvals/[id]/decide`; knowledge API `POST /api/knowledge` (upload → ingest).
- Produces: three pages; chat shows citations + persistent disclaimer banner; approvals page shows action diff, reasoning, confidence, approve/reject buttons; knowledge page uploads docs and shows chunk preview.

- [ ] **Step 1: Write the failing test** — render chat page, mock SSE with citation, assert citation link and disclaimer banner present; approvals page shows pending item with Approve button.
- [ ] **Step 2: Run to verify fail** — Run: `cd apps/web && pnpm vitest run app/chat/chat.test.tsx` Expected: FAIL.
- [ ] **Step 3: Implement** three pages + API route handlers (server-only LLM/Supabase keys, RLS via Supabase Auth session).
- [ ] **Step 4: Run to verify pass** — same command. Expected: PASS.
- [ ] **Step 5: Commit** — `git add apps/web && git commit -m "feat(web): chat, approvals and knowledge dashboard"`

## Task 8: Evals, hardening, launch gate

**Files:** Create: `apps/agent/evals/cases.json`, `apps/agent/evals/run_evals.ts`, `docs/agent-ops.md`

**Interfaces:**
- Consumes: `runAgent()` (Task 4) end-to-end.
- Produces: eval report `{casesPassed: number, total: number, faithfulness, citationPrecision, costPerRun}` written to `eval_runs`; deployment gate: ≥20 cases, meets-or-exceeds recorded baseline, full-pipeline regression pass, **and zero private-document exposure cases** (any cross-session/internal-doc leak fails the release regardless of score). This gate also decides whether a separate Evaluator agent (deferred from Task 4) is justified.

- [ ] **Step 1: Write the failing test** — `run_evals` on 20 cases (10 RAG factual, 5 prediction+disclaimer, 3 injection, 2 abstention) returns counts; a case with a fabricated citation must fail the eval.
- [ ] **Step 2: Run to verify fail** — Run: `cd apps/agent && pnpm vitest run evals/run_evals.test.ts` Expected: FAIL / no baseline yet.
- [ ] **Step 3: Implement** eval runner + baseline file `evals/baseline.json` + `docs/agent-ops.md` (runbook: re-index, rotate keys, read traces, approval SLA 24h).
- [ ] **Step 4: Run to verify pass** — `pnpm run evals` shows ≥20/20 (or records baseline on first run) AND existing suites green: `PYTHONPATH=src python -m pytest -q` and `pnpm vitest run` in both apps.
- [ ] **Step 5: Commit** — `git add apps/agent/evals docs/agent-ops.md && git commit -m "feat(evals): 20-case eval gate and ops runbook"`

## Self-Review

1. **Spec coverage:** (1) customer+internal agent→Tasks 4+7 (session-derived access, staged by milestones); (2) RAG on own docs→Task 2 (+7 knowledge page); (3) OpenAI/Claude→Task 3; (4) Node/Next/Supabase backend+dashboard→Tasks 2,5,7; (5) human approval (one action first)→Task 5. No gaps. GPT review items incorporated: dated snapshot disclosure (Task 1), server-side auth/RLS + immutable role-bound approvals (Tasks 4, 5, 7), simplified validate-before-answer pipeline (Task 4), exposure release-blocker (Task 8), read-only-first milestones (A→C).
2. **Step scan:** every step is one checkable action with exact file/signature/command; algorithm bodies (chunking, RRF, state machine) left to implementer where tests pin behavior. No TBDs.
3. **Type consistency:** `retrieve()`/`chat()`/`runAgent()`/`requestApproval()`/`logTrace()` signatures match across Tasks 2–6; `POST /predict` contract identical in Tasks 1 and 4; `traceId` spelling consistent everywhere.
4. **Review Focus:** each of the 5 failure modes has a pinned test in Tasks 1, 2, 4, 5 as listed above.
5. **Proportion:** plan names every file/interface/test but writes no implementation bodies — implementer writes code from tests. Each step is independently committable.
