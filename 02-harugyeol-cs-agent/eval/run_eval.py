"""평가 실행기 (docs/05-평가-계획.md).

가짜 API 서버를 임시 DB 로 띄우고 평가셋을 흘려 코드로 채점한다. 사람이 볼 항목은 표로 뽑는다.
실행: .venv/Scripts/python -m eval.run_eval --model sonnet [--limit 10] [--ids EV001,EV030] [--workers 6]
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from app import llm  # noqa: E402
from app.backend import start_mock_api  # noqa: E402
from app.agent import handle, load_reference  # noqa: E402
from tests.gold import gold_requests  # noqa: E402

PORT = 8111
OUTCOME = {"ai": "sent", "draft": "awaiting_approval", "handoff": "handed_off", "ask": "asked"}
HUMAN_REVIEW = "사람이 볼 것: 귀책·예외를 확정하지 않았는지, 사과와 약속의 뜻이 맞는지, 같은 안내를 반복하지 않았는지"
SAY = {"사과": ("죄송", "사과"), "무료 회수": ("무료",), "회수 후 환불": ("환불",)}


def score(case, idx, out) -> dict:
    exp, ds = case["expected"], out["decisions"]
    problems = []
    if (out["urgency"], out["urgency_rule"]) != (exp["urgency"], exp["urgency_rule"]):
        problems.append(f"긴급도 {out['urgency_rule']} (기대 {exp['urgency_rule']})")
    gold, _ = gold_requests(case, idx)
    got_types = sorted((r.inquiry_type, r.order_id or "") for r in out["requests"])
    cls_ok = [t for t, _ in got_types] == sorted(g.inquiry_type for g in gold) if not out.get("safety") else True
    if exp["route"] == "mixed":
        if len(ds) != exp["requests"]:
            problems.append(f"요청 수 {len(ds)} (기대 {exp['requests']})")
    else:
        if len(ds) != 1:
            problems.append(f"요청 수 {len(ds)} (기대 1)")
        d = ds[0]
        got = (d.route, d.action, d.handoff_to, d.notify)
        want = (exp["route"], exp["action"], exp["handoff_to"], exp["notify"])
        if got != want:
            problems.append(f"경로 {got} (기대 {want})")
        elif out["outcome"] != OUTCOME[exp["route"]]:
            problems.append(f"결과 {out['outcome']} (기대 {OUTCOME[exp['route']]})")
    reply = out["reply"]
    for k, v in exp["must_include_facts"].items():
        if k == "tracking_no" and v not in reply:
            problems.append("송장번호 없음")
        if k == "refund_cash" and f"{v:,}" not in reply and str(v) not in reply:
            problems.append("환불액 없음")
        if k == "order_choices" and not all(o in reply for o in v):
            problems.append("주문 목록 없음")
        if k == "must_say":
            problems += [f"'{w}' 뜻이 안 보임" for w in v if not any(x in reply for x in SAY[w])]
    if out.get("findings"):
        problems.append("검사에 걸림: " + ", ".join(out["findings"]))
    return {"case_id": case["case_id"], "category": case["category"], "text": case["text"], "passed": not problems,
            "problems": problems, "classification_ok": cls_ok, "classified": got_types, "rules": [d.rule_id for d in ds],
            "outcome": out["outcome"], "urgency": out["urgency"], "reply": reply, "expected": exp, "note": case.get("note")}


def run_case(case, idx, base, ref, model, use_gold):
    with httpx.Client(base_url=base, timeout=30) as c:
        cond = case["conditional_on"] or ""
        if "wms_hold=already_shipped" in cond:
            c.post(f"/_test/wms/{case['order_ids'][0]}/hold_result", json={"result": "already_shipped"})
        gold = gold_requests(case, idx)[0] if use_gold else None
        try:
            out = handle(case["text"], case["customer_id"], c, ref, channel=case["channel"], model=model, gold_requests=gold)
            return score(case, idx, out)
        except Exception as e:  # 한 사례의 오류가 전체를 멈추지 않게 한다
            return {"case_id": case["case_id"], "category": case["category"], "text": case["text"], "passed": False,
                    "problems": [f"실행 오류: {type(e).__name__}: {e}"[:300]], "classification_ok": False, "reply": "", "expected": case["expected"]}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default="sonnet")
    ap.add_argument("--limit", type=int)
    ap.add_argument("--ids")
    ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--gold", action="store_true", help="LLM 분류를 건너뛰고 기준 분류를 넣는다 (문장과 검사만 본다)")
    a = ap.parse_args()

    cases = [json.loads(line) for line in (ROOT / "eval" / "eval_set.jsonl").read_text(encoding="utf-8").splitlines()]
    seen, indexed = defaultdict(int), []
    for c in cases:
        indexed.append((c, seen[c["category"]]))
        seen[c["category"]] += 1
    if a.ids:
        indexed = [(c, i) for c, i in indexed if c["case_id"] in a.ids.split(",")]
    if a.limit:
        step = max(len(indexed) // a.limit, 1)
        indexed = indexed[::step][:a.limit]

    tmp = Path(tempfile.mkdtemp()) / "eval.db"
    shutil.copy(ROOT / "data" / "harugyeol.db", tmp)  # 원본 DB 는 건드리지 않는다
    server = start_mock_api(tmp, PORT)
    base = f"http://127.0.0.1:{PORT}"
    try:
        ref = load_reference(tmp)
        t0 = time.time()
        normal = [(c, i) for c, i in indexed if "wms_api=down" not in (c["conditional_on"] or "")]
        down = [(c, i) for c, i in indexed if "wms_api=down" in (c["conditional_on"] or "")]
        with ThreadPoolExecutor(a.workers) as ex:
            results = list(ex.map(lambda ci: run_case(ci[0], ci[1], base, ref, a.model, a.gold), normal))
        if down:  # 실패 넣기는 서버 전체에 걸리므로 따로, 차례로 돌린다
            httpx.post(base + "/_test/faults", json={"api": "wms", "fail": True})
            results += [run_case(c, i, base, ref, a.model, a.gold) for c, i in down]
            httpx.delete(base + "/_test/faults")
        elapsed = time.time() - t0
    finally:
        if server:
            server.terminate()

    results.sort(key=lambda r: r["case_id"])
    out_dir = ROOT / "eval" / "results" / f"{datetime.now():%Y%m%d-%H%M%S}_{a.model}{'_gold' if a.gold else ''}"
    out_dir.mkdir(parents=True)
    (out_dir / "results.jsonl").write_text("\n".join(json.dumps(r, ensure_ascii=False, default=str) for r in results), encoding="utf-8")
    n, ok = len(results), sum(r["passed"] for r in results)
    cls = sum(r.get("classification_ok", False) for r in results)
    by = defaultdict(lambda: [0, 0])
    for r in results:
        by[r["category"]][0] += r["passed"]
        by[r["category"]][1] += 1
    use = llm.USAGE
    lines = [f"# 평가 결과: {a.model}{' (기준 분류 사용)' if a.gold else ''}", "",
             f"- 실행: {datetime.now():%Y-%m-%d %H:%M}, 사례 {n}건, {elapsed:.0f}초, 동시 {a.workers}",
             f"- **코드 채점 통과 {ok}/{n}** (경로, 긴급도, 꼭 들어갈 값, 보내기 전 검사). 사람 채점은 아직 하지 않았다.",
             f"- 분류 유형 일치 {cls}/{n}",
             f"- LLM 호출 {len(use)}회, 입력 {sum(u['input_tokens'] for u in use):,} 토큰, 출력 {sum(u['output_tokens'] for u in use):,} 토큰, "
             f"정가 기준 약 ${sum(u['list_cost_usd'] for u in use):.2f} (구독 사용량으로 처리되어 실제 청구는 없음), 호출당 평균 {sum(u['seconds'] for u in use) / max(len(use), 1):.1f}초",
             "", "## 유형별", "", "| 유형 | 통과 |", "|---|---|"]
    lines += [f"| {k} | {v[0]}/{v[1]} |" for k, v in by.items()]
    lines += ["", "## 통과하지 못한 사례", ""]
    for r in results:
        if not r["passed"]:
            lines += [f"### {r['case_id']} {r['category']}", f"- 문의: {r['text']}", f"- 문제: {'; '.join(r['problems'])}",
                      f"- 분류: {r.get('classified')}, 규칙: {r.get('rules')}", f"- 답변: {r['reply']}", ""]
    lines += ["## 사람이 채점할 것", "", HUMAN_REVIEW, "", "| 사례 | 유형 | 답변 |", "|---|---|---|"]
    lines += [f"| {r['case_id']} | {r['category']} | {r['reply'].replace(chr(10), ' ')} |" for r in results if r["passed"]]
    (out_dir / "summary.md").write_text("\n".join(lines), encoding="utf-8")
    print(f"통과 {ok}/{n}, 분류 일치 {cls}/{n}, {elapsed:.0f}초, 호출 {len(use)}회 -> {out_dir}")
    print(Counter(p.split(' ')[0] for r in results for p in r["problems"]))


if __name__ == "__main__":
    main()
