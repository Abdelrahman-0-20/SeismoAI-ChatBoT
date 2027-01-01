# SeismoAI-ChatBot

![live](https://img.shields.io/badge/live-Streamlit%20Cloud-6E5ACD) ![tests](https://img.shields.io/badge/agent%20tests-28%2F28-brightgreen) ![evals](https://img.shields.io/badge/evals-20%2F20-brightgreen) ![license](https://img.shields.io/badge/license-MIT-blue)

Production AI assistant for SeismoAI â€” answers customer + internal questions from **your own documents**, with **citations**, **human approvals**, and **dated earthquake-probability lookups** from the real XGBoost model. It never predicts exact time, place, or size of a quake. ðŸ›°ï¸

> **Live demo (Bridge UI):** https://seismoai-chatbot-bv5zfjgltpy9atz85qjh3r.streamlit.app/

## âœ¨ Why build it this way?

| Question every chatbot must answer | This repo's answer |
|---|---|
| How does it know *your* business? | **RAG** over `docs/` + approved help articles â€” not pretraining |
| How does it act on the world? | **Tool calling** â€” predictor + approvals, server-side auth, model never holds permissions |
| Why should I trust it? | **Citations + abstention** â€” says "I don't know" instead of inventing |
| What if the model is down? | **Fallback chain** â€” primary â†’ lighter â†’ cited extractive answer â†’ abstain |
| Who approves sensitive actions? | **Human gate** â€” immutable payloads, role-bound approvers, 24h expiry |

```mermaid
flowchart LR
  U[User] --> UI[Bridge chat UI]
  UI --> API[Node API Â· auth Â· sessions]
  API --> ORCH[Orchestrator: retrieve + tools]
  ORCH --> RAG[(Knowledge base<br/>docs Â· vectors)]
  ORCH --> LLM[(LLM<br/>Ollama / OpenAI / Claude)]
  ORCH --> TOOL[Predictor tool<br/>dated snapshot scores]
  ORCH --> GATE[Approval gate<br/>propose â†’ approve â†’ publish]
  GATE --> RAG
  ORCH --> U
```

## ðŸš€ Quick start

```bash
# Terminal 1 â€” predictor service (port 8000). Needs the SeismoAI checkout (SEISMO_ROOT) with data/ + models/.
python services/predictor/app.py
# Terminal 2 â€” chat app (port 3000)
node apps/web/server.mjs
# â†’ open http://localhost:3000/chat
```

| Need | Where it goes |
|---|---|
| Local model (offline, free) | Ollama running, model `qwen3.5:4b` (default) â€” pick it in the UI dropdown |
| Cloud model | `LLM_PROVIDER=openai|claude` + `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` (server env only) |
| Production persistence | Apply `supabase/migrations/001_agent_schema.sql`, set `SUPABASE_URL` + `SUPABASE_SERVICE_KEY` |

## ðŸ¦ What's inside

```
apps/agent      RAG Â· LLM adapter Â· pipeline Â· approvals Â· traces      (28 tests)
apps/web        Bridge chat UI Â· /api/chat Â· approvals API Â· /api/nearby
services/       Dated XGBoost predictor service                        (4 tests)
supabase/       pgvector schema + RLS + audit log
docs/           Implementation plan Â· screenshots
streamlit_app.py  Streamlit Cloud deployment (demo mode fallback built in)
```

## âœ Verified

| Suite | Result |
|---|---|
| Agent tests | **28/28 pass** |
| Eval suite (20 cases, incl. leak + injection) | **20/20**, exposure blocker = false |
| Predictor tests | **4/4 pass** |
| Streamlit app | AppTest: **0 exceptions** |
| Live app health | `{"status":"ok"}` |

<details><summary><b>Demo vs production (honesty corner)</b></summary>

> The Streamlit Cloud deployment runs in **demo mode** (top-20 cells, climatology scoring, clearly labeled) because the 90MB artifacts travel with the SeismoAI repo, not this one. Deploy `streamlit_chatbot.py` from that repo for the production XGBoost model. The Node server + predictor together give the full experience locally.
</details>

## ðŸ’ Rules this project never breaks

- Probabilities are **dated snapshots**, never live forecasts; low probability â‰  safe
- Earthquake **alerts are out of scope**; shaking reports get **Drop, Cover, Hold** first
- Keys stay on the **server**; the model never decides its own permissions
- Internal docs are **invisible to public sessions** (tested, release-blocking)

## ðŸš Docs

- Full implementation plan: `docs/superpowers/plans/2026-12-30-ai-agent-rag.md` (Milestones A â†’ C)
- One-page summary: `SUMMARY.md`

MIT licensed.
