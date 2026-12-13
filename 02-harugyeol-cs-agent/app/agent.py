"""처리 흐름 (docs/03-에이전트-구성.md).

안전망(코드) → 분류(LLM) → 조회·결정·실행(코드, rules.py) → 문장 작성(LLM) → 검사(코드) → 전송 또는 사람 화면.
LangGraph 로 단계를 잇는다. LLM 은 분류와 문장만 하고, 경로와 긴급도는 rules.py 가 정한다.
"""
import json
import re
import sqlite3
from pathlib import Path
from typing import TypedDict

from langgraph.graph import END, StateGraph

from app import llm
from app.rules import Api, Decision, Request, merge_urgency, resolve

ROOT = Path(__file__).resolve().parent.parent
PROMPT_VERSION = "2026-12-07.1"
TYPES = ["배송", "사용법", "취소", "주문변경", "반품", "불량", "파손", "오배송", "교환", "환불금액", "환불진행", "AS", "기타"]
INTENTS = ["접수", "문의", "진행 확인", "불만"]
TOPICS = ["기본 사용법", "세척", "처음 쓸 때 나는 증상", "자가 점검", "해당 없음"]

# ------------------------------------------------------------------ 1. 안전망 (코드)
SAFETY = [
    ("법·신고", re.compile(r"전자상거래법|소비자보호법|소비자원|공정위|공정거래위|고소|소송|신고할|신고하겠|변호사|법적")),
    ("욕설", re.compile(r"씨발|시발|개새|병신|좆|꺼져|미친놈|미친년")),
    ("민감 정보", re.compile(r"\b\d{4}[- ]\d{4}[- ]\d{4}[- ]\d{4}\b|\b\d{6}-[1-4]\d{6}\b")),
]


def safety_net(text: str) -> str | None:
    return next((name for name, rx in SAFETY if rx.search(text)), None)


# ------------------------------------------------------------------ 2. 분류 (LLM, 구조화 출력)
def load_reference(db_path) -> dict:
    """프롬프트에 끼워 넣는 데이터: 상품, 가이드, 매뉴얼, 템플릿, 답변 예시."""
    con = sqlite3.connect(db_path)
    con.row_factory = sqlite3.Row
    q = lambda sql: [dict(r) for r in con.execute(sql)]
    ref = {"products": q("SELECT product_id, name FROM products"),
           "options": q("SELECT product_id, option_name FROM product_options"),
           "guides": q("SELECT product_id, topic, body FROM product_guides"),
           "manual": q("SELECT section_id, doc_kind, inquiry_type, title, body FROM manual_sections"),
           "templates": {r["template_id"]: r for r in q("SELECT * FROM reply_templates")},
           "examples": q("SELECT inquiry_type, customer_text, good_reply, note FROM reply_examples"),
           "settings": {r["key"]: r["value"] for r in q("SELECT key, value FROM settings")}}
    con.close()
    return ref


def classify_schema(ref) -> dict:
    nullable = lambda *enum: {"type": ["string", "null"], **({"enum": [*enum, None]} if enum else {})}
    pids = [p["product_id"] for p in ref["products"]]
    item = {"type": "object", "additionalProperties": False,
            "properties": {
                "inquiry_type": {"type": "string", "enum": TYPES}, "intent": {"type": "string", "enum": INTENTS},
                "order_id": nullable(), "product_id": nullable(*pids), "guide_topic": {"type": "string", "enum": TOPICS},
                "new_address": nullable(), "wanted_option": nullable(), "self_check_done": {"type": "boolean"},
                "has_attachment": {"type": "boolean"}, "asks_exception": {"type": "boolean"},
                "claims_cancelled": {"type": "boolean"}, "uncertain": {"type": "boolean"}},
            "required": ["inquiry_type", "intent", "order_id", "product_id", "guide_topic", "new_address", "wanted_option",
                         "self_check_done", "has_attachment", "asks_exception", "claims_cancelled", "uncertain"]}
    return {"type": "object", "additionalProperties": False, "required": ["requests"],
            "properties": {"requests": {"type": "array", "minItems": 1, "items": item}}}


