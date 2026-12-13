"""에이전트 기록과 화면용 조회 (docs/02-데이터-스키마.md 의 '에이전트가 남기는 표').

문의 하나의 처리 결과를 표에 남기고, 상담원·팀장 화면과 지표가 읽을 값을 돌려준다.
"""
import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timedelta

from app.rules import URGENCY

FMT = "%Y-%m-%d %H:%M:%S"
now = lambda: datetime.now().strftime(FMT)
STAFF = {"CS": ["배민지", "김도윤", "이서연"], "팀장": ["윤서경"], "제품팀": ["오 대리"]}  # 가상 인물
ALL_STAFF = [n for names in STAFF.values() for n in names]


def role_of(name: str) -> str:
    return next(r for r, names in STAFF.items() if name in names)


@contextmanager
def connect(db_path):
    con = sqlite3.connect(db_path)
    con.row_factory = sqlite3.Row
    try:
        yield con
        con.commit()
    finally:
        con.close()


def q(db_path, sql, args=()):
    with connect(db_path) as con:
        return [dict(r) for r in con.execute(sql, args).fetchall()]


def record(db_path, state: dict, *, prompt_version: str, at: datetime | None = None) -> str:
    """처리 결과를 남긴다. 고객에게 나간 답, 사람에게 넘긴 건, 보완 검토 대상까지. at 은 과거 시각으로 남길 때 쓴다(데모 데이터)."""
    base = at or datetime.now()
    t = base.strftime(FMT)
    with connect(db_path) as con:
        n = con.execute("SELECT COUNT(*) FROM tickets").fetchone()[0] + 1
        tid = f"TN{n:05d}"
        prev = con.execute("SELECT ticket_id FROM tickets WHERE customer_id=? ORDER BY created_at DESC LIMIT 1",
                           (state["customer_id"],)).fetchone()
        outcome, findings = state["outcome"], state.get("findings") or []
        con.execute("INSERT INTO tickets VALUES (?,?,?,?,?,?,?,?)",
                    (tid, state["customer_id"], state.get("channel", "채팅"), state["text"], t, prev[0] if prev else None,
                     "종료" if outcome in ("sent", "asked") else "진행 중", None))
        for i, (r, d) in enumerate(zip(state["requests"], state["decisions"]), 1):
            rid = f"{tid}-{i}"
            con.execute("INSERT INTO ticket_requests VALUES (?,?,?,?,?,?,?,?)",
                        (rid, tid, r.inquiry_type, r.intent, d.facts.get("order_id") or r.order_id, int(r.uncertain), d.urgency, d.urgency_rule))
            for lk in d.lookups:
                con.execute("INSERT INTO lookups (request_id, api_name, request_json, response_json, ok, called_at) VALUES (?,?,?,?,?,?)",
                            (rid, lk["api"], json.dumps(lk["request"], ensure_ascii=False), json.dumps(lk["response"], ensure_ascii=False)[:4000], int(lk["ok"]), t))
            con.execute("INSERT INTO decisions VALUES (?,?,?,?,?)",
                        (rid, {"ai": "AI 처리", "draft": "AI 초안 + 확인", "handoff": "넘김", "ask": "되묻기"}[d.route], d.rule_id, d.handoff_to,
                         json.dumps({"action": d.action, "facts": d.facts, "executed": d.executed}, ensure_ascii=False, default=str)))
            if d.route in ("ai", "draft"):
                con.execute("INSERT INTO drafts (request_id, text, check_passed, check_findings, template_version, prompt_version, created_at) VALUES (?,?,?,?,?,?,?)",
                            (rid, state["reply"], int(not findings), ", ".join(findings), 1, prompt_version, t))
            # 사람에게 가는 건: 넘김, 초안 승인 대기, 검사에 걸린 건, 알림
            to, kind = None, None
            if findings and d.route in ("ai", "draft"):
                to, kind = d.handoff_to or "CS", "검사 실패"
            elif d.route == "handoff":
                to, kind = d.handoff_to, "넘김"
            elif d.route == "draft":
                to, kind = d.handoff_to, "초안"
            elif d.notify:
                to, kind = d.notify, "알림"
            if to:
                due = (base + timedelta(minutes=URGENCY[d.urgency_rule][1])).strftime(FMT)
                names = STAFF.get(to, STAFF["CS"])  # 담당자는 그 역할 안에서 차례로 배정한다
                who = names[con.execute("SELECT COUNT(*) FROM handoffs WHERE to_role=?", (to,)).fetchone()[0] % len(names)]
                con.execute("INSERT INTO handoffs (request_id, to_role, summary, created_at, picked_at, resolved_at, urgency, due_at, assignee) VALUES (?,?,?,?,?,?,?,?,?)",
                            (rid, to, f"[{kind}] {r.inquiry_type} · {d.rule_id}", t, None, t if kind == "알림" else None, d.urgency, due, who))
            if kind in ("넘김", "검사 실패"):
                con.execute("INSERT INTO knowledge_gaps (request_id, ticket_id, inquiry_type, reason_code, customer_text, handoff_to, created_at, review_status, assignee) VALUES (?,?,?,?,?,?,?,?,?)",
                            (rid, tid, r.inquiry_type, "검사 실패" if kind == "검사 실패" else d.gap_reason, state["text"], to, t, "미검토", STAFF["팀장"][0]))
        if outcome in ("sent", "asked", "sent_and_handed_off") or (outcome == "handed_off" and not findings):
            con.execute("INSERT INTO replies (ticket_id, text, sent_by, approved_by, edited, sent_at) VALUES (?,?,?,?,?,?)",
                        (tid, state["reply"], "AI", None, 0, t))
        elif findings:  # 검사에 걸린 문장은 보내지 않고, 확인 중이라는 안내만 보낸다
            con.execute("INSERT INTO replies (ticket_id, text, sent_by, approved_by, edited, sent_at) VALUES (?,?,?,?,?,?)",
                        (tid, "안녕하세요, 하루결입니다. 문의 주신 내용은 담당자가 확인한 뒤 이어서 안내드리겠습니다.", "AI", None, 0, t))
    return tid


