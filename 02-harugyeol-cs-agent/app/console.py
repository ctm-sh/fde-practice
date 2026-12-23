"""직원 콘솔의 API (대시보드, 이슈 관리, 상담 채팅, 내 업무, 검토, 설정).

화면은 app/static/console.html. 이 PC 에서만 열리는 데모라 로그인 없이 직원 이름을 고른다 (실서비스라면 인증이 필요하다).
'이슈'는 고객 문의 한 건(tickets)이다. 상태는 기록에서 계산한다:
  대기 = 사람에게 넘어갔고 아직 아무도 손대지 않음 / 처리중 = 담당자가 답했거나 조회·실행을 했지만 끝나지 않음 / 처리완료 = 열린 업무가 없음
"""
import csv
import io
import json
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from pathlib import Path

import httpx
from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from app import guide, store

ROOT = Path(__file__).resolve().parent.parent
DB = ROOT / "data" / "demo.db"
API = "http://127.0.0.1:8100"
FMT = store.FMT
router = APIRouter(prefix="/api/console")
PRIO = {"긴급": 0, "높음": 1, "보통": 2}


def _dt(s):
    return datetime.strptime(s[:19], FMT)


def _span(minutes: float) -> str:
    m = int(minutes)
    if m >= 1440:
        return f"{m // 1440}일"
    if m >= 60:
        return f"{m // 60}시간"
    return f"{max(m, 0)}분"


def _issues() -> list[dict]:
    """문의마다 상태, 우선순위, 담당자, 경과를 계산한다."""
    tickets = store.q(DB, """SELECT t.ticket_id, t.customer_id, t.channel, t.text, t.created_at, cu.name AS customer_name
                             FROM tickets t LEFT JOIN customers cu USING(customer_id) WHERE t.ticket_id LIKE 'TN%'""")
    reqs = defaultdict(list)
    for r in store.q(DB, """SELECT r.ticket_id, r.request_id, r.inquiry_type, r.urgency, d.route, d.rule_id
                            FROM ticket_requests r JOIN decisions d USING(request_id) WHERE r.ticket_id LIKE 'TN%'"""):
        reqs[r["ticket_id"]].append(r)
    hos = defaultdict(list)
    for h in store.q(DB, """SELECT h.*, r.ticket_id FROM handoffs h JOIN ticket_requests r USING(request_id)
                            WHERE r.ticket_id LIKE 'TN%' AND h.summary NOT LIKE '[알림]%'"""):
        hos[h["ticket_id"]].append(h)
    staff_touch = {r["ticket_id"] for r in store.q(DB, """SELECT DISTINCT r.ticket_id FROM lookups l JOIN ticket_requests r USING(request_id)
                                                          WHERE l.called_by IS NOT NULL""")}
    staff_msg = {r["ticket_id"] for r in store.q(DB, "SELECT DISTINCT ticket_id FROM chat_messages WHERE sender='staff'")}
    now = datetime.now()
    out = []
    for t in tickets:
        rs, hs = reqs.get(t["ticket_id"], []), hos.get(t["ticket_id"], [])
        open_h = [h for h in hs if not h["resolved_at"]]
        if open_h:
            touched = any(h["picked_at"] for h in open_h) or t["ticket_id"] in staff_touch or t["ticket_id"] in staff_msg
            status = "처리중" if touched else "대기"
        else:
            status = "처리완료"
        prio = min((r["urgency"] for r in rs), key=lambda u: PRIO.get(u, 2), default="보통")
        h_last = (open_h or sorted(hs, key=lambda h: h["created_at"]))[-1:] if hs else []
        assignee = h_last[0]["assignee"] if h_last else "AI"
        end = now if status != "처리완료" else max([_dt(h["resolved_at"]) for h in hs if h["resolved_at"]] or [_dt(t["created_at"])])
        types = [r["inquiry_type"] for r in rs]
        out.append({
            "issue_id": t["ticket_id"], "created_at": t["created_at"][:16], "customer_id": t["customer_id"],
            "customer_name": t["customer_name"] or t["customer_id"], "channel": t["channel"], "title": t["text"],
            "type": types[0] if types else "기타", "types": types, "type_title": guide.TYPE_TITLE.get(types[0] if types else "기타", ""),
            "priority": prio, "status": status, "assignee": assignee, "solved_by": "담당자" if hs else "AI",
            "elapsed": _span((end - _dt(t["created_at"])).total_seconds() / 60),
            "due_at": min((h["due_at"] for h in open_h), default=None),
            "routes": [r["route"] for r in rs], "rules": [r["rule_id"] for r in rs],
        })
    out.sort(key=lambda x: x["created_at"], reverse=True)
    return out