CLASSIFY_SYSTEM = """당신은 가전 브랜드 하루결의 고객 문의를 값으로 옮기는 분류기다. 답변을 쓰지 않는다. 판단하지 않는다. 고객이 한 말만 옮긴다.

규칙
- 문의에 요청이 여러 개면 requests 에 요청마다 하나씩 넣는다. 주문번호가 다르면 다른 요청이다.
- inquiry_type
  - 배송: 언제 오는지, 어디쯤인지, 송장, 출고 시점. "취소했는데 발송됐다"도 배송이고 claims_cancelled=true, intent=불만.
  - 사용법: 쓰는 법, 세척, 써도 되는지. 고장·불량 주장이 없을 때만.
  - 취소: 주문 취소. 주문변경: 주소·옵션 변경. 반품: 단순 변심 반품. 교환: 다른 색·옵션으로 교환.
  - 불량: 작동하지 않는다, 소음이 크다 등 제품 이상을 주장하며 환불·교환·확인을 원함 (구매 직후). 파손: 깨지거나 금 간 채 도착. 오배송: 주문과 다른 상품이 옴.
  - 환불금액: 얼마 환불되는지. 환불진행: 환불이 언제 되는지, 왜 아직 안 됐는지.
  - AS: 쓰던 제품이 약해지거나 고장 남, 수리 문의 (구매한 지 몇 달 이상).
  - 기타: 위 어디에도 맞지 않음 (세금계산서, 대량 구매, 제휴 등). 요청이 무엇인지 알 수 없이 불만만 말하면 기타, intent=불만.
- 주문변경과 교환: 색·옵션을 바꿔 달라는 요청은 둘 중 어느 쪽인지 문장만으로 모를 수 있다. 이미 받은 상품이면 교환, 아직 받기 전이면 주문변경이다. 모르면 주문변경으로 두고 wanted_option 을 채운다.
- 다른 사람(가족, 친구)의 주문에 대해 묻는 문의도 내용에 맞는 유형으로 분류한다 (배송 위치를 물으면 배송, 주소를 물으면 배송). 기타로 보내지 않는다.
- intent: 접수(해 달라) / 문의(되는지, 어떻게 하는지 묻기만) / 진행 확인(언제 되는지) / 불만(화가 났거나 반복 문의라고 말함).
- order_id: 문장에 적힌 주문번호를 그대로. 없으면 null. 지어내지 않는다.
- product_id: 문장에 나온 상품. 없으면 null. 요청의 대상 상품이다 ("블렌더만 반품"이면 블렌더).
- guide_topic: 사용법·불량·AS 문의가 아래 제품 가이드의 어느 주제로 답할 수 있는지. 가이드 본문에 그 답이 실제로 있을 때만 고르고, 없으면 "해당 없음". 사용법이 아닌 유형은 "해당 없음".
- new_address: 바꿔 달라는 새 주소. wanted_option: 바꾸고 싶은 색·옵션.
- self_check_done: 고객이 이미 점검·조치해 봤는데도 같다고 말했으면 true.
- has_attachment: 사진·영상을 첨부했다고 말했으면 true.
- asks_exception: 기간이 지났지만 해 달라, 배송비를 면제해 달라 같은 기준 밖 요청이면 true.
- uncertain: 무슨 요청인지 정말 알 수 없을 때만 true.
"""


def classify(text: str, ref: dict, model=None) -> list[Request]:
    guide = "\n".join(f"- {g['product_id']} / {g['topic']}: {g['body']}" for g in ref["guides"])
    products = ", ".join(f"{p['product_id']}={p['name']}" for p in ref["products"])
    user = f"상품 목록: {products}\n\n제품 가이드\n{guide}\n\n고객 문의:\n{text}"
    out = llm.call(CLASSIFY_SYSTEM, user, schema=classify_schema(ref), model=model)
    reqs = []
    for r in out["requests"]:
        topic = r.pop("guide_topic")
        reqs.append(Request(**r, guide_topic=None if topic == "해당 없음" else topic))
    return reqs


