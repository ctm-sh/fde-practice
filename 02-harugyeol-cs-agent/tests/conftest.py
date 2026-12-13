"""시험 공용 준비. 가짜 API 서버를 한 번만 띄우고, 시험마다 DB 내용을 원본으로 되돌린다."""
import sqlite3
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent


@pytest.fixture(scope="session")
def _client(tmp_path_factory):
    """이 PC 에서 이벤트 루프를 자주 새로 만들면 소켓 오류(WinError 10014)가 가끔 나서 서버는 한 번만 띄운다."""
    import app.mock_api as m
    from fastapi.testclient import TestClient
    m.DB_PATH = tmp_path_factory.mktemp("db") / "test.db"  # 원본 DB 를 건드리지 않는다
    for attempt in range(5):
        try:
            with TestClient(m.app) as client:
                client.db = m.DB_PATH
                yield client
            return
        except OSError:
            if attempt == 4:
                raise


@pytest.fixture(autouse=True)
def _no_wait(monkeypatch):
    import app.rules
    monkeypatch.setattr(app.rules, "WMS_RETRY_WAIT", 0)


@pytest.fixture()
def api(_client):
    src = sqlite3.connect(ROOT / "data" / "harugyeol.db")
    dst = sqlite3.connect(_client.db)
    src.backup(dst)
    src.close()
    dst.close()
    _client.delete("/_test/faults")
    return _client