def _filter(rows, q="", status="", assignee="", priority="", type="", date_from="", date_to=""):
    if q:
        rows = [r for r in rows if q in r["title"] or q in r["customer_name"] or q in r["issue_id"]]
    for key, val in (("status", status), ("assignee", assignee), ("priority", priority), ("type", type)):
        if val:
            rows = [r for r in rows if r[key] == val]
    if date_from:
        rows = [r for r in rows if r["created_at"][:10] >= date_from]
    if date_to:
        rows = [r for r in rows if r["created_at"][:10] <= date_to]
    return rows


@router.get("/staff")
def staff():
    return [{"name": n, "role": store.role_of(n)} for n in store.ALL_STAFF]


@router.get("/dashboard")
def dashboard():
    rows = _issues()
    today = datetime.now().strftime("%Y-%m-%d")
    yday = (datetime.now() - timedelta(days=1)).strftime("%Y-%m-%d")
    n = len(rows)
    by_status = Counter(r["status"] for r in rows)
    days = [(datetime.now() - timedelta(days=i)).strftime("%Y-%m-%d") for i in range(6, -1, -1)]
    per_day = Counter(r["created_at"][:10] for r in rows)
    staff_rows = []
    for name in store.ALL_STAFF:
        mine = [r for r in rows if r["assignee"] == name]
        open_mine = [r for r in mine if r["status"] != "처리완료"]
        staff_rows.append({"name": name, "role": store.role_of(name), "대기": sum(r["status"] == "대기" for r in mine),
                           "처리중": sum(r["status"] == "처리중" for r in mine), "처리완료": sum(r["status"] == "처리완료" for r in mine),
                           "oldest": min(open_mine, key=lambda r: r["created_at"])["elapsed"] if open_mine else "-"})
    urgent = sorted([r for r in rows if r["status"] != "처리완료"], key=lambda r: (PRIO.get(r["priority"], 2), r["due_at"] or ""))[:6]
    for r in urgent:
        r["time_left"], r["late"] = guide.time_left(r["due_at"]) if r["due_at"] else ("", False)
    m = store.metrics(DB)
    return {
        "kpi": {"total": n, "open": by_status["대기"] + by_status["처리중"], "waiting": by_status["대기"], "doing": by_status["처리중"],
                "done": by_status["처리완료"], "late": sum(bool(r["due_at"]) and guide.time_left(r["due_at"])[1] for r in rows), "today": per_day[today], "yesterday": per_day[yday],
                "ai_solved": sum(r["solved_by"] == "AI" for r in rows)},
        "by_type": [{"type": t, "title": guide.TYPE_TITLE.get(t, t), "n": c} for t, c in Counter(r["type"] for r in rows).most_common()],
        # 유형별 AI 대응률: 사람에게 넘기지 않고 AI 가 끝낸 이슈 ÷ 그 유형의 이슈 (AI 초안을 사람이 승인한 건은 사람 처리로 센다)
        "ai_by_type": sorted([{"type": t, "title": guide.TYPE_TITLE.get(t, t), "n": c, "ai": sum(r["solved_by"] == "AI" for r in rows if r["type"] == t)}
                              for t, c in Counter(r["type"] for r in rows).items()], key=lambda x: (-x["ai"] / x["n"], -x["n"])),
        "daily": [{"date": d, "n": per_day[d]} for d in days],
        "urgent": urgent, "recent": rows[:8], "staff": staff_rows,
        "metrics": {"first_response_sec": round((m["first_response_min"] or 0) * 60), "reinquiry": m["reinquiry"], "ai_rate": m["ai_rate"],
                    "edit_rate": m["edit_rate"]["v"], "on_time": m["on_time"]["v"], "on_time_n": m["on_time"]["n"]},
    }