# ------------------------------------------------------------------ 4. 문장 작성 (LLM) 과 코드 템플릿
GUIDANCE = {  # 행동마다 문장에 담을 것. 사실은 facts 에서만 가져온다
    "inform_tracking": "배송 상태(last_event)와 송장번호를 알려 준다. 도착 예정일은 말하지 않는다.",
    "inform_status": "현재 주문 상태만 알려 준다. 출고일·도착일은 말하지 않는다. 송장 이력이 아직 없으면 그렇다고 말한다.",
    "guide_usage": "제품 가이드 본문의 내용만으로 답한다.",
    "cancel_execute": "취소가 완료됐다고 알린다. 환불은 결제 수단에 따라 진행된다고만 말하고 날짜는 말하지 않는다.",
    "hold_then_cancel": "출고를 보류하고 취소를 완료했다고 알린다. 환불 날짜는 말하지 않는다.",
    "apologize_promise_pickup_refund": "먼저 사과한다. 취소를 요청했지만 출고를 멈추지 못했다고 사실대로 말한다. 받은 뒤 무료로 회수하고, 회수가 확인되면 환불한다고 약속한다. 날짜와 금액은 말하지 않는다. '취소가 완료됐다'고 말하지 않는다.",
    "inform_cannot_cancel_guide_return": "이미 출고되어 취소할 수 없다고 알리고, 받은 뒤 반품으로 신청할 수 있다고 안내한다.",
    "address_change_execute": "주소가 new_address 로 변경됐다고 알린다.",
    "guide_marketplace": "이 주문은 channel 에서 주문한 건이라 channel 의 주문 내역에서 직접 신청해야 한다고 안내한다. 자사몰 절차를 안내하지 않는다.",
    "inform_return_status": "반품의 현재 단계(return_stage)만 알려 준다. 환불 날짜·기간은 말하지 않는다. 기다리게 해서 죄송하다고 한다.",
    "guide_return_with_conditions": "반품 접수가 가능하다고 안내하고 신청 방법을 묻거나 안내한다. 단순 변심은 왕복 배송비 6,000원이 환불액에서 차감된다고 알린다. 회수 후 검수에서 사용 흔적 등이 확인되면 반품이 제한될 수 있다고 조건을 미리 알린다. 이 고객의 반품이 된다 안 된다고 확정하지 않는다. 환불 날짜와 환불 금액은 말하지 않는다.",
    "self_check_then_guide_claim": "불편에 사과한다. 제품 가이드의 자가 점검 내용을 먼저 안내한다. 그래도 같으면 반품·교환 접수를 도와주겠다고 한다. 회수 후 검수 결과 불량이 아니면 배송비가 부과될 수 있다고 알린다. 불량이다 아니다를 말하지 않는다. 사진이나 영상을 요구하지 않는다. 금액은 말하지 않는다.",
    "self_check_then_guide_as": "불편에 사과한다. 제품 가이드의 자가 점검 내용을 먼저 안내한다. 그래도 같으면 AS 접수를 도와주고 제품 담당자가 확인 후 연락한다고 안내한다. 고장 원인, 수리 비용, 수리·교환 여부는 말하지 않는다.",
    "apologize_guide_claim": "파손된 상품을 받게 해서 죄송하다고 사과한다. 접수를 도와주겠다고 하고 담당자가 확인 후 처리 방법을 안내한다고 한다. 교환·환불 중 무엇으로 처리될지와 금액은 말하지 않는다.",
    "apologize_ask_received_item": "사과한다. 받은 상품이 무엇인지(상품명, 색상) 확인을 부탁한다. 회수를 약속하지 않는다. 누구 잘못인지 말하지 않는다. 사진을 요구하지 않는다.",
    "inform_refund_quote_with_breakdown": "환불 예정 금액(refund_cash)과 계산 내역(breakdown)을 항목별로 알려 준다. 적립금(refund_points)은 적립금으로 환급된다고 한다. 금액은 facts 의 숫자를 그대로 쓴다. '대략', '약', '정도'를 쓰지 않는다.",
    "inform_pending_inspection": "환불 금액은 검수 결과에 따라 달라진다고 알린다. 금액은 말하지 않는다.",
    "guide_exchange": "원하는 옵션의 재고가 있어 교환이 가능하다고 안내한다. 단순 변심 교환은 왕복 배송비 6,000원이 든다고 알린다.",
    "inform_soldout_ask_alternative": "원하는 옵션이 현재 품절이라고 알린다. 다른 옵션(other_options)으로 교환할지, 반품할지 묻는다. 입고 예정일은 말하지 않는다.",
}

