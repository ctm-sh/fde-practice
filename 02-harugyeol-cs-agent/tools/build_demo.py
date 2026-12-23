"""서버 없이 열리는 정적 데모(demo/)를 만든다. GitHub Pages 와 로컬 파일(더블클릭) 모두에서 열린다.

1. 데모 DB 를 임시 폴더로 복사하고 시각을 지금으로 맞춘 뒤, 콘솔 API 의 응답을 그대로 떠 둔다.
2. 고객 챗봇은 SCENARIOS 의 문의를 실제 처리 흐름에 넣어(LLM 호출) 나온 답을 기록한다. 기록은 tools/talks.json 에 남기고 다시 쓴다.
3. app/static 의 화면에 기록(demo-data.js)과 어댑터(demo_shim.js)를 끼워 demo/ 에 쓴다.

실행: python tools/build_demo.py            기록한 대화를 다시 쓴다 (LLM 호출 없음)
      python tools/build_demo.py --record   챗봇 대화를 새로 기록한다 (LLM 호출 약 40회)
      python tools/build_demo.py --pages    떠 둔 기록은 그대로 두고 화면만 다시 쓴다 (web/ 에서 화면을 새로 빌드한 뒤)
"""
import json
import os
import shutil
import sqlite3
import sys
import tempfile
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
OUT, TALKS, PORT = ROOT / "demo", ROOT / "tools" / "talks.json", 8121

# 고객마다 화면에 띄울 예시 문의. 주문 상태가 달라 답의 경로도 다르다
SCENARIOS = {
    "D0001": ["주문한 거 언제 와요?", "에어프라이어 처음 돌렸는데 플라스틱 냄새가 나요"],
    "D0002": ["방금 주문한 거 취소해 주세요", "주문한 거 언제 와요?"],
    "D0003": ["주문 취소해 주세요", "주문한 거 언제 와요?"],
    "D0004": ["주문 취소해 주세요", "배송지를 서울 성동구 예시로 12 로 바꿔 주세요"],
    "D0005": ["블렌더가 안 돌아가요", "전기포트 반품 환불은 언제 돼요?"],
    "D0006": ["선물 받은 밥솥인데 반품하고 싶어요", "소비자보호법에 따라 환불해 주세요"],
    "D0007": ["블렌더만 반품하면 얼마 환불돼요?", "블렌더 반품하고 싶어요"],
    "D0008": ["주문 취소해 주세요"],
    "D0009": ["배송 언제 와요?"],
    "D0010": ["청소기 흡입력이 약해졌어요. 필터 청소도 해 봤는데 똑같아요", "세금계산서 발행되나요?"],
}


def restore(src, dst):
    a, b = sqlite3.connect(src), sqlite3.connect(dst)
    a.backup(b)
    a.close()
    b.close()


def record(client, base, db):
    """시나리오마다 DB 를 처음 상태로 되돌리고 문의를 넣는다. 확인이 필요하면 '네'를 누른 결과까지 기록한다."""
    talks = {}
    for cid, texts in SCENARIOS.items():
        todo = list(texts)
        while todo:
            text = todo.pop(0)
            restore(base, db)
            body = {"session": "demo", "customer_id": cid, "text": text}
            first = client.post("/api/chat", json=body).json()
            rec = {"first": first, "confirmed": None}
            if first["kind"] == "confirm":
                rec["confirmed"] = client.post("/api/confirm", json={"session": "demo", "yes": True}).json()
            if first["kind"] == "choices":  # 고른 주문으로 다시 묻는 문장도 기록한다 (화면이 보내는 문장과 같게)
                todo += [f"{text} 주문번호 {c['order_id']}" for c in first["choices"]]
            talks[f"{cid}|{text}"] = rec
            last = rec["confirmed"] or first
            print(f"[{cid}] {text} -> {last.get('outcome', last['kind'])} {last.get('rules', '')}\n    {(last['reply'] or '')[:110]!r}", flush=True)
    TALKS.write_text(json.dumps(talks, ensure_ascii=False, indent=1), encoding="utf-8", newline="\n")


