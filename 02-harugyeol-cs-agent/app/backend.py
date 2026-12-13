"""가짜 API 서버를 띄우는 공용 함수. 이 PC 에서는 서버가 뜨다가 소켓 오류(WinError 10014)로 죽는 일이 가끔 있어 몇 번 다시 시도한다."""
import os
import subprocess
import sys
import time
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parent.parent


def start_mock_api(db_path, port: int, tries: int = 6):
    """서버 프로세스를 돌려준다. 이미 떠 있으면 None."""
    base = f"http://127.0.0.1:{port}"

    def up():
        try:
            return httpx.get(base + "/admin/products/P01/stock", timeout=1).status_code == 200
        except httpx.HTTPError:
            return False

    if up():
        return None
    for _ in range(tries):
        p = subprocess.Popen([sys.executable, "-m", "uvicorn", "app.mock_api:app", "--port", str(port), "--log-level", "warning"],
                             cwd=ROOT, env={**os.environ, "HARUGYEOL_DB": str(db_path)}, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(20):
            if up():
                return p
            if p.poll() is not None:  # 뜨다가 죽었다
                break
            time.sleep(0.5)
        p.terminate()
    raise RuntimeError(f"가짜 API 서버를 포트 {port} 에 띄우지 못했다")