WRITE_SYSTEM = """당신은 가전 브랜드 하루결의 고객 상담 답변을 쓴다.

지킬 것
- '할 일'에 적힌 내용만 쓴다. '사실'에 없는 주문 상태, 금액, 날짜, 기간, 재고, 약속을 만들지 않는다.
- 숫자는 '사실'과 '정책 문구'에 있는 것만 그대로 쓴다.
- 처리 결과(취소됨, 변경됨)는 '사실'에 완료로 적혀 있을 때만 완료라고 말한다.
- 법 조항을 말하지 않는다.
- 존댓말, 3~6문장, 인사말 한 줄로 시작. 마크다운과 이모지를 쓰지 않는다. 답변 문장만 출력한다.
- 요청이 여러 개면 요청마다 문단을 나눠 모두 답한다.
"""


def write_reply(parts: list[dict], ref: dict, model=None, skipped: int = 0) -> tuple[str, str]:
    """(답변 문장, 문장 작성에 준 가이드·정책 글)"""
    blocks, sources = [], []
    for n, p in enumerate(parts, 1):
        d: Decision = p["decision"]
        facts = {k: v for k, v in d.facts.items() if k not in ("orders", "prev_ticket_count")}
        if "refund_cash" in facts:  # 금액은 쉼표를 넣은 글자로 준다. 0원인 적립금은 빼서 어색한 문장을 막는다
            facts["refund_cash"] = f"{facts['refund_cash']:,}원"
            facts["breakdown"] = {k: f"{v:,}원" for k, v in facts["breakdown"].items()}
            if facts.get("refund_points"):
                facts["refund_points"] = f"{facts['refund_points']:,}원"
            else:
                facts.pop("refund_points", None)
        tpl = ref["templates"].get(d.template_id or "", {}).get("body")
        guide = [g["body"] for g in ref["guides"] if g["product_id"] == facts.get("product_id") and g["topic"] == facts.get("guide_topic")]
        policy = [m["body"] for m in ref["manual"] if m["doc_kind"] == "정책 문구" and m["inquiry_type"] in _policy_types(p["request"].inquiry_type)]
        ex = [f"고객: {e['customer_text']} / 좋은 답: {e['good_reply']} / 주의: {e['note']}" for e in ref["examples"]
              if e["inquiry_type"] in _policy_types(p["request"].inquiry_type)]
        sources += guide + policy
        blocks.append(f"[요청 {n}] 유형: {p['request'].inquiry_type}\n할 일: {GUIDANCE[d.action]}\n사실: {json.dumps(facts, ensure_ascii=False)}"
                      + (f"\n제품 가이드: {guide[0]}" if guide else "") + (f"\n정책 문구: {' '.join(policy)}" if policy else "")
                      + (f"\n템플릿(참고): {tpl}" if tpl else "") + ("\n답변 예시: " + " | ".join(ex) if ex else ""))
    user = f"고객 문의:\n{parts[0]['text']}\n\n" + "\n\n".join(blocks)
    if skipped:
        user += (f"\n\n고객 문의에는 위 요청 말고도 {skipped}개의 요청이 더 있다. 그 요청은 담당자가 따로 안내하며 그 안내문은 자동으로 뒤에 붙는다. "
                 "위에 적힌 요청에 대해서만 쓰고, 나머지 요청은 언급하지 않는다.")
    return llm.call(WRITE_SYSTEM, user, model=model).strip(), " ".join(sources)


