"""사람에게 가는 규칙마다 직원 화면에 보여 줄 설명이 있는지 확인한다."""
import re
from pathlib import Path

from app import guide

ROOT = Path(__file__).resolve().parent.parent


def test_every_human_rule_has_explanation():
    src = (ROOT / "app" / "rules.py").read_text(encoding="utf-8")
    to_human = set(re.findall(r'handoff\("(R-[A-Z]+-\d+)"', src))                       # 넘김
    to_human |= set(re.findall(r'Decision\("draft", "[a-z_]+", "(R-[A-Z]+-\d+)"', src))  # 초안
    to_human |= set(re.findall(r'"(R-CAN-[47])", notify="CS"', src))                     # 알림
    for rid in re.findall(r'_execute\(api, "\w+", order, Decision\("ai", "\w+", "(R-[A-Z]+-\d+)"', src):
        to_human.add(rid)                                                              # 실행이 거절되면 넘김
    to_human |= {"R-CAN-2", "R-CAN-3"}
    missing = sorted(to_human - set(guide.RULES))
    assert not missing, f"설명이 없는 규칙: {missing}"
    assert len(to_human) >= 25


def test_time_left_words():
    from datetime import datetime
    now = datetime(2026, 12, 13, 12, 0)
    assert guide.time_left("2026-12-13 12:40:00", now) == ("40분 남음", False)
    assert guide.time_left("2026-12-13 11:45:00", now) == ("15분 지남", True)
    assert guide.time_left("2026-12-13 14:00:00", now) == ("2시간 남음", False)


def test_findings_are_readable():
    assert guide.findings_text("date:12월 9일, cancel_done") == ["조회값에 없는 날짜 (12월 9일)", "실행하지 않은 취소를 완료라고 씀"]


def test_wms_retry_then_handoff(api, monkeypatch):
    """물류센터가 계속 응답하지 않으면 두 번 시도한 뒤 넘긴다."""
    import json
    from app.rules import Api, Request, resolve
    case = next(json.loads(x) for x in (ROOT / "eval" / "eval_set.jsonl").read_text(encoding="utf-8").splitlines()
                if json.loads(x)["category"] == "취소, 물류센터 조회 실패")
    api.post("/_test/faults", json={"api": "wms", "fail": True})
    a = Api(api)
    d = resolve(Request("취소", "접수", case["order_ids"][0]), case["customer_id"], a, {"hold_after_packing": "on"})
    assert d.rule_id == "R-CAN-6" and d.urgency == "높음"
    assert sum("/wms/jobs/" in x["api"] for x in a.log) == 2
