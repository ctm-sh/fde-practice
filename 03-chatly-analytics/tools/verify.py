"""화면의 숫자를 원본 엑셀에서 따로 계산해 비교한다.
실행: uv run --no-project --with openpyxl --with pandas --with scipy python tools/verify.py "<과제 폴더>"
"""
import json
import math
import subprocess
import sys
from pathlib import Path

import pandas as pd
from scipy.stats import chi2_contingency

here = Path(__file__).resolve().parent
df = pd.read_excel(Path(sys.argv[1]) / "Chatly_이벤트_택소노미_데모_데이터.xlsx", sheet_name="Retention_Demo_Data")
df["day"] = (df.signup_date - df.signup_date.min()).dt.days
B = ["community_join", "chatroom_join", "message_send", "reply_receive", "emoji_react", "notification_status", "active_d1", "active_d7"]
df[B] = df[B].astype(bool)
cases = [{}, {"period": "30"}, {"period": "60"}, {"device": "phone"}, {"country": "KR", "install_source": "web"}, {"join_method": "partner"},
         {"signup_method": "kakao"}, {"community_category": "hobby", "period": "30"}, {"country": "DE", "device": "desktop", "signup_method": "kakao"}]
got = json.loads(subprocess.run(["node", str(here / "dump_logic.mjs"), json.dumps(cases)], capture_output=True, check=True, encoding="utf-8").stdout)
checked, bad = 0, []


def same(name, a, b):
    global checked
    checked += 1
    a = None if a is None or (isinstance(a, float) and math.isnan(a)) else a
    if (a is None) != (b is None) or (a is not None and abs(a - b) > 1e-6):
        bad.append((name, a, b))


def mean(s):
    return float(s.mean()) if len(s) else None


for case, g in zip(cases, got):
    d = df
    for k, v in case.items():
        d = d[d.day > df.day.max() - int(v)] if k == "period" else d[d[k] == v]
    tag = json.dumps(case)
    same(tag + " n", len(d), g["n"])
    stages = [d] + [d[d[c]] for c in B[:4]]
    for i, s in enumerate(stages):
        same(f"{tag} funnel{i}", len(s), g["funnel"][i][0]); same(f"{tag} funnel d7 {i}", mean(s.active_d7), g["funnel"][i][1])
    for w, (n, d1, d7) in enumerate(g["weekly"]):
        s = d[d.day // 7 == w]
        same(f"{tag} week{w}", len(s), n); same(f"{tag} week{w} d1", mean(s.active_d1) if len(s) >= 20 else None, d1); same(f"{tag} week{w} d7", mean(s.active_d7) if len(s) >= 20 else None, d7)
    cut = pd.cut(d.message_send_count_d7, [-1, 0, 5, 10, 1e9], labels=False)
    for i, (n, d7) in enumerate(g["messages"]):
        s = d[cut == i]; same(f"{tag} msg{i}", len(s), n); same(f"{tag} msg{i} d7", mean(s.active_d7) if len(s) >= 100 else None, d7)
    for name, n in zip(["Signup Only", "Joined but Inactive", "Activated but Churned", "Retained", "High Engagement Retained"], g["segments"]):
        same(f"{tag} {name}", int((d.retention_segment == name).sum()), n)
    for dim, vals in g["groups"].items():
        s = d.groupby(dim).active_d7.agg(["size", "mean"])
        same(f"{tag} {dim} count", len(s), len(vals))
        for v, (n, d7) in vals.items():
            same(f"{tag} {dim}={v}", int(s.loc[v, "size"]), n); same(f"{tag} {dim}={v} d7", float(s.loc[v, "mean"]), d7)
    sent, joined, replied = d[d.message_send], d[d.community_join], d[d.reply_receive]
    keys = [(d, ~d.notification_status), (d, d.install_source), (d, d.device), (d, ~d.community_join), (sent, ~sent.reply_receive),
            (joined, pd.cut(joined.member_count, [-1, 499, 999, 1999, 1e9], labels=False)), (replied, replied.avg_response_time_sec > 1800)]
    for i, ((base, key), t) in enumerate(zip(keys, g["tests"]), 1):
        tab = pd.crosstab(key, base.active_d7).reindex(columns=[False, True], fill_value=0)
        mine, theirs = [[int(r.sum()), int(r[True])] for _, r in tab.iterrows()], [x for x in t["groups"] if x[0]]
        same(f"{tag} H{i} groups", 0 if mine == theirs else 1, 0)
        if t["p"] is not None:
            same(f"{tag} H{i} p", float(chi2_contingency(tab, correction=False)[1]), t["p"])
    m, r = g["metrics"], lambda a, b: a / b if b else None
    want = {"메시지 전송률": r(len(sent), int(d.chatroom_join.sum())), "7일 리텐션율": mean(d.active_d7), "이모지 반응율": r(d.emoji_react_count_d7.sum(), d.message_send_count_d7.sum()),
            "알림 설정 유지율": mean(d.notification_status), "유저당 평균 메시지 수": mean(d.message_send_count_d7), "아하 모먼트 도달율": mean(d.message_send_count_d7 >= 3),
            "커뮤니티 가입 전환율": mean(d.community_join), "커뮤니티 → 채팅방 참여 전환율": r(int(d.chatroom_join.sum()), len(joined)), "첫 답장 도달율": r(len(replied), len(sent)),
            "답장 수신 여부별 7일 리텐션 차이": (mean(replied.active_d7) - mean(sent[~sent.reply_receive].active_d7)) if len(replied) and len(sent) > len(replied) else None}
    assert want.keys() == m.keys()
    for k in want:
        same(f"{tag} {k}", want[k], m[k])
print(f"조건 {len(cases)}개, 비교 {checked}건, 불일치 {len(bad)}건")
for b in bad[:20]:
    print("  ", *b)
sys.exit(bool(bad))
