"""고객 사이트(가상 쇼핑몰 '하루결'의 와이어프레임 + 챗봇 창)와 직원 콘솔.

실행: .venv/Scripts/python run_all.py  (가짜 API 와 이 서버를 함께 띄운다)
- 고객 사이트 http://localhost:8000 , 직원 콘솔 http://localhost:8000/console
- 고객 문의는 app/agent.py 의 처리 흐름을 탄다. AI 가 사람에게 넘긴 뒤에는 고객의 새 말이 AI 를 거치지 않고 담당자에게 간다.
"""
import sqlite3
import threading
from pathlib import Path

import httpx
from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from app import store
from app.agent import PROMPT_VERSION, handle, load_reference
from app.console import router as console_router

ROOT = Path(__file__).resolve().parent.parent
DB = ROOT / "data" / "demo.db"
API = "http://127.0.0.1:8100"
HOLDING = store.HOLDING
CONNECTING = "담당자에게 연결했습니다. 이 창에서 담당자가 이어서 답변드립니다. 잠시만 기다려 주세요."

app = FastAPI(title="하루결 고객 사이트와 직원 콘솔 (가상 실습)")
app.mount("/static", StaticFiles(directory=ROOT / "app" / "static"), name="static")
app.include_router(console_router)
PENDING: dict[str, dict] = {}   # 세션 -> 확인을 기다리는 요청
_lock = threading.Lock()        # 기록은 한 번에 하나씩 (SQLite)
store.migrate(DB)


@app.get("/")
def index():
    return FileResponse(ROOT / "app" / "static" / "index.html")


@app.get("/console")
def console():
    return FileResponse(ROOT / "app" / "static" / "console.html")


@app.get("/api/customers")
def customers():
    """데모용 로그인 목록. 주문 상태가 서로 다른 고객 몇 명."""
    con = sqlite3.connect(DB)
    con.row_factory = sqlite3.Row
    rows = con.execute("""
        SELECT c.customer_id, c.name, o.order_id, o.status, o.channel, w.work_status,
               (SELECT GROUP_CONCAT(p.name, ', ') FROM order_items i JOIN products p USING(product_id) WHERE i.order_id=o.order_id) AS products
        FROM demo_customers d JOIN customers c USING(customer_id) JOIN orders o ON o.customer_id=c.customer_id
        LEFT JOIN wms_jobs w ON w.order_id=o.order_id ORDER BY d.sort, o.ordered_at DESC""").fetchall()
    con.close()
    out: dict[str, dict] = {}
    for r in rows:
        c = out.setdefault(r["customer_id"], {"customer_id": r["customer_id"], "name": r["name"], "orders": []})
        c["orders"].append({k: r[k] for k in ("order_id", "status", "channel", "work_status", "products")})
    return list(out.values())


class ChatIn(BaseModel):
    session: str
    customer_id: str
    text: str


class ConfirmIn(BaseModel):
    session: str
    yes: bool


def _finish(state, customer_id) -> dict:
    with _lock:
        tid = store.record(DB, state, prompt_version=PROMPT_VERSION)
    d = state["decisions"]
    held_back = state["outcome"] == "awaiting_approval" or bool(state.get("findings") and state["outcome"] == "handed_off")
    to_staff = state["outcome"] in ("handed_off", "awaiting_approval", "sent_and_handed_off") or held_back
    reply = HOLDING if held_back else state["reply"]
    store.chat_add(DB, customer_id, tid, "ai", reply)
    out = {"kind": "message", "reply": reply, "ticket_id": tid, "outcome": state["outcome"], "urgency": state["urgency"],
           "rules": [x.rule_id for x in d], "to_staff": to_staff and state["outcome"] != "sent"}
    if out["to_staff"] and store.live_handoff(DB, customer_id):
        store.chat_add(DB, customer_id, tid, "system", CONNECTING)
        out["connecting"] = CONNECTING
    choice = next((x for x in d if x.action == "ask_select_order"), None)
    if choice:
        out["kind"] = "choices"
        out["choices"] = [{"order_id": o["order_id"], "label": f"{', '.join(o['products'])} · {o['status']}"} for o in choice.facts["orders"]]
    return out


