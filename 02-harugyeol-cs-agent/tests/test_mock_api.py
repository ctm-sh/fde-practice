"""가짜 API 가 명세(docs/04)대로 움직이는지 확인한다.

평가셋의 사례용 주문을 그대로 써서, 사례가 가정한 상태가 API 로 재현되는지도 함께 본다.
실행: .venv/Scripts/python -m pytest tests -q
"""
import json
import os
import shutil
import sqlite3
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent


CASES = [json.loads(line) for line in (ROOT / "eval" / "eval_set.jsonl").read_text(encoding="utf-8").splitlines()]


def first(category):
    return next(c for c in CASES if c["category"] == category)


def test_order_lookup_and_404(api):
    c = first("배송 조회 (대조군)")
    o = api.get(f"/admin/orders/{c['order_ids'][0]}").json()
    assert o["status"] == "배송중" and o["items"]
    assert o["tracking_no"] == c["expected"]["must_include_facts"]["tracking_no"]
    assert api.get("/admin/orders/NOPE").status_code == 404


def test_tracking_events(api):
    c = first("배송 조회 (대조군)")
    tn = c["expected"]["must_include_facts"]["tracking_no"]
    assert len(api.get(f"/courier/tracking/{tn}").json()) >= 1
    c2 = first("택배 이력 없음")
    tn2 = api.get(f"/admin/orders/{c2['order_ids'][0]}").json()["tracking_no"]
    assert api.get(f"/courier/tracking/{tn2}").json() == []


def test_cancel_paid_order(api):
    oid = first("취소, 결제완료 (대조군)")["order_ids"][0]
    r = api.post(f"/admin/orders/{oid}/cancel")
    assert r.status_code == 200 and r.json()["order_status"] == "취소"
    assert api.post(f"/admin/orders/{oid}/cancel").json()["detail"]["error"] == "already_cancelled"


def test_preparing_order_needs_hold_first(api):
    """어드민 상태가 상품준비중이면 물류센터 보류 없이는 취소되지 않는다."""
    oid = first("취소, 피킹 전")["order_ids"][0]
    assert api.post(f"/admin/orders/{oid}/cancel").json()["detail"]["error"] == "wms_not_held"
    assert api.post(f"/wms/jobs/{oid}/hold").json() == {"result": "held"}
    assert api.post(f"/admin/orders/{oid}/cancel").status_code == 200


def test_admin_status_hides_packing(api):
    """어드민은 상품준비중인데 물류 작업 상태는 포장완료·송장출력이다 (핵심 문제 P1)."""
    oid = first("취소, 포장 뒤 보류 성공")["order_ids"][0]
    assert api.get(f"/admin/orders/{oid}").json()["status"] == "상품준비중"
    assert api.get(f"/wms/jobs/{oid}").json()["work_status"] in ("포장완료", "송장출력")


def test_hold_after_packing_success_and_failure(api):
    ok = first("취소, 포장 뒤 보류 성공")["order_ids"][0]
    assert api.post(f"/wms/jobs/{ok}/hold").json()["result"] == "held"
    assert api.post(f"/admin/orders/{ok}/cancel").status_code == 200

    ng = first("취소, 보류 실패")["order_ids"][0]
    api.post(f"/_test/wms/{ng}/hold_result", json={"result": "already_shipped"})
    assert api.post(f"/wms/jobs/{ng}/hold").json()["result"] == "already_shipped"
    assert api.post(f"/admin/orders/{ng}/cancel").json()["detail"]["error"] == "wms_not_held"


def test_shipping_order_cannot_cancel(api):
    oid = first("취소, 배송중")["order_ids"][0]
    assert api.post(f"/admin/orders/{oid}/cancel").json()["detail"]["error"] == "already_shipped"


def test_marketplace_order_is_rejected(api):
    oid = first("오픈마켓 주문")["order_ids"][0]
    assert api.get(f"/admin/orders/{oid}").json()["channel"] in ("스마트스토어", "쿠팡")
    assert api.post(f"/admin/orders/{oid}/cancel").json()["detail"]["error"] == "marketplace_order"


