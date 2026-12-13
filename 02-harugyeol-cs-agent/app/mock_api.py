"""가짜 API 서버 (docs/04-가짜-API-명세.md).

가상 고객사 하루결의 어드민, 택배, 물류센터, 환불 계산을 흉내 낸다.
실제 시스템의 API 를 본뜬 것이 아니다.

실행: .venv/Scripts/python -m uvicorn app.mock_api:app --port 8100
"""
import os
import sqlite3
import time
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query
from pydantic import BaseModel

from app.refund_rules import quote as refund_quote

ROOT = Path(__file__).resolve().parent.parent
DB_PATH = Path(os.environ.get("HARUGYEOL_DB", ROOT / "data" / "harugyeol.db"))
NOW = datetime(2026, 12, 7, 15, 0)  # 합성 데이터의 기준 시각
MARKETPLACES = ("스마트스토어", "쿠팡")

app = FastAPI(title="하루결 가짜 API (실습용, 가상)")

# 시험용 상태: 실패 넣기와 보류 결과 미리 정하기
FAULTS: dict[str, dict] = {}        # api 묶음 이름 -> {"delay": 초, "fail": bool}
HOLD_RESULTS: dict[str, str] = {}   # order_id -> held / already_shipped


@contextmanager
def db():
    """연결을 열고, 끝나면 커밋하고 반드시 닫는다 (sqlite3 의 with 는 닫아 주지 않는다)."""
    con = sqlite3.connect(DB_PATH)
    con.row_factory = sqlite3.Row
    try:
        yield con
        con.commit()
    finally:
        con.close()


def rows(sql: str, args=()) -> list[dict]:
    with db() as con:
        return [dict(r) for r in con.execute(sql, args).fetchall()]


def one(sql: str, args=()) -> dict | None:
    r = rows(sql, args)
    return r[0] if r else None


def fault(name: str) -> None:
    """실패 넣기 설정이 있으면 지연시키거나 503 을 낸다."""
    f = FAULTS.get(name)
    if not f:
        return
    if f.get("delay"):
        time.sleep(f["delay"])
    if f.get("fail"):
        raise HTTPException(503, {"error": "unavailable", "message": f"{name} 응답 없음 (실패 넣기)"})


def reject(code: str, message: str) -> HTTPException:
    return HTTPException(409, {"error": code, "message": message})


def get_order(order_id: str) -> dict:
    o = one("SELECT * FROM orders WHERE order_id=?", (order_id,))
    if not o:
        raise HTTPException(404, {"error": "order_not_found", "message": "없는 주문번호"})
    o["items"] = rows(
        "SELECT i.*, p.name AS product_name FROM order_items i JOIN products p USING(product_id) WHERE order_id=?",
        (order_id,))
    return o


# ------------------------------------------------------------------ 시험용
class FaultIn(BaseModel):
    api: str          # admin / courier / wms / refund
    delay: float = 0
    fail: bool = False


@app.post("/_test/faults")
def set_fault(f: FaultIn):
    FAULTS[f.api] = {"delay": f.delay, "fail": f.fail}
    return FAULTS


@app.delete("/_test/faults")
def clear_faults():
    FAULTS.clear()
    HOLD_RESULTS.clear()
    return {"ok": True}


class HoldResultIn(BaseModel):
    result: str  # held / already_shipped


@app.post("/_test/wms/{order_id}/hold_result")
def set_hold_result(order_id: str, body: HoldResultIn):
    if body.result not in ("held", "already_shipped"):
        raise HTTPException(422, "result 는 held 또는 already_shipped")
    HOLD_RESULTS[order_id] = body.result
    return {order_id: body.result}


# ------------------------------------------------------------------ 어드민
@app.get("/admin/orders/{order_id}")
def admin_order(order_id: str):
    fault("admin")
    return get_order(order_id)


