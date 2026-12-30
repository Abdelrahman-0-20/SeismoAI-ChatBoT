"""Predictor service tests — run: python -m pytest services/predictor/test_predictor.py -q"""
import json
import threading
import urllib.request

import pytest

from services.predictor.app import Handler, init
from http.server import ThreadingHTTPServer

TOP_CELL = 0  # replaced at runtime from parquet


@pytest.fixture(scope="session")
def server_url():
    st = init()
    # Pick a cell with rows for a deterministic known-cell test.
    global TOP_CELL
    TOP_CELL = int(st["frame"]["cell_id"].iloc[0])
    srv = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{port}"
    srv.shutdown()


def post(url: str, payload: dict):
    req = urllib.request.Request(url, data=json.dumps(payload).encode(), headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read())


def test_health(server_url):
    with urllib.request.urlopen(server_url + "/health", timeout=120) as r:
        assert json.loads(r.read())["status"] == "ok"


def test_predict_known_cell_is_dated_snapshot(server_url):
    status, body = post(server_url + "/predict", {"cell_id": TOP_CELL})
    assert status == 200
    assert 0.0 <= body["prob"] <= 1.0
    assert body["model_version"] == "v1-20261117T132818Z"
    assert body["obs_date"] == "2026-10-01"  # latest snapshot in the feature dataset
    assert body["window"]["end"] == "2026-10-31"
    assert body["magnitude_threshold"] == 4.5
    assert body["data_freshness"] == "historical_snapshot"
    assert "does not predict" in body["disclaimer"]


def test_predict_unknown_cell_is_400(server_url):
    status, body = post(server_url + "/predict", {"cell_id": 999999999})
    assert status == 400
    assert "unknown cell_id" in body["error"]


def test_predict_missing_cell_id_is_400(server_url):
    status, _ = post(server_url + "/predict", {})
    assert status == 400
