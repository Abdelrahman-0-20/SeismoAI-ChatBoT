# Milestone A — Read-only SeismoAI Assistant

Read-only assistant over approved public documents. No predictor, no approvals, no internal docs (Milestone B/C).

## Run

```
cd apps/agent && npm install --cache ../../.npm-cache && npm test && npm run evals
cd ../web && npm install --cache ../../.npm-cache && npm run dev  # http://localhost:3000/chat
```

Services (all from workspace root):
```
# Terminal 1 — dated predictor (port 8000)
python services/predictor/app.py
# Terminal 2 — chat app (port 3000)
node apps/web/server.mjs
```

Two provider options, selectable in the chat UI (or `LLM_PROVIDER` env):
- **Local Ollama (offline, no key):** start Ollama (`ollama serve`), select it in the UI. Default model is `llama3:latest`; override with `OLLAMA_MODEL`. Citations are server-assigned from retrieved sources (the model drafts plain-language summaries, ≤80 words, with one repair retry on format).
- **Cloud (OpenAI / Claude):** set `LLM_PROVIDER=openai|claude` + `OPENAI_API_KEY`/`ANTHROPIC_API_KEY` (server-only).
Without either, answers degrade to cited excerpts (never 'unavailable'). Ask '…for cell 2021?' to see a dated snapshot score.

## Persistence (Supabase-ready, restart-proof locally)
Approvals + published docs persist to `data/approvals.json` / `data/published-docs.json` across restarts (verified: publish → restart → still answerable). Production: apply `supabase/migrations/001_agent_schema.sql` (documents, chunks/pgvector, approvals, audit_logs + RLS), then set `SUPABASE_URL` + `SUPABASE_SERVICE_KEY` (server-only); the Supabase retriever/store adapters in `apps/agent/src/supabase/` activate then. Without env, the durable local store is used and logged.

## Milestone C — human approvals (one action: publish help article)
Scroll to 'Staff: propose a help article' → Propose (staff) → Approve/Reject (approver) → Publish (staff). Published articles become searchable in chat with citations. Gate rules: immutable payload+hash, approver-only decisions, atomic idempotent publish, 24h expiry default-deny. DEMO roles only — production uses Supabase Auth + RLS.

Tests: agent core 14 tests (`node test/run-all.ts`), web render 3 tests, evals 20/20 (`evals/results.json`).

See `docs/superpowers/plans/2026-12-30-ai-agent-rag.md` (Milestones A→C).
