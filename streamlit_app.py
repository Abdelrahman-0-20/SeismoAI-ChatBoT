"""SeismoAI ChatBot — Streamlit deployment app (offline extractive mode).

Run: streamlit run streamlit_app.py
Requires the SeismoAI codebase + committed artifacts (data/, models/) next to this
repo (see README: SEISMO_ROOT env or ./earthquake-prediction-model).

Answers come from keyword retrieval over docs/ with citations; probabilities
come from the production XGBoost model as dated historical snapshots.
"""
from __future__ import annotations

import os
import re
import sys
from pathlib import Path

import streamlit as st

ROOT = Path(__file__).resolve().parent
# Works both inside the SeismoAI repo (Streamlit Cloud deploy) and next to it (local dev).
_CANDIDATE = ROOT if (ROOT / "src" / "seismo").exists() else ROOT / "earthquake-prediction-model"
SEISMO_ROOT = Path(os.environ.get("SEISMO_ROOT", _CANDIDATE)).resolve()
sys.path.insert(0, str(SEISMO_ROOT / "src"))

DISCLAIMER = ("SeismoAI estimates probabilities from historical observations. "
              "It does not predict the exact time, location, or magnitude of individual earthquakes.")

st.set_page_config(page_title="SeismoAI ChatBot", layout="wide")
st.title("SeismoAI · The Bridge")
st.caption(DISCLAIMER)


DEMO_FEATURES = ROOT / "apps" / "web" / "demo_features.csv"
DEMO_DOCS = ROOT / "apps" / "web" / "demo_docs"


@st.cache_resource(show_spinner="Loading model…")
def load_all():
    import pandas as pd
    try:
        from seismo.config import load_config
        from seismo.models.train import load_production_model
        cfg = load_config(SEISMO_ROOT)
        model, metadata = load_production_model(cfg, "xgboost")
        frame = pd.read_parquet(cfg.features_dir / "regional_monthly_features.parquet")
        frame["obs_date"] = pd.to_datetime(frame["obs_date"]).dt.date
        processed = pd.read_parquet(cfg.processed_dir / "earthquakes.parquet")
        return cfg, model, list(metadata["feature_cols"]), str(metadata["version"]), frame, processed, False
    except Exception:
        # Demo fallback: bundled subset (top-20 cells, 6200 rows) with climatology scoring.
        frame = pd.read_csv(DEMO_FEATURES)
        frame["obs_date"] = pd.to_datetime(frame["obs_date"]).dt.date
        return None, None, [], "climatology-demo", frame, None, True


def load_docs() -> list[tuple[str, str]]:
    docs = []
    for name in ("METHODOLOGY.md", "ARCHITECTURE.md", "DATA_DICTIONARY.md"):
        path = SEISMO_ROOT / "docs" / name
        alt = DEMO_DOCS / name
        target = path if path.is_file() else alt
        if target.is_file():
            docs.append((name, target.read_text(encoding="utf-8")))
    return docs


def answer_question(question: str) -> tuple[str, list[str]]:
    stop = {"the", "a", "an", "does", "can", "will", "when", "what", "how", "is", "are", "do", "of", "for"}
    terms = {t for t in re.findall(r"[a-z0-9]+", question.lower()) if len(t) > 2 and t not in stop}
    ranked = []
    for title, text in load_docs():
        hits = [t for t in terms if t in text.lower()]
        if len(hits) >= 2:
            ranked.append((len(hits), title, text))
    ranked.sort(key=lambda x: -x[0])
    if not ranked:
        return ("I don't have reliable information on that from the approved documents. "
                "Try a methodology question, or ask for a cell score."), []
    _, title, text = ranked[0]
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+|\n+", text) if len(s.strip()) > 30][:200]
    scored = sorted(sentences, key=lambda s: -sum(t in s.lower() for t in terms))[:2]
    return f"Based on [{title}]: {' '.join(scored)}", [title]


def main() -> None:
    cfg, model, feature_cols, version, frame, processed, demo = load_all()
    if demo:
        st.info("Demo mode: bundled top-20-cell subset with climatology scoring (full artifacts unavailable here). Deploy from the SeismoAI repo for the production XGBoost model.")
    left, mid, right = st.columns([1, 1.6, 1])
    cell_id = left.number_input("Cell ID", min_value=0, value=int(frame["cell_id"].iloc[0]))
    if left.button("Score cell", key="score") and cell_id:
        from seismo.geospatial.analysis import assign_regions
        from seismo.models.predict import predict_positive
        rows = frame[frame["cell_id"] == int(cell_id)]
        if rows.empty:
            left.warning("No data for this cell in this dataset (demo covers top-20 cells only).")
        else:
            row = rows[rows["obs_date"] == rows["obs_date"].max()]
            if demo:
                prob = float(rows["target"].mean())  # climatological per-cell rate (baseline proxy)
            else:
                prob = float(predict_positive(model, row, feature_cols)[0])
            obs = str(row["obs_date"].iloc[0])
            left.metric("Snapshot probability", f"{prob:.1%}")
            left.caption(f"M≥4.5 · 30 days · cell {int(cell_id)} · observed {obs} · {version}")
            left.caption("Historical activity indicator — not disaster risk.")
    left.subheader("Recent events")
    if demo:
        left.caption("Recent-events feed needs the full catalog — see the Bridge app for live events.")
    else:
        recent = processed.sort_values("time", ascending=False).head(5)
        for _, r in recent.iterrows():
            left.caption(f"M{r['mag']:.1f} · {str(r.get('place', ''))[:50]}")
    q = mid.text_input("Ask the copilot", placeholder="e.g. What are the soft checks in data validation?")
    if q:
        text, cites = answer_question(q)
        mid.markdown(f"**Copilot:** {text}")
        for c in cites:
            mid.caption(f"Source: {c}")
    right.subheader("About")
    right.caption("Offline extractive mode: answers cite retrieved sections; probabilities are dated snapshots with shifted thresholds. For generative answers use the Bridge app with Ollama/cloud keys.")


if __name__ == "__main__":
    main()