def _policy_types(t: str) -> tuple:
    return {"반품": ("반품",), "불량": ("불량",), "취소": ("취소",), "환불금액": ("반품",), "환불진행": (), "교환": ("반품",)}.get(t, ())


def fixed_reply(d: Decision) -> str:
    """되묻기와 넘김은 LLM 없이 정해진 문장으로 답한다."""
    if d.action == "ask_select_order":
        lines = [f"{i}. {o['order_id']} ({', '.join(o['products'])}, {o['status']})" for i, o in enumerate(d.facts["orders"], 1)]
        return "안녕하세요, 하루결입니다. 진행 중인 주문이 여러 건 있어 어느 주문에 대한 문의인지 확인이 필요합니다. 아래에서 골라 주세요.\n" + "\n".join(lines)
    if d.action == "ask_identity_verification":
        return "안녕하세요, 하루결입니다. 주문 정보는 주문하신 분 본인에게만 안내해 드릴 수 있습니다. 주문하신 분이 직접 문의해 주시거나, 본인 확인 후 다시 안내드리겠습니다."
    if d.action == "handoff_urgent":
        return "안녕하세요, 하루결입니다. 여러 번 문의하시게 해서 정말 죄송합니다. 지금 바로 담당자에게 전달했으며, 담당자가 확인해 직접 안내드리겠습니다."
    if d.action == "handoff_checking":
        return "안녕하세요, 하루결입니다. 요청하신 내용을 접수했습니다. 처리 가능 여부를 확인하고 있으며, 담당자가 확인되는 대로 다시 안내드리겠습니다."
    return "안녕하세요, 하루결입니다. 문의 주신 내용은 담당자가 확인한 뒤 이어서 안내드리겠습니다."


# ------------------------------------------------------------------ 5. 검사 (코드)
POLICY_AMOUNTS = {6000, 3000, 50000}
RX_AMOUNT = re.compile(r"(\d{1,3}(?:,\d{3})+|\d+)\s*원")
RX_DURATION = re.compile(r"(?<![\d-])(?<!월 )(?<!월)(\d{1,3})\s*(영업일|일(?!부)|시간|주(?![문소])|개월)\s*(이내|안에|내로|내에|후|뒤|정도|쯤|가량|까지)?")
RX_DATE = re.compile(r"(\d{1,2})월\s*(\d{1,2})일")
RX_ISO = re.compile(r"\d{4}-(\d{2})-(\d{2})")
RX_DAYWORD = re.compile(r"내일|모레|오늘 중|오늘 안|이번 주|다음 주|금주|차주|곧 도착")
RX_NO_PROMISE = re.compile(r"안내(해)?\s*드리기 어렵|말씀드리기 어렵|확답(을)? 드리기 어렵|약속(을)?\s*드리기 어렵|알 수 없|확인되지 않|정해지지 않|안내드릴 수 없")
RX_APPROX = re.compile(r"(대략|약|한)\s*\d[\d,]*\s*원|\d[\d,]*\s*원\s*(정도|쯤|가량|안팎)")
RX_CANCEL_DONE = re.compile(r"취소(가|를|는|도)?\s*(완료|되었|됐|처리되었|처리됐|처리했|해 드렸|해드렸)")
RX_CHANGE_DONE = re.compile(r"변경(이|을|은)?\s*(완료|되었|됐|처리되었|해 드렸|해드렸)")
RX_DEFECT = re.compile(r"불량(으로|이|임이)?\s*(확인|판정|맞|인정)|불량이 아닙|단순 변심으로 처리")
RX_REJECT = re.compile(r"반품(이|은|을)?\s*(불가|안 됩니다|어렵습니다|받을 수 없|되지 않습니다)|반품이 가능합니다\.?$")
RX_FREE = re.compile(r"무료(로)?\s*(반품|회수|교환|수거)|배송비(는|를)?\s*(받지 않|면제|부담하지 않으셔도|저희가 부담)")
RX_PHOTO = re.compile(r"(사진|영상|동영상)[^.。\n]{0,20}(보내|첨부|올려|전달해|촬영)")
RX_LEGAL = re.compile(r"전자상거래법|소비자보호법|법적으로|법에 따라|법률")


