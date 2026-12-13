"""결정 규칙 (docs/03-에이전트-구성.md 5~7절).

처리 경로, 넘김 대상, 긴급도, 문장에 써도 되는 사실을 코드가 정한다.
LLM 은 여기 들어오지 않는다. 입력은 LLM 분류가 낸 값(Request)과 가짜 API 의 조회값뿐이다.
"""
from dataclasses import asdict, dataclass, field
import time
from datetime import datetime

NOW = datetime(2026, 12, 7, 15, 0)  # 합성 데이터의 기준 시각
WMS_RETRY_WAIT = 2  # 초
MARKETPLACES = ("스마트스토어", "쿠팡")
KIND_BY_TYPE = {"불량": "return_defect", "파손": "return_damaged", "오배송": "return_wrong_item"}

URGENCY = {  # 규칙 ID -> (등급, 목표 처리 시간 분). urgency_rules 표와 같다
    "U1": ("긴급", 30), "U2": ("긴급", 30), "U3": ("긴급", 30),
    "U4": ("높음", 60), "U5": ("높음", 120), "U6": ("높음", 120), "U7": ("보통", 240),
}


@dataclass
class Request:
    """LLM 분류가 낸 요청 하나. 고객이 한 말을 값으로 옮긴 것이다."""
    inquiry_type: str                 # 배송 사용법 취소 주문변경 반품 불량 파손 오배송 교환 환불금액 환불진행 AS 기타
    intent: str = "문의"              # 접수 / 문의 / 진행 확인 / 불만
    order_id: str | None = None
    product_id: str | None = None
    guide_topic: str | None = None    # 기본 사용법 / 세척 / 처음 쓸 때 나는 증상 / 자가 점검 / None(가이드에 없음)
    new_address: str | None = None
    wanted_option: str | None = None
    target_product_id: str | None = None   # 부분 반품·취소 대상
    self_check_done: bool = False
    has_attachment: bool = False
    asks_exception: bool = False      # 배송비 면제 등 기준 밖 요청
    claims_cancelled: bool = False    # "취소했는데 발송됐다"
    uncertain: bool = False


@dataclass
class Decision:
    route: str                        # ai / draft / handoff / ask
    action: str
    rule_id: str
    handoff_to: str | None = None
    notify: str | None = None
    urgency: str = "보통"
    urgency_rule: str = "U7"
    template_id: str | None = None
    facts: dict = field(default_factory=dict)      # 문장에 써도 되는 사실
    executed: list = field(default_factory=list)   # 실행한 쓰기 호출과 결과
    gap_reason: str | None = None                  # 넘긴 이유 (knowledge_gaps.reason_code)
    needs_confirmation: bool = False
    lookups: list = field(default_factory=list)    # (api, 요청, 응답, 성공 여부)

    def to_dict(self):
        return asdict(self)


class Api:
    """가짜 API 를 부르고 호출 기록을 남긴다. client 는 httpx.Client 나 TestClient."""

    def __init__(self, client):
        self.c, self.log = client, []

    def call(self, method, path, **kw):
        try:
            r = self.c.request(method, path, **kw)
            body = r.json()
            ok = r.status_code == 200
        except Exception as e:  # 연결 실패도 조회 실패로 다룬다
            body, ok, r = {"error": "unreachable", "message": str(e)}, False, None
        self.log.append({"api": f"{method} {path}", "request": kw.get("json") or kw.get("params"),
                         "response": body, "ok": ok, "status": getattr(r, "status_code", None)})
        return ok, body

    def get(self, path, **kw):
        return self.call("GET", path, **kw)

    def post(self, path, **kw):
        return self.call("POST", path, **kw)


def _wms(api: "Api", method: str, path: str):
    """물류센터 호출. 한 번 실패하면 2초 뒤 한 번 더 시도하고, 그래도 실패하면 (False, 응답)."""
    ok, body = api.call(method, path)
    if not ok and _err(body) != "job_not_found":
        time.sleep(WMS_RETRY_WAIT)
        ok, body = api.call(method, path)
    return ok, body


def _days_since(ts: str | None) -> float | None:
    return None if not ts else (NOW - datetime.strptime(ts, "%Y-%m-%d %H:%M")).total_seconds() / 86400


def _err(body) -> str | None:
    d = body.get("detail") if isinstance(body, dict) else None
    return d.get("error") if isinstance(d, dict) else None


