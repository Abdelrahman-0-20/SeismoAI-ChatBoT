# AI Agent Product — Plan & Summary

> Repo in scope: https://github.com/Abdelrahman-0-20/earthquake-prediction-model
> Status of repo inspection (2026-12-30): This session's workspace `earthquake-prediction-model/` is **empty (0 files)**,
> and direct GitHub access from this sandbox is blocked (TLS `SEC_E_NO_CREDENTIALS`, `web_fetch` provider error).
> Web search did not surface this exact repo. **No files are claimed to have been seen.**
> To audit the repo, clone it locally: `git clone https://github.com/Abdelrahman-0-20/earthquake-prediction-model.git`
> then re-run the inspection. The plan below is built from the stated scope and treats that repo as an existing ML asset.

## 1. Summary (one paragraph)

We will build one engineer-owned AI product: a customer + internal AI agent backed by a
Retrieval-Augmented Generation (RAG) knowledge base over our own documents, wired to OpenAI or Claude,
with a Node.js / Next.js / Supabase (PostgreSQL + pgvector) backend and dashboard, and a human-approval
gate for every sensitive action. One full-stack AI engineer owns it end-to-end (backend → interface),
as requested. The existing earthquake-prediction-model is integrated as a callable tool / data source,
not rewritten, so the agent can answer questions *and* explain model outputs with citations.

## 2. Scope mapped to deliverables

| # | Requested scope | Deliverable |
|---|----------------|-------------|
| 1 | AI agent for customer + internal questions | Chat agent (web + dashboard widget) with two modes: `customer` (public, scoped to approved docs) and `internal` (authenticated, more tools) |
| 2 | RAG knowledge base on our own documents | Ingestion pipeline: upload → parse → chunk → embed → pgvector index; hybrid search (vector + full-text) + rerank; source citations on every answer |
| 3 | OpenAI or Claude API in the web app | Server-side LLM adapter (`OpenAI | Claude` behind one interface), streaming responses, tool/function calling, prompt + model versioning, cost/latency logging |
| 4 | Backend + dashboard with Node.js, Next.js, Supabase/PostgreSQL | Next.js App Router UI, Node API routes/services, Supabase Auth, Postgres, Storage, Row-Level Security (RLS) |
| 5 | Human approval for sensitive actions | Approval queue: agent proposes → human approves/rejects → only then executed; full audit trail |

## 3. Architecture

```
User / Staff ──▶ Next.js dashboard + chat widget (streaming UI)
                       │
                 Node.js API (server-only LLM keys, auth, RLS)
        ┌──────────────┼────────────────┐
        ▼              ▼                ▼
   LLM adapter    RAG service      Tool executor
 (OpenAI/Claude)  (pgvector)     (incl. earthquake model API)
        │              │                │
        └──────────────┼────────────────┘
                       ▼
       Supabase: Postgres (chat, docs, chunks, approvals, audit)
                 + Auth + Storage (original uploads)
                       │
              Human approval gate ──▶ sensitive tools only after approval
```

### 3.1 RAG knowledge base
- **Sources:** PDF, DOCX, Markdown, web pages, help-center articles (start: PDF/MD/HTML).
- **Pipeline:** extraction → cleaning → chunking (300–800 tokens, overlap 50–100, split on headings) → embeddings (`text-embedding-3-small/large` or Voyage) → `documents`, `chunks` tables in Postgres with `pgvector`.
- **Retrieval:** hybrid = cosine similarity (pgvector) + Postgres full-text search (tsvector), fused with Reciprocal Rank Fusion, optional reranker (Cohere / LLM rerank on top-k).
- **Answering:** system prompt forces citations `[doc, page/chunk]`, abstains when retrieval confidence is low, no answer without sources.
- **Quality:** golden eval set (50–100 Q&A pairs from real docs), weekly eval run (faithfulness, answer-relevance, citation precision), chunk-size tuning driven by eval score — not gut feel.

### 3.2 LLM integration (OpenAI or Claude)
- One adapter interface so we can switch/stop-loss between providers without rewriting the app.
- Default: GPT-4o-mini / Claude Haiku for casual chat (cheap, fast); GPT-4o / Claude Sonnet for complex/tools (quality). Route by task.
- Streaming (SSE), structured outputs for tool calls, token/cost tracking per conversation, per-tenant rate + budget limits.
- Guardrails: prompt-injection filtering on ingested docs, PII redaction before LLM call, max-context truncation, output validation.