def queue(db_path, role: str | None = None, assignee: str | None = None):
    """사람이 처리할 건. 긴급도와 기한 순."""
    sql = """SELECT h.*, t.ticket_id, t.text, t.customer_id, t.channel, t.created_at AS asked_at, cu.name AS customer_name,
                    r.inquiry_type, r.intent, r.order_id, r.urgency_rule, d.route, d.rule_id, d.reason,
                    (SELECT condition FROM urgency_rules WHERE rule_id=r.urgency_rule) AS urgency_reason,
                    (SELECT text FROM replies WHERE ticket_id=t.ticket_id AND approved_by IS NULL ORDER BY reply_id DESC LIMIT 1) AS told_customer,
                    (SELECT text FROM drafts WHERE request_id=h.request_id ORDER BY draft_id DESC LIMIT 1) AS draft,
                    (SELECT check_findings FROM drafts WHERE request_id=h.request_id ORDER BY draft_id DESC LIMIT 1) AS findings
             FROM handoffs h JOIN ticket_requests r USING(request_id) JOIN tickets t USING(ticket_id) JOIN decisions d USING(request_id)
             LEFT JOIN customers cu ON cu.customer_id = t.customer_id
             WHERE h.resolved_at IS NULL""" + (" AND h.to_role=?" if role else "") + (" AND h.assignee=?" if assignee else "") + """
             ORDER BY CASE h.urgency WHEN '긴급' THEN 0 WHEN '높음' THEN 1 ELSE 2 END, h.due_at"""
    return q(db_path, sql, tuple(x for x in (role, assignee) if x))


def lookups_for(db_path, request_id):
    return q(db_path, "SELECT api_name, response_json, ok, called_at, COALESCE(called_by, 'AI') AS called_by FROM lookups WHERE request_id=? ORDER BY lookup_id", (request_id,))


def staff_call(db_path, request_id: str, api_name: str, request, response, ok: bool, by: str):
    """상담원이 화면에서 부른 조회·실행을 기록한다 (누가, 언제, 무엇을)."""
    with connect(db_path) as con:
        con.execute("INSERT INTO lookups (request_id, api_name, request_json, response_json, ok, called_at, called_by) VALUES (?,?,?,?,?,?,?)",
                    (request_id, api_name, json.dumps(request, ensure_ascii=False), json.dumps(response, ensure_ascii=False)[:4000], int(ok), now(), by))


