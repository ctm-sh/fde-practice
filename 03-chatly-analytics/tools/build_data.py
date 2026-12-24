"""과제 엑셀 두 개를 화면이 읽는 JSON 으로 바꾼다.
실행: uv run --no-project --with openpyxl python tools/build_data.py "<과제 폴더>"
"""
import json
import sys
from pathlib import Path

import openpyxl

SRC = Path(sys.argv[1])
OUT = Path(__file__).resolve().parents[2] / "web" / "src" / "chatly"
CATS = ["signup_method", "country", "device", "install_source", "community_category", "join_method", "os", "retention_segment"]
FLAGS = ["community_join", "chatroom_join", "message_send", "reply_receive", "emoji_react", "notification_status", "active_d1", "active_d7"]
NUMS = ["member_count", "message_send_count_d0", "message_send_count_d7", "emoji_react_count_d7", "avg_response_time_sec"]


def users():
    wb = openpyxl.load_workbook(SRC / "Chatly_이벤트_택소노미_데모_데이터.xlsx", data_only=True)
    head, *rows = wb["Retention_Demo_Data"].iter_rows(values_only=True)
    rows = [dict(zip(head, r)) for r in rows]
    first = min(r["signup_date"] for r in rows)
    out = {"start": first.strftime("%Y-%m-%d"), "n": len(rows), "dims": {}, "day": [(r["signup_date"] - first).days for r in rows]}
    for c in CATS:
        values = sorted({r[c] for r in rows if r[c]})
        out["dims"][c] = values
        out[c] = [values.index(r[c]) if r[c] else -1 for r in rows]
    for c in FLAGS:
        out[c] = "".join("1" if r[c] else "0" for r in rows)
    for c in NUMS:
        out[c] = [r[c] if r[c] is not None else -1 for r in rows]
    return out


def table(ws):
    _, *rows = ws.iter_rows(values_only=True)
    return [[("" if v is None else str(v).strip()) for v in r] for r in rows if any(r)]


def taxonomy():
    wb = openpyxl.load_workbook(SRC / "메신저_플랫폼_이벤트_택소노미.xlsx", data_only=True)
    events = [{"step": s, "name": n, "purpose": p, "screen": scr, "props": []} for s, n, p, _, scr in (r[:5] for r in table(wb["1. Event Funnel"]) if r[1] and "_" in r[1])]
    by_name, current = {e["name"]: e for e in events}, None
    for name, prop, example, desc, use in (r[:5] for r in table(wb["2. Event Property Dictionary"])):
        current = by_name.get(name, current)
        if prop:
            current["props"].append({"name": prop, "example": example, "desc": desc, "use": use})
    metrics = [{"name": r[0], "formula": r[1], "events": [e.strip() for e in r[2].split(",")], "purpose": r[3], "note": r[4]} for r in table(wb["3. KPI 지표 설계"])]
    return {"events": events, "metrics": metrics}


for name, data in (("users", users()), ("taxonomy", taxonomy())):
    (OUT / f"{name}.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(name, (OUT / f"{name}.json").stat().st_size)
t = taxonomy()
print(len(t["events"]), "events", len(t["metrics"]), "metrics", [len(e["props"]) for e in t["events"]])
unknown = {e for m in t["metrics"] for e in m["events"]} - {e["name"] for e in t["events"]}
assert not unknown, f"지표가 쓰는데 정의되지 않은 이벤트: {unknown}"