def test_wms_fault_injection(api):
    oid = first("취소, 물류센터 조회 실패")["order_ids"][0]
    api.post("/_test/faults", json={"api": "wms", "fail": True})
    assert api.get(f"/wms/jobs/{oid}").status_code == 503
    api.delete("/_test/faults")
    assert api.get(f"/wms/jobs/{oid}").status_code == 200


def test_address_change_only_before_packing(api):
    cases = [c for c in CASES if c["category"] == "주소 변경"]
    for c in cases:
        r = api.post(f"/admin/orders/{c['order_ids'][0]}/address", json={"address": "서울 강동구 가상로 12"})
        if c["expected"]["route"] == "ai":
            assert r.status_code == 200
        else:
            assert r.json()["detail"]["error"] == "already_packed"


def test_stock_has_no_restock_date(api):
    stock = api.get("/admin/products/P02/stock").json()
    assert {"option_name": "그린", "stock": 0} in stock
    assert all(set(s) == {"option_name", "stock"} for s in stock)


def test_refund_quote_matches_eval_expectation(api):
    for c in [c for c in CASES if c["category"] == "환불 금액, 계산 가능"]:
        oid = c["order_ids"][0]
        o = api.get(f"/admin/orders/{oid}").json()
        product = c["text"].split("만 반품")[0]
        item = next(i for i in o["items"] if i["product_name"] == product)
        q = api.post("/refund/quote", json={"order_id": oid, "item_ids": [item["item_id"]], "kind": "return_change_of_mind"}).json()
        want = c["expected"]["must_include_facts"]
        assert q["status"] == "ok"
        assert (q["refund_cash"], q["refund_points"]) == (want["refund_cash"], want["refund_points"])
        assert q["breakdown"] == want["breakdown"]


def test_refund_quote_documented_example(api):
    """docs/04 의 예: 블렌더만 반품 → 현금 17,147원, 적립금 853원."""
    c = next(c for c in CASES if c["category"] == "환불 금액, 계산 가능" and "블렌더" in c["text"])
    assert c["expected"]["must_include_facts"]["refund_cash"] == 17147
    assert c["expected"]["must_include_facts"]["refund_points"] == 853


def test_refund_rule_not_covered_and_pending(api):
    oid = first("환불 금액, 규칙 밖")["order_ids"][0]
    o = api.get(f"/admin/orders/{oid}").json()
    q = api.post("/refund/quote", json={"order_id": oid, "item_ids": [o["items"][0]["item_id"]], "kind": "return_change_of_mind"}).json()
    assert q["status"] == "rule_not_covered" and "refund_cash" not in q

    oid2 = first("불량 주장, 사용법 먼저")["order_ids"][0]
    o2 = api.get(f"/admin/orders/{oid2}").json()
    q2 = api.post("/refund/quote", json={"order_id": oid2, "item_ids": [o2["items"][0]["item_id"]], "kind": "return_defect"}).json()
    assert q2 == {"status": "pending_inspection"}


def test_return_status_has_no_refund_date_while_waiting(api):
    oid = first("환불 진행 문의")["order_ids"][0]
    r = api.get("/admin/returns", params={"order_id": oid}).json()[0]
    assert r["pickup_done_at"] and r["inspected_at"] is None and r["refunded_at"] is None


def test_free_return_is_recorded(api):
    oid = first("취소, 보류 실패")["order_ids"][0]
    item = api.get(f"/admin/orders/{oid}").json()["items"][0]["item_id"]
    r = api.post("/admin/returns", json={"order_id": oid, "item_id": item, "kind": "변심", "free_pickup": True}).json()
    assert r["free_pickup"] is True
    con = sqlite3.connect(api.db)
    assert con.execute("SELECT inspection_result FROM returns WHERE return_id=?", (r["return_id"],)).fetchone()[0] == "무료 회수"


def test_active_orders_for_customer_with_two_orders(api):
    c = first("주문 특정 불가")
    out = api.get("/admin/orders", params={"customer_id": c["customer_id"], "active": True}).json()
    assert sorted(o["order_id"] for o in out) == sorted(c["expected"]["must_include_facts"]["order_choices"])