def migrate(db_path):
    """예전에 만든 DB 에 새 칸과 표를 더한다. 여러 번 불러도 된다."""
    with connect(db_path) as con:
        cols = lambda t: {r[1] for r in con.execute(f"PRAGMA table_info({t})")}
        if "called_by" not in cols("lookups"):
            con.execute("ALTER TABLE lookups ADD COLUMN called_by TEXT")  # 상담원이 부른 호출이면 이름, AI 면 비어 있음
        if "assignee" not in cols("handoffs"):
            con.execute("ALTER TABLE handoffs ADD COLUMN assignee TEXT")
        if "assignee" not in cols("knowledge_gaps"):
            con.execute("ALTER TABLE knowledge_gaps ADD COLUMN assignee TEXT")
        con.execute("CREATE TABLE IF NOT EXISTS demo_meta (key TEXT PRIMARY KEY, value TEXT)")
        if not con.execute("SELECT 1 FROM sqlite_master WHERE name='chat_messages'").fetchone():
            # 고객 채팅창과 상담 채팅 화면이 함께 보는 대화 기록. sender: customer / ai / staff / system
            con.execute("""CREATE TABLE chat_messages (msg_id INTEGER PRIMARY KEY, customer_id TEXT, ticket_id TEXT, sender TEXT,
                           sender_name TEXT, text TEXT, at TEXT)""")
            _backfill_chat(con)


def _backfill_chat(con):
    """chat_messages 가 생기기 전의 기록(문의와 답)을 대화로 옮긴다."""
    for t in con.execute("SELECT ticket_id, customer_id, text, created_at FROM tickets WHERE ticket_id LIKE 'TN%' ORDER BY created_at").fetchall():
        con.execute("INSERT INTO chat_messages (customer_id, ticket_id, sender, sender_name, text, at) VALUES (?,?,?,?,?,?)",
                    (t[1], t[0], "customer", None, t[2], t[3]))
        reps = con.execute("SELECT text, sent_by, approved_by, sent_at FROM replies WHERE ticket_id=? ORDER BY reply_id", (t[0],)).fetchall()
        if not any(r[2] is None for r in reps):  # AI 가 고객에게 보낸 말이 없으면 확인 중 안내를 보냈다
            con.execute("INSERT INTO chat_messages (customer_id, ticket_id, sender, sender_name, text, at) VALUES (?,?,?,?,?,?)",
                        (t[1], t[0], "ai", None, HOLDING, t[3]))
        for r in reps:
            who = "ai" if r[2] is None else "staff"
            con.execute("INSERT INTO chat_messages (customer_id, ticket_id, sender, sender_name, text, at) VALUES (?,?,?,?,?,?)",
                        (t[1], t[0], who, r[2], r[0], r[3]))


HOLDING = "안녕하세요, 하루결입니다. 문의 주신 내용은 담당자가 확인한 뒤 이어서 안내드리겠습니다."


def chat_add(db_path, customer_id, ticket_id, sender, text, sender_name=None, at=None) -> int:
    with connect(db_path) as con:
        cur = con.execute("INSERT INTO chat_messages (customer_id, ticket_id, sender, sender_name, text, at) VALUES (?,?,?,?,?,?)",
                          (customer_id, ticket_id, sender, sender_name, text, at or now()))
        return cur.lastrowid


def live_handoff(db_path, customer_id):
    """고객에게 담당자가 붙어 있는 열린 업무(직접 답변·보류된 답변·초안). 있으면 고객의 새 말은 AI 가 아니라 담당자에게 간다."""
    rows = q(db_path, """SELECT h.*, t.ticket_id FROM handoffs h JOIN ticket_requests r USING(request_id) JOIN tickets t USING(ticket_id)
                         WHERE t.customer_id=? AND h.resolved_at IS NULL AND h.summary NOT LIKE '[알림]%' ORDER BY h.created_at DESC""", (customer_id,))
    return rows[0] if rows else None


def _sync_open_tickets(con):
    """열린 업무의 문의 접수 시각과 그 대화 시각을 배정 시각에 맞춘다 (접수가 배정보다 늦게 찍히지 않게)."""
    rows = con.execute("""SELECT r.ticket_id, MIN(h.created_at) FROM handoffs h JOIN ticket_requests r USING(request_id)
                          WHERE h.resolved_at IS NULL GROUP BY r.ticket_id""").fetchall()
    for tid, at in rows:
        con.execute("UPDATE tickets SET created_at=? WHERE ticket_id=?", (at, tid))
        con.execute("UPDATE chat_messages SET at=? WHERE ticket_id=? AND sender IN ('customer','ai')", (at, tid))
        con.execute("UPDATE replies SET sent_at=? WHERE ticket_id=? AND approved_by IS NULL", (at, tid))