### 3.3 Backend & dashboard (Node / Next / Supabase)
- **Next.js (App Router):** public chat, internal agent console, knowledge-base manager, approval queue, analytics/evals pages.
- **Node.js services:** `ingest`, `retrieve`, `agent`, `tools`, `approvals` — separate modules, one deployable API at first, split later if load demands.
- **Supabase:** Auth (email + SSO-ready), Postgres + pgvector, Storage for uploads, RLS policies per tenant/role, Realtime for chat/approvals.
- **Data model (core tables):** `tenants`, `users`, `documents`, `chunks` (embedding vector), `conversations`, `messages`, `agent_runs`, `tool_calls`, `approvals`, `audit_logs`, `eval_sets`, `eval_runs`.

### 3.4 Human approval for sensitive actions
**Sensitive =** any DB write, delete, external email/API call, payment/refund, permission change, or earthquake-model alert issuance.
- Agent never executes these directly. It creates an `approvals` row (`pending`, diff of proposed action, risk level, requester).
- Approver (role-based) sees before/after diff, context, and RAG sources; can Approve / Reject / Edit-and-approve.
- Only on approval does the tool executor run, writing to `audit_logs` (who, what, when, before/after). Pending items expire/escalate after N hours.
- Customer-facing chat has **zero** sensitive tools; internal agent has them behind the gate.

### 3.5 Reusing the earthquake-prediction-model repo
1. Audit the cloned repo (data, model type, accuracy, license, runtime).
2. Wrap it as a versioned API (`POST /predict`, health check) — Python/FastAPI if it is Python, deployed separately from Node.
3. Register it as an agent tool: agent can call it, then explain the result using RAG over our seismology docs, with uncertainty + citations.
4. Never present model output as a guarantee: always show confidence, data vintage, and `needs human review` for alert-type actions (approval gate).

## 4. Build plan (one full-stack AI engineer, backend → interface)

| Phase | Weeks | Result | Exit criteria |
|-------|-------|--------|---------------|
| 0 — Discovery & audit | 1–2 | Clone/audit earthquake repo; inventory docs; pick OpenAI vs Claude via 20-question benchmark | Doc inventory + provider decision recorded |
| 1 — RAG MVP | 3–6 | Ingest → pgvector → cited chat answers | Eval set ≥80% faithfulness; citations on every answer |
| 2 — Agent + tools + dashboard | 7–10 | Tool calling, chat widget, KB manager, auth/RLS | Customer + internal modes live in staging |
| 3 — Approval gate + hardening | 11–13 | Approval queue, audit log, guardrails, rate/cost limits | Sensitive action cannot run without approval (tested) |
| 4 — Launch & iterate | 14+ | Prod deploy, monitoring, weekly evals | SLOs: p95 first-token <2s, cost/conversation tracked |

**Staffing:** 1 full-stack AI engineer owns all phases. Optional: 10–20% time from a senior reviewer for security + RAG-eval reviews.

## 5. Risks & mitigations
- **Hallucination / wrong answers** → citations mandatory, abstain-on-low-confidence, eval set, human review for sensitive topics.
- **Data leakage between tenants** → RLS on every table, tenant-scoped embeddings, server-only keys, PII redaction.
- **Prompt injection via uploaded docs** → treat docs as untrusted, instruction hierarchy, tool allow-list.
- **Cost blow-up** → model routing (mini/Haiku default), caching, per-tenant budgets, token logging.
- **Stale knowledge** → re-index on upload/update, versioned chunks, freshness field shown in UI.
- **Model over-claim (earthquake)** → uncertainty display + approval gate for any alert; never auto-send alerts.

## 6. Decisions needed from you
1. **LLM provider:** OpenAI, Claude, or both-behind-adapter? (Recommended: adapter with Claude Sonnet + OpenAI mini, decide by benchmark in Phase 0.)
2. **Documents:** which document sets feed the RAG (help center, PDFs, internal wiki)? Rough volume?
3. **Sensitive actions list:** what must require approval in your product (emails, deletes, refunds, alerts…)?
4. **Tenancy:** single-tenant internal-only, or multi-tenant customer product?
5. **Repo access:** clone `earthquake-prediction-model` into this workspace so I can audit its actual files — network here is blocked.

## 7. Next step
Clone the repo locally, then I will: (a) audit its real files, (b) scaffold the Next.js + Supabase schema,
(c) build the RAG ingest + cited-chat MVP. No code is written until decisions 1–5 above are answered.