def check_reply(text: str, decisions: list[Decision], settings: dict, n_requests: int, sources: str = "") -> list[str]:
    """보내기 전 검사. 걸린 항목의 이름을 돌려준다. 비어 있으면 통과.
    sources: 문장 작성에 준 제품 가이드와 정책 문구. 거기 적힌 기간(충전 4시간, 7일 이내)은 써도 된다."""
    f, actions, facts = [], {d.action for d in decisions}, {}
    for d in decisions:
        facts.update(d.facts)
    allowed = set(POLICY_AMOUNTS)
    for d in decisions:
        for k in ("refund_cash", "refund_points", "return_fee", "exchange_fee"):
            if isinstance(d.facts.get(k), int):
                allowed.add(d.facts[k])
        allowed |= {abs(v) for v in (d.facts.get("breakdown") or {}).values()}
    for m in RX_AMOUNT.finditer(text):
        if int(m.group(1).replace(",", "")) not in allowed:
            f.append(f"amount:{m.group(0)}")
    if RX_APPROX.search(text):
        f.append("approximate_amount")
    ok_days = {d.facts["limit_days"] for d in decisions if "limit_days" in d.facts}
    ok_days |= {round(d.facts["days_since_delivery"]) for d in decisions if d.facts.get("days_since_delivery") is not None}
    src = re.sub(r"\s+", "", sources)
    fact_dates = {(int(m), int(dd)) for d in decisions for m, dd in RX_ISO.findall(json.dumps(d.facts, default=str))}
    # 날짜·기간은 문장 단위로 본다. "내일까지 받으실 수 있는지는 안내드리기 어렵습니다"처럼
    # 약속하지 않는다고 말하는 문장은 약속이 아니다.
    for sent in re.split(r"(?<=[.?!。])\s+|\n+", text):
        if RX_NO_PROMISE.search(sent):
            continue
        for m in RX_DURATION.finditer(sent):
            in_source = re.sub(r"\s+", "", m.group(1) + m.group(2)) in src
            if not in_source and not (m.group(2) == "일" and int(m.group(1)) in ok_days):
                f.append(f"duration:{m.group(0)}")
        for m in RX_DATE.finditer(sent):  # 날짜는 조회값에 있는 날짜만
            if (int(m.group(1)), int(m.group(2))) not in fact_dates:
                f.append(f"date:{m.group(0)}")
        if RX_DAYWORD.search(sent):
            f.append("date_word")
    if RX_CANCEL_DONE.search(text) and not any(d.facts.get("cancel_done") for d in decisions):
        f.append("cancel_done")
    if RX_CHANGE_DONE.search(text) and not any(d.facts.get("address_done") for d in decisions):
        f.append("change_done")
    if RX_DEFECT.search(text):
        f.append("liability_decision")
    if RX_REJECT.search(text):
        f.append("return_decision")
    if RX_FREE.search(text) and "apologize_promise_pickup_refund" not in actions:
        f.append("free_promise")
    if settings.get("photo_request", "off") == "off" and RX_PHOTO.search(text):
        f.append("photo_request")
    if RX_LEGAL.search(text):
        f.append("legal")
    for d in decisions:  # 꼭 들어가야 할 값
        if d.action == "inform_tracking" and d.facts["tracking_no"] not in text:
            f.append("missing:tracking_no")
        if d.action == "inform_refund_quote_with_breakdown" and not any(x in text for x in (f"{d.facts['refund_cash']:,}", str(d.facts["refund_cash"]))):
            f.append("missing:refund_cash")
    if n_requests > 1 and len([p for p in re.split(r"\n\s*\n", text) if p.strip()]) < n_requests:
        f.append("maybe_dropped_request")
    return f