AGENT_TIME_COLS = [("chat_messages", ["at"]), ("tickets", ["created_at"]), ("replies", ["sent_at"]), ("drafts", ["created_at"]), ("lookups", ["called_at"]),
                   ("handoffs", ["created_at", "picked_at", "resolved_at", "due_at"]), ("knowledge_gaps", ["created_at", "reviewed_at"])]


def align_demo_clock(db_path, overdue: int = 2, seed: int = 7) -> int:
    """데모 기록의 시각을 지금 기준으로 옮긴다. 마지막으로 맞춘 시각(anchor)에서 지금까지 흐른 만큼 모두 뒤로 민다.

    처음 맞출 때는 열린 업무의 기한도 고른다: 긴급도가 높은 순으로 `overdue` 건만 기한을 넘긴 상태로 두고 나머지는 기한 안에 둔다.
    고객사 주문 데이터(orders 등)는 옮기지 않는다. 결정 규칙이 고정된 기준 시각(rules.NOW)으로 계산하기 때문이다.
    돌려주는 값: 옮긴 초.
    """
    import random
    migrate(db_path)
    nowdt = datetime.now().replace(microsecond=0)
    with connect(db_path) as con:
        row = con.execute("SELECT value FROM demo_meta WHERE key='anchor'").fetchone()
        first = row is None
        # 기준점이 없으면 데모를 만든 시각을 쓴다 (seed_demo 가 남긴다). 그것도 없으면 데모 고객의 마지막 주문 시각으로 짐작한다
        seeded = con.execute("SELECT value FROM demo_meta WHERE key='seeded_at'").fetchone()
        guess = seeded[0] if seeded else (con.execute("SELECT MAX(ordered_at) FROM orders WHERE order_id LIKE 'H2612D-%'").fetchone()[0] or now())[:16] + ":00"
        anchor = datetime.strptime(row[0] if row else guess, FMT) + (timedelta(0) if row or seeded else timedelta(minutes=5))
        delta = int((nowdt - anchor).total_seconds())
        if delta > 60:
            for table, cs in AGENT_TIME_COLS:
                for c in cs:
                    con.execute(f"UPDATE {table} SET {c} = datetime({c}, '+{delta} seconds') WHERE {c} IS NOT NULL"
                                + (" AND ticket_id LIKE 'TN%'" if table in ("tickets", "replies") else ""))
        if first:
            rnd = random.Random(seed)
            opens = con.execute("""SELECT h.handoff_id, h.urgency, r.urgency_rule FROM handoffs h JOIN ticket_requests r USING(request_id)
                                   WHERE h.resolved_at IS NULL ORDER BY CASE h.urgency WHEN '긴급' THEN 0 WHEN '높음' THEN 1 ELSE 2 END, h.due_at""").fetchall()
            target = dict(con.execute("SELECT rule_id, target_minutes FROM urgency_rules").fetchall())
            for i, (hid, _, rule) in enumerate(opens):
                mins = target.get(rule, 240)
                age = mins + rnd.uniform(10, 45) if i < overdue else mins * rnd.uniform(0.1, 0.75)
                created = nowdt - timedelta(minutes=age)
                con.execute("UPDATE handoffs SET created_at=?, due_at=? WHERE handoff_id=?",
                            (created.strftime(FMT), (created + timedelta(minutes=mins)).strftime(FMT), hid))
            _sync_open_tickets(con)
        con.execute("INSERT OR REPLACE INTO demo_meta VALUES ('anchor', ?)", (nowdt.strftime(FMT),))
    return max(delta, 0)


