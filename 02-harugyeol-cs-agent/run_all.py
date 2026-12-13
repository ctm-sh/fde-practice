"""전체를 띄운다: 가짜 API(8100), 고객 사이트와 직원 콘솔(8000). 모두 이 PC 에서만 열린다.

실행: .venv/Scripts/python run_all.py   (끄려면 Ctrl+C)
data/demo.db 가 없으면 먼저 data/seed_demo.py 로 데모 데이터를 만든다 (LLM 호출 약 70회, 2~4분).
서버가 죽으면 다시 띄운다 (이 PC 에서 소켓 오류로 서버가 죽는 일이 있었다).
"""
import os
import subprocess
import sys
import time
import urllib.request
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DB = ROOT / "data" / "demo.db"
ENV = {**os.environ, "HARUGYEOL_DB": str(DB), "PYTHONIOENCODING": "utf-8"}
SERVICES = {  # 이름: (살아 있는지 볼 주소, 종류, 포트)
    "가짜 API": ("http://127.0.0.1:8100/admin/products/P01/stock", "api", 8100),
    "고객 사이트": ("http://127.0.0.1:8000/", "web", 8000),
}


def up(url):
    try:
        return urllib.request.urlopen(url, timeout=2).status == 200
    except OSError:
        return False


def spawn(kind, port):
    return subprocess.Popen([sys.executable, "-m", "app.serve", kind, str(port)], cwd=ROOT, env=ENV)


if not DB.exists():
    print("데모 데이터를 만듭니다 (2~4분)…")
    subprocess.run([sys.executable, "data/seed_demo.py"], cwd=ROOT, check=True)
sys.path.insert(0, str(ROOT))
from app.store import align_demo_clock  # noqa: E402

moved = align_demo_clock(DB)  # 데모 기록을 지금 시각 기준으로 옮긴다
print(f"데모 기록을 {moved // 3600}시간 {moved % 3600 // 60}분 뒤로 옮겼습니다", flush=True)
procs = {}
try:
    for name, (url, kind, port) in SERVICES.items():
        if not up(url):
            procs[name] = spawn(kind, port)
    for _ in range(60):
        if all(up(u) for u, _, _ in SERVICES.values()):
            break
        time.sleep(0.5)
    print("고객 사이트  http://localhost:8000\n직원 콘솔    http://localhost:8000/console", flush=True)
    if "--no-browser" not in sys.argv:
        webbrowser.open("http://localhost:8000")
        webbrowser.open("http://localhost:8000/console")
    while True:  # 죽은 서버는 다시 띄운다
        time.sleep(3)
        for name, (url, kind, port) in SERVICES.items():
            p = procs.get(name)
            if p is not None and p.poll() is not None and not up(url):
                print(f"{name} 이(가) 꺼져서 다시 띄웁니다", flush=True)
                procs[name] = spawn(kind, port)
except KeyboardInterrupt:
    pass
finally:
    for p in procs.values():
        p.terminate()