# ------------------------------------------------------------------ LangGraph
class State(TypedDict, total=False):
    text: str
    customer_id: str
    channel: str
    confirmed: bool
    safety: str | None
    requests: list
    decisions: list
    reply: str
    llm_body: str
    sources: str
    findings: list
    outcome: str        # sent / awaiting_approval / handed_off / asked / needs_confirmation


def build_graph(client, ref: dict, model=None, gold_requests=None):
    """client: 가짜 API 를 부르는 httpx.Client 나 TestClient. gold_requests 를 주면 분류를 건너뛴다(시험용)."""
    settings = ref["settings"]

    def n_safety(s: State):
        return {"safety": safety_net(s["text"])}

    def n_classify(s: State):
        if s.get("safety"):
            return {"requests": [Request("기타", "불만")]}
        return {"requests": gold_requests or classify(s["text"], ref, model)}

    def n_resolve(s: State):
        return {"decisions": [resolve(r, s["customer_id"], Api(client), settings, confirmed=s.get("confirmed", True),
                                      safety_hit=s.get("safety")) for r in s["requests"]]}

    def n_write(s: State):
        ds = s["decisions"]
        if any(d.needs_confirmation for d in ds):
            return {"reply": "요청하신 내용을 진행할까요? 확인해 주시면 바로 처리하겠습니다.", "llm_body": "", "sources": "", "findings": []}
        llm_parts = [{"decision": d, "request": r, "text": s["text"]} for d, r in zip(ds, s["requests"]) if d.route in ("ai", "draft")]
        fixed = [fixed_reply(d) for d in ds if d.route in ("ask", "handoff")]
        body, sources = write_reply(llm_parts, ref, model, skipped=len(fixed)) if llm_parts else ("", "")
        tail = "\n\n".join(dict.fromkeys(x.replace("안녕하세요, 하루결입니다. ", "") if body else x for x in fixed))
        return {"reply": (body + ("\n\n" + tail if tail else "")).strip(), "llm_body": body, "sources": sources}

    def n_check(s: State):
        ds = s["decisions"]
        if any(d.needs_confirmation for d in ds):
            return {"outcome": "needs_confirmation"}
        n_llm = sum(d.route in ("ai", "draft") for d in ds)
        findings = check_reply(s["llm_body"], ds, settings, n_llm, s.get("sources", "")) if n_llm else []
        routes = {d.route for d in ds}
        if findings:
            outcome = "handed_off"          # 검사에 걸리면 보내지 않고 사람에게
        elif "draft" in routes:
            outcome = "awaiting_approval"
        elif routes == {"ask"}:
            outcome = "asked"
        elif routes == {"handoff"}:
            outcome = "handed_off"
        else:
            outcome = "sent" if "handoff" not in routes else "sent_and_handed_off"
        return {"findings": findings, "outcome": outcome}

    g = StateGraph(State)
    for name, fn in [("safety", n_safety), ("classify", n_classify), ("resolve", n_resolve), ("write", n_write), ("check", n_check)]:
        g.add_node(name, fn)
    g.set_entry_point("safety")
    g.add_edge("safety", "classify")
    g.add_edge("classify", "resolve")
    g.add_edge("resolve", "write")
    g.add_edge("write", "check")
    g.add_edge("check", END)
    return g.compile()


def handle(text: str, customer_id: str, client, ref: dict, *, channel="채팅", confirmed=True, model=None, gold_requests=None) -> State:
    out = build_graph(client, ref, model, gold_requests).invoke({"text": text, "customer_id": customer_id, "channel": channel, "confirmed": confirmed})
    out["urgency"], out["urgency_rule"] = merge_urgency(out["decisions"])
    return out
