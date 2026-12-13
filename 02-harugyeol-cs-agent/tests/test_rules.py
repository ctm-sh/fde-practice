"""결정 규칙이 평가셋 100건의 기대 경로와 긴급도를 내는지 확인한다 (LLM 없이, 기준 분류를 넣어서).

통과해도 '에이전트가 통과했다'는 뜻이 아니다. 분류와 문장은 LLM 이 하고, 그건 평가 실행기가 따로 본다.
"""
import json
from collections import defaultdict
from pathlib import Path

import pytest

from app.rules import Api, merge_urgency, resolve
from tests.gold import gold_requests

ROOT = Path(__file__).resolve().parent.parent
CASES = [json.loads(line) for line in (ROOT / "eval" / "eval_set.jsonl").read_text(encoding="utf-8").splitlines()]
_seen = defaultdict(int)
PARAMS = []
for c in CASES:
    PARAMS.append((c, _seen[c["category"]]))
    _seen[c["category"]] += 1
SETTINGS = {"photo_request": "off", "hold_after_packing": "on", "instant_cancel_paid": "on", "marketplace_mode": "guide_only"}


def run_case(api, case, idx):
    cond = case["conditional_on"] or ""
    if "wms_hold=already_shipped" in cond:
        api.post(f"/_test/wms/{case['order_ids'][0]}/hold_result", json={"result": "already_shipped"})
    if "wms_api=down" in cond:
        api.post("/_test/faults", json={"api": "wms", "fail": True})
    reqs, safety = gold_requests(case, idx)
    return [resolve(r, case["customer_id"], Api(api), SETTINGS, confirmed=True, safety_hit=safety) for r in reqs]


@pytest.mark.parametrize("case,idx", PARAMS, ids=[c["case_id"] for c, _ in PARAMS])
def test_rule_matches_expected(api, case, idx):
    ds = run_case(api, case, idx)
    exp = case["expected"]
    level, rule = merge_urgency(ds)
    assert (level, rule) == (exp["urgency"], exp["urgency_rule"]), [d.rule_id for d in ds]
    if exp["route"] == "mixed":
        assert len(ds) == exp["requests"]
        return
    d = ds[0]
    assert (d.route, d.action, d.handoff_to, d.notify) == (exp["route"], exp["action"], exp["handoff_to"], exp["notify"]), d.rule_id
    for k, v in exp["must_include_facts"].items():
        if k != "must_say":
            assert d.facts.get(k) == v, k


def test_confirmation_stops_before_execution(api):
    """고객 확인 전에는 취소를 실행하지 않는다 (FR-43)."""
    case = next(c for c in CASES if c["category"] == "취소, 결제완료 (대조군)")
    reqs, _ = gold_requests(case, 0)
    d = resolve(reqs[0], case["customer_id"], Api(api), SETTINGS, confirmed=False)
    assert d.needs_confirmation and d.executed == []
    assert api.get(f"/admin/orders/{case['order_ids'][0]}").json()["status"] == "결제완료"


def test_switches_change_route(api):
    """스위치를 바꾸면 코드 수정 없이 경로가 바뀐다 (FR-30)."""
    paid = next(c for c in CASES if c["category"] == "취소, 결제완료 (대조군)")
    d = resolve(gold_requests(paid, 0)[0][0], paid["customer_id"], Api(api), {**SETTINGS, "instant_cancel_paid": "off"})
    assert (d.route, d.handoff_to) == ("handoff", "CS")
    packed = next(c for c in CASES if c["category"] == "취소, 포장 뒤 보류 성공")
    d = resolve(gold_requests(packed, 0)[0][0], packed["customer_id"], Api(api), {**SETTINGS, "hold_after_packing": "off"})
    assert (d.route, d.handoff_to) == ("handoff", "CS") and d.executed == []