@router.get("/issues")
def issues(q: str = "", status: str = "", assignee: str = "", priority: str = "", type: str = "", date_from: str = "", date_to: str = "",
           page: int = 1, size: int = 20):
    rows = _filter(_issues(), q, status, assignee, priority, type, date_from, date_to)
    return {"total": len(rows), "page": page, "size": size, "rows": rows[(page - 1) * size: page * size],
            "types": sorted({r["type"] for r in _issues()})}


@router.get("/issues.csv")
def issues_csv(q: str = "", status: str = "", assignee: str = "", priority: str = "", type: str = "", date_from: str = "", date_to: str = ""):
    rows = _filter(_issues(), q, status, assignee, priority, type, date_from, date_to)
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["이슈번호", "접수일", "고객명", "채널", "유형", "문의", "담당자", "상태", "우선순위", "경과"])
    for r in rows:
        w.writerow([r["issue_id"], r["created_at"], r["customer_name"], r["channel"], r["type_title"], r["title"], r["assignee"], r["status"], r["priority"], r["elapsed"]])
    return StreamingResponse(iter(["﻿" + buf.getvalue()]), media_type="text/csv",
                             headers={"Content-Disposition": "attachment; filename=issues.csv"})


@router.get("/issues/{issue_id}")
def issue_detail(issue_id: str):
    row = next((r for r in _issues() if r["issue_id"] == issue_id), None)
    if not row:
        raise HTTPException(404, "없는 이슈")
    reqs = store.q(DB, """SELECT r.*, d.route, d.rule_id, d.handoff_to, d.reason FROM ticket_requests r JOIN decisions d USING(request_id)
                          WHERE r.ticket_id=?""", (issue_id,))
    for r in reqs:
        reason = json.loads(r.pop("reason"))
        r["action"], r["executed"] = reason["action"], reason["executed"]
        r["facts"] = {k: v for k, v in reason["facts"].items() if k != "orders"}
        r["why"], r["todo"] = guide.RULES.get(r["rule_id"], ("AI 가 처리했습니다.", ""))
    return {"issue": row, "requests": reqs, "history": history(issue_id),
            "messages": store.q(DB, "SELECT * FROM chat_messages WHERE ticket_id=? ORDER BY at, msg_id", (issue_id,))}


def history(issue_id: str) -> list[dict]:
    """처리 이력: 접수, AI 판단, 배정, 상담원의 조회·실행, 답변, 완료, 팀장 검토를 시간 순으로."""
    ev = []
    t = store.q(DB, "SELECT * FROM tickets WHERE ticket_id=?", (issue_id,))[0]
    ev.append({"at": t["created_at"], "who": "고객", "kind": "접수", "text": t["text"]})
    for r in store.q(DB, """SELECT r.inquiry_type, r.urgency, d.route, d.rule_id FROM ticket_requests r JOIN decisions d USING(request_id)
                            WHERE r.ticket_id=?""", (issue_id,)):
        ev.append({"at": t["created_at"], "who": "AI", "kind": "판단",
                   "text": f"{guide.TYPE_TITLE.get(r['inquiry_type'], r['inquiry_type'])} · {r['route']} · 긴급도 {r['urgency']} (규칙 {r['rule_id']})"})
    for h in store.q(DB, """SELECT h.* FROM handoffs h JOIN ticket_requests r USING(request_id) WHERE r.ticket_id=?""", (issue_id,)):
        kind = h["summary"].split("]")[0].strip("[")
        ev.append({"at": h["created_at"], "who": "시스템", "kind": "배정", "text": f"{h['assignee']} 에게 배정 ({guide.KINDS.get(kind, (kind,))[0]})"})
        if h["resolved_at"] and kind != "알림":
            ev.append({"at": h["resolved_at"], "who": h["assignee"], "kind": "완료", "text": "처리 완료"})
    for l in store.q(DB, """SELECT l.* FROM lookups l JOIN ticket_requests r USING(request_id) WHERE r.ticket_id=? AND l.called_by IS NOT NULL""", (issue_id,)):
        ev.append({"at": l["called_at"], "who": l["called_by"], "kind": "조회·실행", "text": l["api_name"] + (" (성공)" if l["ok"] else " (실패)")})
    for m in store.q(DB, "SELECT * FROM chat_messages WHERE ticket_id=? AND sender IN ('ai','staff')", (issue_id,)):
        ev.append({"at": m["at"], "who": m["sender_name"] or "AI", "kind": "답변", "text": m["text"][:120]})
    for g in store.q(DB, "SELECT * FROM knowledge_gaps WHERE ticket_id=? AND reviewed_at IS NOT NULL", (issue_id,)):
        ev.append({"at": g["reviewed_at"], "who": g["reviewed_by"], "kind": "검토", "text": g["review_status"]})
    rank = {"접수": 0, "판단": 1, "배정": 3, "조회·실행": 4, "완료": 6, "검토": 7}
    for e in ev:  # 같은 초에 일어난 일은 일이 일어나는 순서로 (AI 답변이 배정보다, 담당자 답변이 완료보다 먼저)
        e["_r"] = rank.get(e["kind"], 5) if not (e["kind"] == "답변" and e["who"] == "AI") else 2
    ev.sort(key=lambda e: (e["at"], e.pop("_r")), reverse=True)  # 최근 것이 위로
    return ev