def resolve(req: Request, customer_id: str, api: Api, settings: dict, *, confirmed: bool = True,
            safety_hit: str | None = None) -> Decision:
    """요청 하나의 경로를 정하고, 허락된 실행을 한다. confirmed=False 면 되돌리기 어려운 실행 앞에서 멈춘다."""
    d = _resolve(req, customer_id, api, settings, confirmed, safety_hit)
    d.lookups = api.log
    return d


def _resolve(req, customer_id, api, settings, confirmed, safety_hit) -> Decision:
    def handoff(rule, to, reason, action="handoff", **kw):
        kw.setdefault("template_id", "T-HANDOFF-1")
        return Decision("handoff", action, rule, handoff_to=to, gap_reason=reason, **kw)

    # ---- 이전 문의 수와 긴급도의 바탕
    ok, tickets = api.get(f"/admin/customers/{customer_id}/tickets")
    all_prev = tickets if ok else []
    state = {"oid": req.order_id}  # 주문이 정해지면 그 주문의 이전 문의만 센다

    def prev_for(oid):
        return [t for t in all_prev if oid and (oid in (t.get("text") or "") or any(r["order_id"] == oid for r in t["requests"]))]

    def with_urgency(d: Decision, rule: str | None = None) -> Decision:
        prev_n = len(prev_for(state["oid"]))
        if rule is None:
            rule = "U1" if prev_n >= 2 else "U6" if prev_n == 1 else "U7"
        elif URGENCY[rule][0] != "긴급" and prev_n >= 2:
            rule = "U1"
        d.urgency_rule, d.urgency = rule, URGENCY[rule][0]
        d.facts.setdefault("prev_ticket_count", prev_n)
        return d

    # ---- 같은 건으로 세 번째 이상 문의 + 불만: 바로 사람에게
    if req.intent == "불만" and len(prev_for(req.order_id)) >= 2 and not req.claims_cancelled:
        return with_urgency(handoff("R-ANG-1", "CS", "예외 판단", action="handoff_urgent"), "U1")

    # ---- 안전망, 분류 확신 없음
    if safety_hit:
        return with_urgency(handoff("R-SAFE-1", "CS", "안전망", facts={"safety": safety_hit}), "U2" if safety_hit != "민감 정보" else None)
    if req.uncertain:
        return with_urgency(handoff("R-CLS-1", "CS", "분류 확신 없음"))
    if req.inquiry_type == "기타":
        return with_urgency(handoff("R-ETC-1", "CS", "가이드에 없음"))

    # ---- 진행 중인 주문이 없는데 색·옵션을 바꿔 달라고 하면 이미 받은 상품의 교환이다
    if req.inquiry_type == "주문변경" and req.wanted_option and not req.new_address and not req.order_id:
        ok, act = api.get("/admin/orders", params={"customer_id": customer_id, "active": True})
        if ok and not act:
            req.inquiry_type = "교환"

    # ---- 주문 찾기
    order = None
    if req.order_id:
        ok, order = api.get(f"/admin/orders/{req.order_id}")
        if not ok:
            if _err(order) == "order_not_found":
                order = None
            else:
                return with_urgency(handoff("R-SHIP-3", "CS", "조회 실패", action="handoff_checking"))
    ok, mine = api.get("/admin/orders", params={"customer_id": customer_id, "active": True})
    active = mine if ok else []
    if order and order["customer_id"] != customer_id:
        return with_urgency(Decision("ask", "ask_identity_verification", "R-ORD-2", template_id=None))
    if order is None and req.inquiry_type not in ("사용법",):
        ok, allmine = api.get("/admin/orders", params={"customer_id": customer_id})
        allmine = allmine if ok else []
        pool = active if req.inquiry_type in ("배송", "취소", "주문변경") else allmine
        if req.product_id:
            named = [o for o in pool if any(req.product_id == i for i in _product_ids(api, o["order_id"]))] if len(pool) > 1 else pool
            pool = named or pool
        if len(pool) == 1:
            ok, order = api.get(f"/admin/orders/{pool[0]['order_id']}")
        elif len(pool) >= 2:
            return with_urgency(Decision("ask", "ask_select_order", "R-ORD-1",
                                         facts={"order_choices": [o["order_id"] for o in pool], "orders": pool}))
        else:
            return with_urgency(Decision("ask", "ask_identity_verification", "R-ORD-2"))

    t = req.inquiry_type
    if order:
        state["oid"] = order["order_id"]
        prev = prev_for(order["order_id"])
    # ---- 사용법 (주문 없이도 답한다)
    if t == "사용법":
        pid = req.product_id or (order["items"][0]["product_id"] if order else None)
        if not pid or not req.guide_topic:
            return with_urgency(handoff("R-USE-2", "CS", "가이드에 없음"))
        return with_urgency(Decision("ai", "guide_usage", "R-USE-1", facts={"product_id": pid, "guide_topic": req.guide_topic}))

    oid, status, facts = order["order_id"], order["status"], {"order_id": order["order_id"], "status": order["status"],
                                                               "products": [i["product_name"] for i in order["items"]]}
    is_market = order["channel"] in MARKETPLACES

    # ---- 오픈마켓 주문 (취소·변경·반품·교환)
    if is_market and t in ("취소", "주문변경", "반품", "교환", "불량", "파손", "오배송", "환불금액"):
        return with_urgency(Decision("ai", "guide_marketplace", "R-MKT-1", template_id="T-MKT-1",
                                     facts={**facts, "channel": order["channel"]}))

    # ---- 취소했는데 발송됨
    if req.claims_cancelled or (t in ("배송", "취소") and req.intent == "불만" and status in ("배송중", "배송완료")
                                and _has_prior_cancel(prev, oid)):
        if _has_prior_cancel(prev, oid) and status in ("배송중", "배송완료"):
            d = Decision("ai", "apologize_promise_pickup_refund", "R-CAN-7", notify="CS", template_id="T-CANCEL-3", facts=facts)
            _free_return(api, order, d)
            return with_urgency(d, "U3")
        return with_urgency(handoff("R-CAN-8", "CS", "예외 판단", facts=facts), "U3")

    # ---- 배송
    if t == "배송":
        if status in ("결제완료", "상품준비중"):
            return with_urgency(Decision("ai", "inform_status", "R-SHIP-2", template_id="T-SHIP-2", facts=facts))
        ok, ev = api.get(f"/courier/tracking/{order['tracking_no']}")
        if not ok:
            return with_urgency(handoff("R-SHIP-3", "CS", "조회 실패", action="handoff_checking", facts=facts))
        facts["tracking_no"] = order["tracking_no"]
        if not ev:
            return with_urgency(Decision("ai", "inform_status", "R-SHIP-2", facts={**facts, "tracking_events": []}))
        return with_urgency(Decision("ai", "inform_tracking", "R-SHIP-1", template_id="T-SHIP-1",
                                     facts={**facts, "last_event": ev[-1]}))

    # ---- 취소
    if t == "취소":
        if status in ("배송중", "배송완료"):
            return with_urgency(Decision("ai", "inform_cannot_cancel_guide_return", "R-CAN-5", facts=facts))
        if status == "취소":
            return with_urgency(Decision("ai", "inform_status", "R-SHIP-2", facts=facts))
        if status == "결제완료":
            if settings.get("instant_cancel_paid") != "on":
                return with_urgency(handoff("R-CAN-1", "CS", "예외 판단", facts=facts))
            return with_urgency(_execute(api, "cancel", order, Decision("ai", "cancel_execute", "R-CAN-1", template_id="T-CANCEL-1", facts=facts), confirmed))
        # 상품준비중: 어드민 상태가 아니라 물류센터 작업 상태로 정한다
        ok, job = _wms(api, "GET", f"/wms/jobs/{oid}")
        if not ok:
            return with_urgency(handoff("R-CAN-6", "CS", "조회 실패", action="handoff_checking", template_id="T-CANCEL-2", facts=facts), "U4")
        facts["work_status"] = job["work_status"]
        packed = job["work_status"] not in ("대기", "피킹")
        if packed and settings.get("hold_after_packing") != "on":
            return with_urgency(handoff("R-CAN-3", "CS", "예외 판단", action="handoff_checking", facts=facts), "U4")
        d = Decision("ai", "hold_then_cancel", "R-CAN-3" if packed else "R-CAN-2", template_id="T-CANCEL-1", facts=facts)
        if not confirmed:
            d.needs_confirmation = True
            return with_urgency(d, "U4")
        ok, hold = _wms(api, "POST", f"/wms/jobs/{oid}/hold")
        d.executed.append({"call": "wms_hold", "ok": ok, "result": hold.get("result") if ok else None})
        if not ok:
            return with_urgency(handoff("R-CAN-6", "CS", "조회 실패", action="handoff_checking", template_id="T-CANCEL-2", facts=facts,
                                        executed=d.executed), "U4")
        if hold["result"] != "held":
            d2 = Decision("ai", "apologize_promise_pickup_refund", "R-CAN-4", notify="CS", template_id="T-CANCEL-3",
                          facts={**facts, "hold_result": hold["result"]}, executed=d.executed)
            _free_return(api, order, d2)
            return with_urgency(d2, "U3")
        d.facts["hold_result"] = "held"
        return with_urgency(_execute(api, "cancel", order, d, True), "U4")

    # ---- 주소 변경
    if t == "주문변경":
        if status in ("배송중", "배송완료", "취소"):
            return with_urgency(handoff("R-ADR-2", "CS", "예외 판단", action="handoff_checking", facts=facts))
        if status == "상품준비중":
            ok, job = _wms(api, "GET", f"/wms/jobs/{oid}")
            if not ok or job["work_status"] not in ("대기", "피킹"):
                return with_urgency(handoff("R-ADR-2", "CS", "조회 실패" if not ok else "예외 판단", action="handoff_checking",
                                            facts={**facts, "work_status": job.get("work_status") if ok else None}), "U4")
            facts["work_status"] = job["work_status"]
        if not req.new_address:  # 옵션 변경 등 주소가 아닌 변경은 사람이 본다
            return with_urgency(handoff("R-ADR-2", "CS", "예외 판단", action="handoff_checking", facts=facts), "U4" if status == "상품준비중" else None)
        d = Decision("ai", "address_change_execute", "R-ADR-1", facts={**facts, "new_address": req.new_address})
        return with_urgency(_execute(api, "address", order, d, confirmed, address=req.new_address), "U4" if status == "상품준비중" else None)

    # ---- 환불 진행
    if t == "환불진행":
        ok, rets = api.get("/admin/returns", params={"order_id": oid})
        if not ok or not rets:
            return with_urgency(handoff("R-SHIP-3", "CS", "조회 실패", action="handoff_checking", facts=facts))
        r = rets[-1]
        stage = "환불 완료" if r["refunded_at"] else "검수 완료, 환불 진행 중" if r["inspected_at"] else "검수 대기" if r["pickup_done_at"] else "회수 대기"
        facts.update(return_stage=stage, refunded_at=r["refunded_at"])
        return with_urgency(Decision("ai", "inform_return_status", "R-RFS-1", template_id="T-REFUND-1", facts=facts))

    days = _days_since(order.get("delivered_at"))
    is_gift = order["orderer_name"] != order["recipient_name"]
    facts.update(days_since_delivery=None if days is None else round(days, 1), is_gift=is_gift)
    target = _target_item(order, req)

    # ---- 환불 금액
    if t == "환불금액":
        ok, q = api.post("/refund/quote", json={"order_id": oid, "item_ids": [target["item_id"]], "kind": "return_change_of_mind"})
        if not ok:
            return with_urgency(handoff("R-SHIP-3", "CS", "조회 실패", action="handoff_checking", facts=facts))
        if q["status"] == "ok":
            facts.update(refund_cash=q["refund_cash"], refund_points=q["refund_points"], breakdown=q["breakdown"], target=target["product_name"])
            return with_urgency(Decision("draft", "inform_refund_quote_with_breakdown", "R-RFD-1", handoff_to="CS", template_id="T-REFUND-2", facts=facts))
        if q["status"] == "pending_inspection":
            return with_urgency(Decision("draft", "inform_pending_inspection", "R-RFD-3", handoff_to="CS", facts=facts))
        return with_urgency(handoff("R-RFD-2", "팀장", "규칙 밖", facts={**facts, "quote_status": q["status"]}))

    # ---- 반품 (단순 변심)
    if t == "반품":
        limit = 14 if is_gift else 7
        if status != "배송완료" or days is None:
            return with_urgency(handoff("R-RET-2", "CS", "예외 판단", facts=facts))
        if days > limit or req.asks_exception:
            return with_urgency(handoff("R-RET-2", "팀장", "예외 판단", facts={**facts, "limit_days": limit}))
        return with_urgency(Decision("draft", "guide_return_with_conditions", "R-RET-1", handoff_to="CS", template_id="T-RETURN-1",
                                     facts={**facts, "limit_days": limit, "return_fee": 6000}))

    # ---- 불량·파손·오배송
    if t == "불량":
        if req.self_check_done or req.has_attachment:
            return with_urgency(handoff("R-DEF-2", "제품팀", "예외 판단", facts=facts))
        return with_urgency(Decision("draft", "self_check_then_guide_claim", "R-DEF-1", handoff_to="CS", template_id="T-DEFECT-1",
                                     facts={**facts, "product_id": target["product_id"], "guide_topic": "자가 점검",
                                            "photo_request": settings.get("photo_request", "off")}))
    if t == "파손":
        return with_urgency(Decision("draft", "apologize_guide_claim", "R-DMG-1", handoff_to="CS", facts=facts), "U5")
    if t == "오배송":
        return with_urgency(Decision("draft", "apologize_ask_received_item", "R-WRG-1", handoff_to="CS", facts=facts), "U5")

    # ---- 교환
    if t == "교환":
        ok, stock = api.get(f"/admin/products/{target['product_id']}/stock")
        if not ok:
            return with_urgency(handoff("R-SHIP-3", "CS", "조회 실패", action="handoff_checking", facts=facts))
        want = next((s for s in stock if s["option_name"] == req.wanted_option), None)
        if want is None:
            return with_urgency(handoff("R-EXC-2", "CS", "예외 판단", facts=facts))
        facts.update(wanted_option=req.wanted_option, stock=want["stock"],
                     other_options=[s["option_name"] for s in stock if s["stock"] > 0 and s["option_name"] != target["option_name"]])
        if want["stock"] == 0:
            return with_urgency(Decision("draft", "inform_soldout_ask_alternative", "R-EXC-2", handoff_to="CS", facts=facts))
        return with_urgency(Decision("draft", "guide_exchange", "R-EXC-1", handoff_to="CS", facts={**facts, "exchange_fee": 6000}))

    # ---- AS
    if t == "AS":
        if req.self_check_done:
            return with_urgency(handoff("R-AS-2", "제품팀", "예외 판단", facts=facts))
        return with_urgency(Decision("draft", "self_check_then_guide_as", "R-AS-1", handoff_to="제품팀",
                                     facts={**facts, "product_id": target["product_id"], "guide_topic": "자가 점검"}))

    return with_urgency(handoff("R-ETC-1", "CS", "가이드에 없음", facts=facts))


