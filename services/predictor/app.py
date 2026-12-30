"""Milestone B predictor service: SeismoAI XGBoost model as a dated snapshot tool.

Stdlib-only HTTP server (no FastAPI spawn needed). Loads the promoted model
once via seismo.models.train.load_production_model(cfg, 'xgboost') and scores
one feature row from data/features/regional_monthly_features.parquet.

Every response is a HISTORICAL SNAPSHOT: obs_date + 30-day window + M>=4.5
threshold are always returned. Never presented as a live forecast.
"""
from __future__ import annotations

import json
import os
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

WORKSPACE = Path(__file__).resolve().parents[2]
SEISMO_ROOT = Path(os.environ.get("SEISMO_ROOT", WORKSPACE / "earthquake-prediction-model")).resolve()
sys.path.insert(0, str(SEISMO_ROOT / "src"))

DISCLAIMER = (
    "Probability estimate from historical observations (snapshot at obs_date). "
    "It does not predict when, where, or how large an individual earthquake will be. "
    "Current data is unavailable; this is not a live forecast."
)

_state: dict = {}


def init() -> dict:
    if _state:
        return _state
    import pandas as pd
    from seismo.config import load_config
    from seismo.models.train import load_production_model

    cfg = load_config(SEISMO_ROOT)
    model, metadata = load_production_model(cfg, "xgboost")
    feature_cols = list(metadata["feature_cols"])
    version = str(metadata["version"])
    frame = pd.read_parquet(cfg.features_dir / "regional_monthly_features.parquet")
    frame["obs_date"] = pd.to_datetime(frame["obs_date"]).dt.date
    latest = str(frame["obs_date"].max().isoformat())
    _state.update(model=model, feature_cols=feature_cols, version=version, frame=frame, latest=latest)
    return _state


def predict(cell_id: int, obs_date: str | None = None) -> dict:
    st = init()
    frame = st["frame"]
    rows = frame[frame["cell_id"] == cell_id]
    if rows.empty:
        raise LookupError(f"unknown cell_id {cell_id}")
    if obs_date:
        rows = rows[rows["obs_date"].astype(str) == obs_date]
        if rows.empty:
            raise LookupError(f"no feature row for cell {cell_id} on {obs_date}")
    else:
        rows = rows[rows["obs_date"] == rows["obs_date"].max()]
    row = rows.iloc[[0]]
    from seismo.geospatial.analysis import assign_regions
    from seismo.models.predict import predict_positive

    prob = float(predict_positive(st["model"], row, st["feature_cols"])[0])
    used_date = str(row["obs_date"].iloc[0])
    import datetime as dt

    end = (dt.date.fromisoformat(used_date) + dt.timedelta(days=30)).isoformat()
    region = str(assign_regions(row["latitude_center"], row["longitude_center"])[0])
    return {
        "prob": prob,
        "model_version": st["version"],
        "obs_date": used_date,
        "window": {"start": used_date, "end": end},
        "magnitude_threshold": 4.5,
        "horizon_days": 30,
        "region": region,
        "cell_id": int(cell_id),
        "data_freshness": "historical_snapshot",
        "disclaimer": DISCLAIMER,
    }


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def _json(self, code: int, payload: dict) -> None:
        body = json.dumps(payload).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:
        if self.path == "/recent":
            try:
                import pandas as pd
                from seismo.config import load_config
                cfg = load_config(SEISMO_ROOT)
                df = pd.read_parquet(cfg.processed_dir / "earthquakes.parquet", columns=["time", "mag", "place"])
                df["time"] = pd.to_datetime(df["time"])
                latest = df.sort_values("time", ascending=False).head(5)
                now = latest["time"].max()
                events = [{"mag": float(r.mag), "days_ago": int((now - r.time).days), "place": str(r.place)[:60]} for r in latest.itertuples()]
                self._json(200, {"events": events, "as_of": str(now.date())})
            except Exception as exc:
                self._json(503, {"error": type(exc).__name__})
            return
        if self.path == "/health":
            try:
                init()
                self._json(200, {"status": "ok"})
            except Exception as exc:
                self._json(503, {"status": "error", "error": str(exc)})
        elif self.path == "/model":
            st = init()
            self._json(200, {"model": "xgboost", "version": st["version"]})
        else:
            self._json(404, {"error": "not found"})

    def do_POST(self) -> None:
        if self.path != "/predict":
            self._json(404, {"error": "not found"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            payload = json.loads(self.rfile.read(length) or b"{}")
            cell_id = payload.get("cell_id")
            if not isinstance(cell_id, int):
                self._json(400, {"error": "cell_id (int) is required"})
                return
            self._json(200, predict(cell_id, payload.get("obs_date")))
        except LookupError as exc:
            self._json(400, {"error": str(exc)})
        except Exception as exc:
            self._json(500, {"error": type(exc).__name__})


def main() -> None:
    port = int(os.environ.get("PREDICTOR_PORT", "8000"))
    ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()


if __name__ == "__main__":
    main()