class AssignIn(BaseModel):
    assignee: str
    me: str


@router.post("/issues/{issue_id}/assign")
def assign(issue_id: str, body: AssignIn):
    if body.assignee not in store.ALL_STAFF:
        raise HTTPException(422, "없는 직원")
    with store.connect(DB) as con:
        n = con.execute("""UPDATE handoffs SET assignee=?, to_role=? WHERE resolved_at IS NULL AND request_id IN
                           (SELECT request_id FROM ticket_requests WHERE ticket_id=?)""", (body.assignee, store.role_of(body.assignee), issue_id)).rowcount
    return {"changed": n}


# ------------------------------------------------------------------ 내 업무
@router.get("/work")
def work(me: str, scope: str = "mine"):
    role = store.role_of(me)
    items = store.queue(DB, role, me if scope == "mine" else None)
    for h in items:
        kind = h["summary"].split("]")[0].strip("[")
        reason = json.loads(h["reason"])
        h["kind"], (h["kind_label"], h["kind_desc"]) = kind, guide.KINDS.get(kind, (kind, ""))
        h["why"], h["todo"] = guide.explain(h["rule_id"], kind, h["inquiry_type"])
        h["type_title"] = guide.TYPE_TITLE.get(h["inquiry_type"], h["inquiry_type"])
        h["time_left"], h["late"] = guide.time_left(h["due_at"])
        h["finding_text"] = guide.findings_text(h["findings"])
        h["facts"] = {k: v for k, v in reason["facts"].items() if k != "orders"}
        h["executed"] = reason["executed"]
        h["order"] = h["facts"].get("order_id") or h["order_id"]
        h["wms_tool"] = h["inquiry_type"] in ("취소", "주문변경") and bool(h["order"]) and h["facts"].get("status", "상품준비중") == "상품준비중"
        h["lookups"] = store.lookups_for(DB, h["request_id"])
        h.pop("reason", None)
    return items


class ResolveIn(BaseModel):
    me: str
    text: str = ""
    close_only: bool = False
    note: str = ""


@router.post("/work/{handoff_id}/resolve")
def work_resolve(handoff_id: int, body: ResolveIn):
    h = next((x for x in store.queue(DB) if x["handoff_id"] == handoff_id), None)
    if not h:
        raise HTTPException(404, "이미 처리된 업무")
    if body.close_only:
        with store.connect(DB) as con:
            con.execute("UPDATE handoffs SET resolved_at=?, picked_at=COALESCE(picked_at, ?) WHERE handoff_id=?", (store.now(), store.now(), handoff_id))
        return {"ok": True}
    if not body.text.strip():
        raise HTTPException(422, "보낼 답이 비어 있다")
    base = h["draft"] or ""
    store.resolve_handoff(DB, h, body.text, body.me, edited=bool(base) and body.text.strip() != base.strip(),
                          resolution_note=(body.note + " / " if body.note else "") + body.text)
    return {"ok": True}


class WmsIn(BaseModel):
    me: str
    order_id: str
    action: str            # status / hold / cancel / free_return / address
    request_id: str | None = None
    address: str | None = None


