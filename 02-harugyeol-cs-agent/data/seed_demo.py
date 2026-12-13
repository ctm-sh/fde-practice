"""데모용 DB(data/demo.db)를 만든다: 직원 화면에 기록과 할 일이 쌓여 있고, 고객 사이트에 로그인할 고객이 있는 상태.

1. 원본(data/harugyeol.db)을 복사한다.
2. 평가셋 100건을 실제 처리 흐름에 흘려 기록을 남긴다 (분류는 기준 분류를 쓰고, 문장은 LLM 이 쓴다. 약 70회 호출, 2~4분).
   시각은 지난 며칠에 흩어 놓는다. 오래된 건은 직원이 처리한 것으로 닫고, 최근 건은 열어 둔다.
3. 고객 사이트에서 고를 데모 고객과 주문을 새로 넣는다.

실행: .venv/Scripts/python data/seed_demo.py     모든 데이터는 합성이다.
"""
import json
import random
import shutil
import sqlite3
import sys
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from app import store  # noqa: E402
from app.agent import PROMPT_VERSION, handle, load_reference  # noqa: E402
from app.backend import start_mock_api  # noqa: E402
from tests.gold import gold_requests  # noqa: E402

DB, PORT = ROOT / "data" / "demo.db", 8100
rnd = random.Random(7)
NOW = datetime.now().replace(microsecond=0)
FMT = store.FMT
MIN = "%Y-%m-%d %H:%M"


def demo_customers(con):
    """고객 사이트에서 고를 고객 10명. 주문 상태가 서로 다르다."""
    con.execute("CREATE TABLE IF NOT EXISTS demo_customers (customer_id TEXT PRIMARY KEY, sort INTEGER)")
    price = dict(con.execute("SELECT product_id, price FROM products").fetchall())
    seq = [0]

    def order(cid, name, items, status, *, days=1.0, wms=None, channel="자사몰", delivered=None, recipient=None, coupon=0, points=0, promo="none", events=0):
        seq[0] += 1
        oid = f"H2612D-{seq[0]:05d}" if channel == "자사몰" else f"2026120{seq[0]:09d}"
        amount = sum(price[p] for p, _ in items)
        ship = 0 if amount >= 50000 else 3000
        ordered = NOW - timedelta(days=days)
        tracking = f"59{seq[0]:010d}" if status in ("배송중", "배송완료") else None
        con.execute("INSERT INTO orders VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    (oid, channel, cid, name, recipient or name, ordered.strftime(MIN), status, amount, coupon, 50000 if coupon else 0, points, ship,
                     amount - coupon - points + ship, promo, tracking, (NOW - timedelta(days=delivered)).strftime(MIN) if delivered is not None else None,
                     "서울 마포구 (가상 주소)"))
        for k, (pid, opt) in enumerate(items, 1):
            con.execute("INSERT INTO order_items VALUES (?,?,?,?,?,?,?)", (f"{oid}-{k}", oid, pid, opt, 1, price[pid], status))
        if status == "상품준비중":
            con.execute("INSERT INTO wms_jobs VALUES (?,?,?,?)", (oid, wms, "없음", NOW.strftime(MIN)))
        if tracking:
            con.execute("INSERT INTO wms_jobs VALUES (?,?,?,?)", (oid, "집화", "없음", ordered.strftime(MIN)))
            hubs = ["이천 물류센터 집화", "곤지암 터미널", "지역 터미널 도착", "배송 출발", "배송 완료"]
            for i in range(5 if status == "배송완료" else events):
                con.execute("INSERT INTO tracking_events VALUES (?,?,?,?)", (tracking, (ordered + timedelta(hours=8 + 9 * i)).strftime(MIN), hubs[i].split()[0], hubs[i]))
        return oid

    people = [
        ("한지우", lambda c, n: order(c, n, [("P03", "화이트")], "배송중", days=1.5, events=3)),
        ("박서준", lambda c, n: order(c, n, [("P01", "화이트")], "결제완료", days=0.01)),
        ("이하은", lambda c, n: order(c, n, [("P04", "화이트")], "상품준비중", days=0.2, wms="대기")),
        ("정민재", lambda c, n: order(c, n, [("P05", "그레이")], "상품준비중", days=0.25, wms="송장출력")),
        ("최유나", lambda c, n: order(c, n, [("P02", "화이트")], "배송완료", days=6, delivered=4)),
        ("강도현", lambda c, n: order(c, n, [("P04", "화이트")], "배송완료", days=11, delivered=9, recipient="강수아")),
        ("윤채원", lambda c, n: order(c, n, [("P01", "블랙"), ("P02", "핑크")], "배송완료", days=5, delivered=3, coupon=5000, points=2000)),
        ("조시우", lambda c, n: order(c, n, [("P03", "블랙")], "결제완료", days=0.05, channel="스마트스토어")),
        ("임소율", lambda c, n: (order(c, n, [("P02", "핑크")], "배송중", days=1, events=2), order(c, n, [("P01", "화이트")], "상품준비중", days=0.2, wms="피킹"))),
        ("오건우", lambda c, n: order(c, n, [("P05", "화이트")], "배송완료", days=240, delivered=238)),
    ]
    for i, (name, make) in enumerate(people, 1):
        cid = f"D{i:04d}"
        con.execute("INSERT INTO customers VALUES (?,?,?)", (cid, name, f"010-0000-{9000 + i}"))
        con.execute("INSERT INTO demo_customers VALUES (?,?)", (cid, i))
        made = make(cid, name)
        if name == "최유나":  # 반품을 보냈고 검수를 기다리는 고객도 한 명
            oid2 = order(cid, name, [("P01", "화이트")], "배송완료", days=14, delivered=12)
            con.execute("INSERT INTO returns VALUES (?,?,?,?,?,?,?,?,?,?)", (f"RD{i:03d}", oid2, f"{oid2}-1", "변심", (NOW - timedelta(days=7)).strftime(MIN),
                                                                            (NOW - timedelta(days=4)).strftime(MIN), None, None, None, None))
        _ = made