def resolve_handoff(db_path, handoff: dict, text: str, by: str, *, edited: bool, resolution_note: str = "", at: datetime | None = None):
    """상담원이 초안을 승인(또는 고쳐서 승인)하거나 넘겨받은 건에 직접 답한다."""
    t = (at or datetime.now()).strftime(FMT)
    with connect(db_path) as con:
        con.execute("INSERT INTO replies (ticket_id, text, sent_by, approved_by, edited, sent_at) VALUES (?,?,?,?,?,?)",
                    (handoff["ticket_id"], text, "AI" if handoff["draft"] and not edited else by, by, int(edited), t))
        con.execute("UPDATE handoffs SET picked_at=COALESCE(picked_at, ?), resolved_at=? WHERE handoff_id=?", (t, t, handoff["handoff_id"]))
        con.execute("UPDATE knowledge_gaps SET human_resolution=? WHERE request_id=?", (resolution_note or text, handoff["request_id"]))
        if text:
            con.execute("INSERT INTO chat_messages (customer_id, ticket_id, sender, sender_name, text, at) VALUES (?,?,?,?,?,?)",
                        (handoff["customer_id"], handoff["ticket_id"], "staff", by, text, t))
        left = con.execute("SELECT COUNT(*) FROM handoffs h JOIN ticket_requests r USING(request_id) WHERE r.ticket_id=? AND h.resolved_at IS NULL",
                           (handoff["ticket_id"],)).fetchone()[0]
        if left == 0:
            con.execute("UPDATE tickets SET status='종료' WHERE ticket_id=?", (handoff["ticket_id"],))


def gaps(db_path):
    return q(db_path, "SELECT * FROM knowledge_gaps ORDER BY created_at DESC")


def review_gap(db_path, gap_id, status, by, note=""):
    with connect(db_path) as con:
        con.execute("UPDATE knowledge_gaps SET review_status=?, reviewed_by=?, reviewed_at=?, review_note=? WHERE gap_id=?",
                    (status, by, now(), note, gap_id))


def metrics(db_path) -> dict:
    """지표 여섯 가지 (docs/02 '지표 정의'). 새로 들어온 문의(TN...)만 센다. 과거 합성 문의는 따로 보여 준다."""
    one = lambda sql: q(db_path, sql)[0]
    m = {}
    m["tickets"] = one("SELECT COUNT(*) AS n FROM tickets WHERE ticket_id LIKE 'TN%'")["n"]
    m["first_response_min"] = one("""SELECT AVG((julianday(r.first) - julianday(t.created_at)) * 1440) AS v FROM tickets t
        JOIN (SELECT ticket_id, MIN(sent_at) AS first FROM replies GROUP BY ticket_id) r USING(ticket_id) WHERE t.ticket_id LIKE 'TN%'""")["v"]
    m["refund_days"] = one("SELECT AVG(julianday(refunded_at) - julianday(requested_at)) AS v, COUNT(*) AS n FROM returns WHERE refunded_at IS NOT NULL")
    m["reinquiry"] = one("SELECT AVG(prev_ticket_id IS NOT NULL) AS v FROM tickets WHERE ticket_id LIKE 'TN%'")["v"]
    m["reinquiry_past"] = one("SELECT AVG(prev_ticket_id IS NOT NULL) AS v FROM tickets WHERE ticket_id LIKE 'TK0%'")["v"]
    m["routes"] = q(db_path, "SELECT d.route, COUNT(*) AS n FROM decisions d JOIN ticket_requests r USING(request_id) WHERE r.ticket_id LIKE 'TN%' GROUP BY 1")
    m["ai_rate"] = one("""SELECT AVG(d.route = 'AI 처리' AND NOT EXISTS (SELECT 1 FROM drafts x WHERE x.request_id=d.request_id AND x.check_passed=0)) AS v
        FROM decisions d JOIN ticket_requests r USING(request_id) WHERE r.ticket_id LIKE 'TN%'""")["v"]
    m["edit_rate"] = one("SELECT AVG(edited) AS v, COUNT(*) AS n FROM replies WHERE approved_by IS NOT NULL")
    m["on_time"] = one("SELECT AVG(resolved_at <= due_at) AS v, COUNT(*) AS n FROM handoffs WHERE resolved_at IS NOT NULL AND summary NOT LIKE '[알림]%'")
    m["open"] = one("SELECT COUNT(*) AS n FROM handoffs WHERE resolved_at IS NULL")["n"]
    m["past_tags"] = q(db_path, "SELECT legacy_tag AS tag, COUNT(*) AS n FROM tickets WHERE ticket_id LIKE 'TK0%' GROUP BY 1 ORDER BY 2 DESC")
    return m
