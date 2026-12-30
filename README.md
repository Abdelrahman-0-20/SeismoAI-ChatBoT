# SeismoAI-ChatBoT

Production AI assistant for SeismoAI — customer + internal questions, RAG knowledge base, human approvals, and a dated earthquake-probability lookups from the existing XGBoost model.

## What it does
- **Chat assistant** (“The Bridge” UI): answers from approved public documents with citations; abstains when unsure; greets and explains capabilities
- **RAG** over `docs/` (METHODOLOGY, ARCHITECTURE, DATA_DICTIONARY) + published help articles
- **Predictor tool**: dated snapshot scores (`POST /predict`, prob + obs_date + 30-day window + M≥4.5 threshold) — historical indicator, never a live forecast
- **Human approvals**: staff propose help articles → approver reviews → publish (immutable, role-bound, idempotent, 24h expiry)
- **Providers**: Local Ollama (offline) or Cloud OpenAI/Claude, selectable in the UI; extractive fallback when all fail
- **Persistence**: durable local store today (survives restarts); Supabase adapters + SQL migration (`supabase/migrations/001_agent_schema.sql`) for production

## Live app (deployed)
- **Live:** https://seismoai-chatbot-bv5zfjgltpy9atz85qjh3r.streamlit.app/ — auto-redeploys on push to this repo.
- Runs in **demo mode**: bundled top-20-cell subset + climatology scoring + demo docs (`apps/web/demo_features.csv`, `apps/web/demo_docs/`), clearly labeled. For the production XGBoost model, deploy `streamlit_chatbot.py` from the SeismoAI repo.

## Deploy on Streamlit (live URL)

The chatbot app `streamlit_chatbot.py` is pushed to the SeismoAI repo (`Abdelrahman-0-20/earthquake-prediction-model`, main) which ships its `data/` + `models/`, so the cloud app loads the production model with no extra upload. Steps: streamlit.io → New App → repo `Abdelrahman-0-20/earthquake-prediction-model` → main file `streamlit_chatbot.py` → Python 3.12 → Deploy. Live URL looks like `https://earthquake-prediction-model-<suffix>.streamlit.app`. Streamlit Cloud has no deploy API, so these clicks need you; everything is AppTest-verified (0 exceptions).

Run `streamlit run streamlit_app.py`. It reuses the SeismoAI pipeline + production model next to this repo (set `SEISMO_ROOT` to the SeismoAI checkout if needed) for offline extractive Q&A with citations and dated snapshot scores. For the full generative Bridge with approvals, use `node apps/web/server.mjs` instead.

## Run

```
# Terminal 1 — predictor (port 8000). Needs the SeismoAI codebase + data next to this repo (SEISMO_ROOT).
python services/predictor/app.py
# Terminal 2 — chat app (port 3000)
node apps/web/server.mjs
# then open http://localhost:3000/chat
```

LLM: pick **Local Ollama** (needs `ollama serve`, model `llama3:latest`) or **Cloud** (`OPENAI_API_KEY` / `ANTHROPIC_API_KEY`, server env only).

## Tests

```
cd apps/agent && node test/run-all.ts   # 28 tests
node evals/run-evals.ts                  # 20/20, exposureBlocker=false
cd ../web && node test/run-all.ts       # 3 render tests
python -m pytest services/predictor/test_predictor.py -q  # 4 predictor tests
```

## Screenshots

![Bridge home with copilot, forecast card, radar and logs](docs/screenshots/bridge-home.png)

More captures can be dropped into `docs/screenshots/` (same folder) and linked here.
- Full implementation plan: `docs/superpowers/plans/2026-12-30-ai-agent-rag.md` (Milestones A→C)
- Design brief (space theme, emotions, RTL): `design and prompt/`
- Scientific stance: probabilities, not predictions. Earthquake alerts are out of scope.