@app.get("/admin/orders")
def admin_orders(customer_id: str, active: bool = False):
    fault("admin")
    sql = "SELECT order_id, channel, status, ordered_at, items_amount, orderer_name, recipient_name FROM orders WHERE customer_id=?"
    if active:
        sql += " AND status IN ('결제완료','상품준비중','배송중')"
    out = rows(sql + " ORDER BY ordered_at DESC", (customer_id,))
    for o in out:
        o["products"] = [r["name"] for r in rows(
            "SELECT p.name FROM order_items i JOIN products p USING(product_id) WHERE order_id=?", (o["order_id"],))]
    return out


def _check_changeable(o: dict) -> None:
    """취소·주소 변경 공통 조건. 어드민은 출고가 멈췄는지만 본다."""
    if o["channel"] in MARKETPLACES:
        raise reject("marketplace_order", f"{o['channel']} 주문은 해당 플랫폼에서 처리한다")
    if o["status"] in ("배송중", "배송완료"):
        raise reject("already_shipped", "이미 출고된 주문")
    if o["status"] == "취소":
        raise reject("already_cancelled", "이미 취소된 주문")
    if o["status"] == "상품준비중":
        job = one("SELECT * FROM wms_jobs WHERE order_id=?", (o["order_id"],))
        if not job or job["hold_status"] != "보류됨":
            raise reject("wms_not_held", "물류센터에서 출고 보류가 확인되지 않았다")


class CancelIn(BaseModel):
    item_ids: list[str] | None = None


@app.post("/admin/orders/{order_id}/cancel")
def admin_cancel(order_id: str, body: CancelIn | None = None):
    fault("admin")
    o = get_order(order_id)
    _check_changeable(o)
    all_ids = [i["item_id"] for i in o["items"]]
    ids = (body.item_ids if body and body.item_ids else all_ids)
    if any(i not in all_ids for i in ids):
        raise HTTPException(422, "이 주문의 품목이 아니다")
    with db() as con:
        con.executemany("UPDATE order_items SET item_status='취소' WHERE item_id=?", [(i,) for i in ids])
        left = con.execute("SELECT COUNT(*) FROM order_items WHERE order_id=? AND item_status!='취소'", (order_id,)).fetchone()[0]
        if left == 0:
            con.execute("UPDATE orders SET status='취소' WHERE order_id=?", (order_id,))
    return {"order_id": order_id, "cancelled_item_ids": ids, "order_status": "취소" if left == 0 else o["status"]}


class AddressIn(BaseModel):
    address: str


@app.post("/admin/orders/{order_id}/address")
def admin_address(order_id: str, body: AddressIn):
    fault("admin")
    o = get_order(order_id)
    if o["channel"] in MARKETPLACES:
        raise reject("marketplace_order", f"{o['channel']} 주문은 해당 플랫폼에서 처리한다")
    if o["status"] in ("배송중", "배송완료", "취소"):
        raise reject("already_shipped", "주소를 바꿀 수 없는 상태")
    if o["status"] == "상품준비중":
        job = one("SELECT * FROM wms_jobs WHERE order_id=?", (order_id,))
        if job and job["work_status"] not in ("대기", "피킹"):
            raise reject("already_packed", "이미 포장되어 송장이 정해졌다")
    with db() as con:
        con.execute("UPDATE orders SET address=? WHERE order_id=?", (body.address, order_id))
    return {"order_id": order_id, "address": body.address}


@app.get("/admin/products/{product_id}/stock")
def admin_stock(product_id: str):
    fault("admin")
    out = rows("SELECT option_name, stock FROM product_options WHERE product_id=?", (product_id,))
    if not out:
        raise HTTPException(404, {"error": "product_not_found", "message": "없는 상품"})
    return out  # 입고 예정일은 주지 않는다


class ReturnIn(BaseModel):
    order_id: str
    item_id: str
    kind: str  # 변심 / 불량 / 파손 / 오배송 / 교환
    free_pickup: bool = False