@app.post("/api/chat")
def chat(body: ChatIn):
    live = store.live_handoff(DB, body.customer_id)
    if live:  # 담당자가 붙어 있으면 AI 를 거치지 않고 담당자에게 바로 간다
        mid = store.chat_add(DB, body.customer_id, live["ticket_id"], "customer", body.text)
        return {"kind": "to_staff", "reply": None, "msg_id": mid, "assignee": live["assignee"]}
    mid = store.chat_add(DB, body.customer_id, None, "customer", body.text)  # 고객의 말이 AI 의 답보다 먼저 오게 먼저 남긴다
    ref = load_reference(DB)  # 팀장이 스위치를 바꾸면 다음 문의부터 반영된다
    with httpx.Client(base_url=API, timeout=30) as c:
        state = handle(body.text, body.customer_id, c, ref, confirmed=False)
    if state["outcome"] == "needs_confirmation":
        PENDING[body.session] = {"text": body.text, "customer_id": body.customer_id, "requests": state["requests"], "mid": mid}
        what = ", ".join(f"{r.inquiry_type}" + (f" ({d.facts.get('order_id')})" if d.facts.get("order_id") else "")
                         for r, d in zip(state["requests"], state["decisions"]) if d.needs_confirmation)
        return {"kind": "confirm", "reply": f"아래 요청을 진행할까요?\n{what}"}
    out = _finish(state, body.customer_id)
    _link(mid, out["ticket_id"])
    return out


def _link(msg_id, ticket_id):
    with store.connect(DB) as con:
        con.execute("UPDATE chat_messages SET ticket_id=? WHERE msg_id=?", (ticket_id, msg_id))


@app.post("/api/confirm")
def confirm(body: ConfirmIn):
    p = PENDING.pop(body.session, None)
    if not p:
        return {"kind": "message", "reply": "확인할 요청이 없습니다. 다시 문의해 주세요."}
    if not body.yes:
        text = "요청을 진행하지 않았습니다. 다른 문의가 있으면 말씀해 주세요."
        store.chat_add(DB, p["customer_id"], None, "ai", text)
        return {"kind": "message", "reply": text}
    ref = load_reference(DB)
    with httpx.Client(base_url=API, timeout=30) as c:
        state = handle(p["text"], p["customer_id"], c, ref, confirmed=True, gold_requests=p["requests"])
    out = _finish(state, p["customer_id"])
    _link(p["mid"], out["ticket_id"])
    return out


@app.get("/api/history")
def history(customer_id: str, limit: int = 30):
    """고객이 채팅창을 열면 지난 대화를 이어서 보여 준다."""
    rows = store.q(DB, "SELECT msg_id, sender, sender_name, text, at FROM chat_messages WHERE customer_id=? ORDER BY at DESC, msg_id DESC LIMIT ?",
                   (customer_id, limit))
    return rows[::-1]


@app.get("/api/updates")
def updates(customer_id: str, after: int | None = None):
    """담당자의 말과 상담 종료 안내를 고객 채팅창으로 가져온다. after 가 없으면 지금까지의 마지막 번호만 돌려준다."""
    last = store.q(DB, "SELECT COALESCE(MAX(msg_id), 0) AS n FROM chat_messages")[0]["n"]
    if after is None:
        return {"messages": [], "last": last}
    rows = store.q(DB, """SELECT msg_id, sender, sender_name, text, ticket_id FROM chat_messages
                          WHERE customer_id=? AND msg_id>? AND sender IN ('staff','system') ORDER BY msg_id""", (customer_id, after))
    live = store.live_handoff(DB, customer_id)
    return {"messages": rows, "last": last, "live": bool(live), "assignee": live["assignee"] if live else None}