def main():
    shutil.copy(ROOT / "data" / "harugyeol.db", DB)
    store.migrate(DB)
    srv = start_mock_api(DB, PORT)
    base = f"http://127.0.0.1:{PORT}"
    try:
        ref = load_reference(DB)
        cases = [json.loads(line) for line in (ROOT / "eval" / "eval_set.jsonl").read_text(encoding="utf-8").splitlines()]
        seen, jobs = defaultdict(int), []
        for c in cases:
            jobs.append((c, seen[c["category"]]))
            seen[c["category"]] += 1
        rnd.shuffle(jobs)
        down = [j for j in jobs if "wms_api=down" in (j[0]["conditional_on"] or "")]
        normal = [j for j in jobs if j not in down]

        def run(job):
            case, idx = job
            with httpx.Client(base_url=base, timeout=30) as c:
                if "wms_hold=already_shipped" in (case["conditional_on"] or ""):
                    c.post(f"/_test/wms/{case['order_ids'][0]}/hold_result", json={"result": "already_shipped"})
                try:
                    return handle(case["text"], case["customer_id"], c, ref, channel=case["channel"], gold_requests=gold_requests(case, idx)[0])
                except Exception as e:
                    print("건너뜀:", case["case_id"], type(e).__name__, str(e)[:80])
                    return None

        print(f"문의 {len(jobs)}건을 처리 흐름에 흘립니다 (LLM 호출 약 70회)…")
        with ThreadPoolExecutor(6) as ex:
            states = list(ex.map(run, normal))
        httpx.post(base + "/_test/faults", json={"api": "wms", "fail": True})
        states += [run(j) for j in down]
        httpx.delete(base + "/_test/faults")
        states = [s for s in states if s]

        # 시각을 흩어 놓는다: 앞의 75% 는 지난 1~5일, 뒤의 25% 는 지난 3시간 안
        n_old = int(len(states) * 0.75)
        for i, s in enumerate(states):
            at = NOW - (timedelta(days=rnd.uniform(1, 5)) if i < n_old else timedelta(minutes=rnd.uniform(5, 180)))
            s["_at"] = at
        for s in sorted(states, key=lambda s: s["_at"]):
            s["_tid"] = store.record(DB, s, prompt_version=PROMPT_VERSION, at=s["_at"])
        cutoff = (NOW - timedelta(hours=12)).strftime(FMT)

        # 오래된 건은 직원이 처리한 것으로 닫는다. 기한을 넘긴 건과 초안을 고친 건도 섞는다
        for h in store.q(DB, "SELECT h.handoff_id FROM handoffs h WHERE h.resolved_at IS NULL AND h.created_at < ?", (cutoff,)):
            full = next(x for x in store.queue(DB) if x["handoff_id"] == h["handoff_id"])
            created = datetime.strptime(full["created_at"], FMT)
            target = (datetime.strptime(full["due_at"], FMT) - created).total_seconds() / 60
            took = target * (rnd.uniform(1.1, 2.5) if rnd.random() < 0.18 else rnd.uniform(0.15, 0.9))
            edited = bool(full["draft"]) and rnd.random() < 0.22
            text = (full["draft"] + "\n추가로 궁금하신 점은 편하게 문의해 주세요.") if edited else (full["draft"] or "안녕하세요, 하루결입니다. 확인 결과를 안내드립니다. (담당자 답변, 합성)")
            store.resolve_handoff(DB, full, text, full["assignee"], edited=edited, at=created + timedelta(minutes=took))
        with store.connect(DB) as con:
            # 넘긴 문의 검토: 오래된 것의 절반쯤은 팀장이 검토를 마친 상태
            gaps = con.execute("SELECT gap_id, reason_code FROM knowledge_gaps WHERE created_at < ? ORDER BY created_at", (cutoff,)).fetchall()
            for g in gaps[: len(gaps) // 2]:
                status = {"가이드에 없음": "매뉴얼 추가", "규칙 밖": "규칙 추가", "조회 실패": "그대로 사람이 처리", "안전망": "그대로 사람이 처리"}.get(g[1], "템플릿 추가")
                con.execute("UPDATE knowledge_gaps SET review_status=?, reviewed_by='윤서경', reviewed_at=?, review_note='(합성) 검토 완료' WHERE gap_id=?",
                            (status, (NOW - timedelta(hours=rnd.uniform(13, 30))).strftime(FMT), g[0]))
            demo_customers(con)
        with store.connect(DB) as con:  # 기록이 다 쌓인 뒤 대화 기록을 한 번에 만든다
            con.execute("DROP TABLE IF EXISTS chat_messages")
        store.migrate(DB)
        with store.connect(DB) as con:
            con.execute("INSERT OR REPLACE INTO demo_meta VALUES ('seeded_at', ?)", (NOW.strftime(FMT),))
        store.align_demo_clock(DB)  # 열린 업무의 기한을 고르고 기준 시각을 남긴다
        open_n = store.q(DB, "SELECT assignee, COUNT(*) n FROM handoffs WHERE resolved_at IS NULL GROUP BY 1")
        m = store.metrics(DB)
        print("새 문의", m["tickets"], "건 | 열린 업무", {r["assignee"]: r["n"] for r in open_n},
              "| 검토 대기", store.q(DB, "SELECT COUNT(*) n FROM knowledge_gaps WHERE review_status='미검토'")[0]["n"],
              "| 경로", {r["route"]: r["n"] for r in m["routes"]})
    finally:
        if srv:
            srv.terminate()


if __name__ == "__main__":
    main()