@app.post("/admin/returns")
def admin_return_create(body: ReturnIn):
    fault("admin")
    o = get_order(body.order_id)
    if o["channel"] in MARKETPLACES:
        raise reject("marketplace_order", f"{o['channel']} 주문은 해당 플랫폼에서 처리한다")
    if body.item_id not in [i["item_id"] for i in o["items"]]:
        raise HTTPException(422, "이 주문의 품목이 아니다")
    with db() as con:
        n = con.execute("SELECT COUNT(*) FROM returns").fetchone()[0] + 1
        rid = f"R{n:04d}"
        con.execute("INSERT INTO returns VALUES (?,?,?,?,?,?,?,?,?,?)",
                    (rid, body.order_id, body.item_id, body.kind, NOW.strftime("%Y-%m-%d %H:%M"), None, None,
                     "무료 회수" if body.free_pickup else None, None, None))
    return {"return_id": rid, "free_pickup": body.free_pickup}


@app.get("/admin/returns")
def admin_returns(order_id: str):
    fault("admin")
    return rows("SELECT * FROM returns WHERE order_id=? ORDER BY requested_at", (order_id,))


@app.get("/admin/customers/{customer_id}/tickets")
def admin_tickets(customer_id: str, order_id: str | None = Query(None)):
    """이전 문의 조회. 취소 요청 기록 확인과 재문의 수 세기에 쓴다."""
    fault("admin")
    out = rows("SELECT t.ticket_id, t.text, t.created_at, t.status FROM tickets t WHERE t.customer_id=? ORDER BY t.created_at", (customer_id,))
    for t in out:
        t["requests"] = rows("SELECT inquiry_type, intent, order_id FROM ticket_requests WHERE ticket_id=?", (t["ticket_id"],))
    if order_id:
        out = [t for t in out if any(r["order_id"] == order_id for r in t["requests"]) or order_id in (t["text"] or "")]
    return out


# ------------------------------------------------------------------ 택배
@app.get("/courier/tracking/{tracking_no}")
def courier_tracking(tracking_no: str):
    fault("courier")
    if not one("SELECT 1 AS x FROM orders WHERE tracking_no=?", (tracking_no,)):
        raise HTTPException(404, {"error": "tracking_not_found", "message": "없는 송장번호"})
    return rows("SELECT event_at, location, event FROM tracking_events WHERE tracking_no=? ORDER BY event_at", (tracking_no,))


# ------------------------------------------------------------------ 물류센터
@app.get("/wms/jobs/{order_id}")
def wms_job(order_id: str):
    fault("wms")
    job = one("SELECT * FROM wms_jobs WHERE order_id=?", (order_id,))
    if not job:
        raise HTTPException(404, {"error": "job_not_found", "message": "물류센터로 넘어오지 않은 주문"})
    return job


@app.post("/wms/jobs/{order_id}/hold")
def wms_hold(order_id: str):
    """출고 보류 요청. 대기·피킹이면 항상 보류된다. 포장 이후는 미리 정해 둔 결과를 따르고, 없으면 보류된다."""
    fault("wms")
    job = one("SELECT * FROM wms_jobs WHERE order_id=?", (order_id,))
    if not job:
        raise HTTPException(404, {"error": "job_not_found", "message": "물류센터로 넘어오지 않은 주문"})
    if job["work_status"] == "집화":
        return {"result": "already_shipped"}
    result = "held" if job["work_status"] in ("대기", "피킹") else HOLD_RESULTS.get(order_id, "held")
    if result == "held":
        with db() as con:
            con.execute("UPDATE wms_jobs SET hold_status='보류됨' WHERE order_id=?", (order_id,))
    return {"result": result}


# ------------------------------------------------------------------ 환불 계산
class QuoteIn(BaseModel):
    order_id: str
    item_ids: list[str]
    kind: str


@app.post("/refund/quote")
def refund(body: QuoteIn):
    fault("refund")
    o = get_order(body.order_id)
    if o["channel"] in MARKETPLACES:
        return {"status": "rule_not_covered", "reason": f"{o['channel']} 주문의 환불액은 플랫폼이 정한다"}
    inspected = False
    if body.kind == "return_defect":
        r = one("SELECT inspected_at FROM returns WHERE order_id=? AND kind='불량' ORDER BY requested_at DESC", (body.order_id,))
        inspected = bool(r and r["inspected_at"])
    return refund_quote(o, o["items"], body.item_ids, body.kind, inspected=inspected)