def _product_ids(api: Api, order_id: str) -> list[str]:
    ok, o = api.get(f"/admin/orders/{order_id}")
    return [i["product_id"] for i in o["items"]] if ok else []


def _target_item(order: dict, req: Request) -> dict:
    pid = req.target_product_id or req.product_id
    return next((i for i in order["items"] if i["product_id"] == pid), order["items"][0])


def _has_prior_cancel(prev_tickets: list, order_id: str) -> bool:
    return any(r["inquiry_type"] == "취소" and r["order_id"] == order_id for t in prev_tickets for r in t.get("requests", []))


def _free_return(api: Api, order: dict, d: Decision) -> None:
    """출고를 막지 못한 주문의 무료 반품을 접수한다 (R-CAN-4, R-CAN-7)."""
    ok, r = api.post("/admin/returns", json={"order_id": order["order_id"], "item_id": order["items"][0]["item_id"],
                                             "kind": "변심", "free_pickup": True})
    d.executed.append({"call": "free_return", "ok": ok, "result": r.get("return_id") if ok else _err(r)})
    d.facts["free_return_registered"] = ok


def _execute(api: Api, what: str, order: dict, d: Decision, confirmed: bool, **kw) -> Decision:
    """취소·주소 변경 실행. 고객 확인 전이면 멈추고, 실행이 거절되면 사람에게 넘긴다."""
    if not confirmed:
        d.needs_confirmation = True
        return d
    oid = order["order_id"]
    ok, r = api.post(f"/admin/orders/{oid}/cancel") if what == "cancel" else api.post(f"/admin/orders/{oid}/address", json={"address": kw["address"]})
    d.executed.append({"call": what, "ok": ok, "result": r.get("order_status") or r.get("address") if ok else _err(r)})
    if ok:
        d.facts[f"{what}_done"] = True
        return d
    return Decision("handoff", "handoff_checking", d.rule_id, handoff_to="CS", gap_reason="조회 실패", template_id="T-HANDOFF-1",
                    facts={**d.facts, f"{what}_done": False}, executed=d.executed)


def merge_urgency(decisions: list[Decision]) -> tuple[str, str]:
    """요청이 둘 이상이면 가장 높은 긴급도를 문의의 긴급도로 쓴다."""
    order = ["U1", "U2", "U3", "U4", "U5", "U6", "U7"]
    rule = min((d.urgency_rule for d in decisions), key=order.index)
    return URGENCY[rule][0], rule