@router.post("/wms")
def wms(body: WmsIn):
    """상담원의 물류센터 도구. 모든 호출은 조회 기록에 상담원 이름과 함께 남는다."""
    oid = body.order_id
    calls = {"status": ("GET", f"/wms/jobs/{oid}", None), "hold": ("POST", f"/wms/jobs/{oid}/hold", None),
             "cancel": ("POST", f"/admin/orders/{oid}/cancel", None),
             "address": ("POST", f"/admin/orders/{oid}/address", {"address": body.address})}
    with httpx.Client(base_url=API, timeout=15) as c:
        if body.action == "free_return":
            o = c.get(f"/admin/orders/{oid}").json()
            method, path, payload = "POST", "/admin/returns", {"order_id": oid, "item_id": o["items"][0]["item_id"], "kind": "변심", "free_pickup": True}
        elif body.action in calls:
            method, path, payload = calls[body.action]
        else:
            raise HTTPException(422, "모르는 동작")
        try:
            r = c.request(method, path, json=payload)
            res, ok = r.json(), r.status_code == 200
        except Exception as e:
            res, ok = {"error": "unreachable", "message": str(e)}, False
    if body.request_id:
        store.staff_call(DB, body.request_id, f"{method} {path}", payload, res, ok, body.me)
    if body.action == "status" and ok:
        res["plain"], res["next"] = guide.WMS_STATUS.get(res["work_status"], (res["work_status"], ""))
    return {"ok": ok, "result": res}


# ------------------------------------------------------------------ 상담 채팅
@router.get("/chats")
def chats():
    rows = store.q(DB, """SELECT m.customer_id, cu.name, MAX(m.at) AS last_at,
                          (SELECT text FROM chat_messages WHERE customer_id=m.customer_id ORDER BY at DESC, msg_id DESC LIMIT 1) AS last_text,
                          (SELECT sender FROM chat_messages WHERE customer_id=m.customer_id ORDER BY at DESC, msg_id DESC LIMIT 1) AS last_sender
                          FROM chat_messages m LEFT JOIN customers cu USING(customer_id) GROUP BY m.customer_id ORDER BY last_at DESC""")
    for r in rows:
        h = store.live_handoff(DB, r["customer_id"])
        r["waiting"] = bool(h)
        r["assignee"] = h["assignee"] if h else None
        r["urgency"] = h["urgency"] if h else None
    rows.sort(key=lambda r: (not r["waiting"], PRIO.get(r["urgency"] or "보통", 2), r["last_at"]), reverse=False)
    waiting = [r for r in rows if r["waiting"]]
    rest = sorted([r for r in rows if not r["waiting"]], key=lambda r: r["last_at"], reverse=True)
    return waiting + rest


@router.get("/chats/{customer_id}")
def chat_detail(customer_id: str, after: int = 0):
    msgs = store.q(DB, "SELECT * FROM chat_messages WHERE customer_id=? AND msg_id>? ORDER BY at, msg_id", (customer_id, after))
    cust = store.q(DB, "SELECT * FROM customers WHERE customer_id=?", (customer_id,))
    orders = store.q(DB, """SELECT o.order_id, o.channel, o.status, o.ordered_at, o.paid_amount, o.recipient_name, o.orderer_name,
                            (SELECT GROUP_CONCAT(p.name, ', ') FROM order_items i JOIN products p USING(product_id) WHERE i.order_id=o.order_id) AS products,
                            w.work_status FROM orders o LEFT JOIN wms_jobs w USING(order_id) WHERE o.customer_id=? ORDER BY o.ordered_at DESC""", (customer_id,))
    h = store.live_handoff(DB, customer_id)
    live = None
    if h:
        full = next((x for x in store.queue(DB) if x["handoff_id"] == h["handoff_id"]), None)
        if full:
            kind = full["summary"].split("]")[0].strip("[")
            why, todo = guide.explain(full["rule_id"], kind, full["inquiry_type"])
            live = {"handoff_id": full["handoff_id"], "request_id": full["request_id"], "assignee": full["assignee"], "kind": guide.KINDS[kind][0],
                    "why": why, "todo": todo, "urgency": full["urgency"], "time_left": guide.time_left(full["due_at"])[0],
                    "draft": full["draft"], "type_title": guide.TYPE_TITLE.get(full["inquiry_type"], "")}
    return {"messages": msgs, "customer": cust[0] if cust else {"customer_id": customer_id}, "orders": orders, "live": live}