def snapshot(client):
    get = lambda p, **kw: client.get("/api/console/" + p, params=kw).json()
    snap = {"customers": client.get("/api/customers").json(), "staff": get("staff"), "dashboard": get("dashboard"),
            "issues": get("issues", size=1000)["rows"], "chats": get("chats"), "gaps": get("gaps"), "settings": get("settings")}
    snap["issue"] = {r["issue_id"]: get(f"issues/{r['issue_id']}") for r in snap["issues"]}
    snap["chat"] = {c["customer_id"]: get(f"chats/{c['customer_id']}") for c in snap["chats"]}
    for c in snap["customers"]:
        snap["chat"].setdefault(c["customer_id"], get(f"chats/{c['customer_id']}"))
    snap["work"] = {f"{s['name']}|{scope}": get("work", me=s["name"], scope=scope) for s in snap["staff"] for scope in ("mine", "role")}
    orders = {h["order"] for items in snap["work"].values() for h in items if h["wms_tool"]}
    orders |= {o["order_id"] for c in snap["chat"].values() if c["live"] for o in c["orders"] if o["status"] == "상품준비중"}
    snap["wms"] = {}
    for oid in sorted(orders):  # 물류센터 조회 결과도 떠 둔다 (조회만. 보류와 취소는 막는다)
        r = client.post("/api/console/wms", json={"me": "배민지", "order_id": oid, "action": "status"}).json()
        if r["ok"]:
            snap["wms"][oid] = r["result"]
    return snap


def page(name):
    s = (ROOT / "app" / "static" / name).read_text(encoding="utf-8").replace("/static/icon.svg", "icon.svg")
    i = s.index("<script>")  # 화면 스크립트보다 먼저 불러온다. 데모 안내와 다른 화면 링크는 화면이 window.DEMO 를 보고 그린다
    s = s[:i] + '<script src="demo-data.js"></script>\n<script src="demo-shim.js"></script>\n' + s[i:]
    (OUT / name).write_text(s, encoding="utf-8", newline="\n")


def pages():
    shutil.copy(ROOT / "tools" / "demo_shim.js", OUT / "demo-shim.js")
    shutil.copy(ROOT / "app" / "static" / "icon.svg", OUT / "icon.svg")
    page("index.html")
    page("console.html")


def main():
    tmp = Path(tempfile.mkdtemp())
    base, db = tmp / "base.db", tmp / "demo.db"
    restore(ROOT / "data" / "demo.db", base)
    os.environ["HARUGYEOL_DB"] = str(db)
    import app.console as console
    import app.web as web
    from app import store
    from app.backend import start_mock_api
    from fastapi.testclient import TestClient
    store.align_demo_clock(base)
    restore(base, db)
    web.DB = console.DB = db
    web.API = console.API = f"http://127.0.0.1:{PORT}"
    srv = start_mock_api(db, PORT)
    try:
        with TestClient(web.app) as client:
            if "--record" in sys.argv or not TALKS.exists():
                record(client, base, db)
                restore(base, db)
            snap = snapshot(client)
    finally:
        if srv:
            srv.terminate()
            srv.wait()
        shutil.rmtree(tmp, ignore_errors=True)
    snap["talks"] = json.loads(TALKS.read_text(encoding="utf-8"))
    snap["examples"] = SCENARIOS
    snap["built_at"] = datetime.now().strftime("%Y-%m-%d %H:%M")
    OUT.mkdir(exist_ok=True)
    data = json.dumps(snap, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    (OUT / "demo-data.js").write_text(f"window.DEMO={data};\n", encoding="utf-8", newline="\n")
    pages()
    print("demo/ 작성:", {p.name: f"{p.stat().st_size // 1024}KB" for p in OUT.iterdir()}, "이슈", len(snap["issues"]), "물류 조회", len(snap["wms"]))


if __name__ == "__main__":
    pages() if "--pages" in sys.argv else main()