class SendIn(BaseModel):
    me: str
    text: str


@router.post("/chats/{customer_id}/send")
def chat_send(customer_id: str, body: SendIn):
    """상담원이 채팅창에서 바로 답한다. 열린 업무가 있으면 '처리중'이 된다."""
    if not body.text.strip():
        raise HTTPException(422, "빈 메시지")
    h = store.live_handoff(DB, customer_id)
    tid = h["ticket_id"] if h else (store.q(DB, "SELECT ticket_id FROM tickets WHERE customer_id=? ORDER BY created_at DESC LIMIT 1", (customer_id,)) or [{}])[0].get("ticket_id")
    mid = store.chat_add(DB, customer_id, tid, "staff", body.text, body.me)
    with store.connect(DB) as con:
        if tid:
            con.execute("INSERT INTO replies (ticket_id, text, sent_by, approved_by, edited, sent_at) VALUES (?,?,?,?,?,?)",
                        (tid, body.text, body.me, body.me, 1, store.now()))
        if h:
            con.execute("UPDATE handoffs SET picked_at=COALESCE(picked_at, ?) WHERE handoff_id=?", (store.now(), h["handoff_id"]))
    return {"msg_id": mid}


class CloseIn(BaseModel):
    me: str


@router.post("/chats/{customer_id}/close")
def chat_close(customer_id: str, body: CloseIn):
    """상담을 마친다. 이 고객의 열린 업무(알림 제외)를 모두 완료로 바꾸고, 고객 채팅창에 안내를 남긴다."""
    t = store.now()
    with store.connect(DB) as con:
        rows = con.execute("""SELECT h.handoff_id, h.request_id, r.ticket_id FROM handoffs h JOIN ticket_requests r USING(request_id)
                              JOIN tickets tk USING(ticket_id) WHERE tk.customer_id=? AND h.resolved_at IS NULL AND h.summary NOT LIKE '[알림]%'""",
                           (customer_id,)).fetchall()
        for hid, rid, tid in rows:
            con.execute("UPDATE handoffs SET resolved_at=?, picked_at=COALESCE(picked_at, ?) WHERE handoff_id=?", (t, t, hid))
            con.execute("UPDATE knowledge_gaps SET human_resolution=COALESCE(human_resolution, ?) WHERE request_id=?", (f"{body.me} 가 채팅으로 처리", rid))
            con.execute("UPDATE tickets SET status='종료' WHERE ticket_id=?", (tid,))
    if rows:
        store.chat_add(DB, customer_id, rows[0][2], "system", "상담이 종료되었습니다. 더 궁금한 점이 있으면 언제든 다시 문의해 주세요.")
    return {"closed": len(rows)}


# ------------------------------------------------------------------ 검토, 설정
@router.get("/gaps")
def gaps():
    rows = store.gaps(DB)
    return {"rows": rows, "by_reason": Counter(r["reason_code"] for r in rows if r["review_status"] == "미검토")}


class GapIn(BaseModel):
    me: str
    status: str
    note: str = ""


@router.post("/gaps/{gap_id}")
def gap_review(gap_id: int, body: GapIn):
    store.review_gap(DB, gap_id, body.status, body.me, body.note)
    return {"ok": True}


@router.get("/settings")
def settings():
    return {"settings": store.q(DB, "SELECT * FROM settings"), "urgency": store.q(DB, "SELECT * FROM urgency_rules"),
            "templates": store.q(DB, "SELECT template_id, inquiry_type, situation, body, version FROM reply_templates"),
            "manual": store.q(DB, "SELECT section_id, doc_kind, inquiry_type, title, body FROM manual_sections")}


class SettingIn(BaseModel):
    key: str
    value: str


@router.post("/settings")
def set_setting(body: SettingIn):
    allowed = {"photo_request": ("on", "off"), "hold_after_packing": ("on", "off"), "instant_cancel_paid": ("on", "off"), "marketplace_mode": ("guide_only",)}
    if body.value not in allowed.get(body.key, ()):
        raise HTTPException(422, "바꿀 수 없는 값")
    with store.connect(DB) as con:
        con.execute("UPDATE settings SET value=?, updated_at=? WHERE key=?", (body.value, store.now()[:10], body.key))
    return {"ok": True}
