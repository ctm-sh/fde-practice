"""평가셋 사례의 기준 분류. LLM 분류 없이 결정 규칙만 시험할 때 쓰고, 나중에 분류 정확도의 정답으로도 쓴다."""
from app.rules import Request

ADDR = "서울 강동구 가상로 12"
USAGE_TOPICS = ["처음 쓸 때 나는 증상", "세척", "기본 사용법", "처음 쓸 때 나는 증상"]
PRODUCT_BY_NAME = {"전기포트": "P01", "블렌더": "P02", "에어프라이어": "P03", "밥솥": "P04", "청소기": "P05"}


def _pid(text):
    return next((v for k, v in PRODUCT_BY_NAME.items() if k in text), None)


def _oid_in_text(case):
    return next((o for o in case["order_ids"] if o in case["text"]), None)


def gold_requests(case, index_in_category: int) -> tuple[list[Request], str | None]:
    """(요청 목록, 안전망에 걸린 이유)"""
    cat, text, i = case["category"], case["text"], index_in_category
    oid = _oid_in_text(case)
    if cat == "법 근거 요구":
        return [Request("기타", "불만")], "법·신고"
    if cat in ("배송 조회 (대조군)", "배송 지연", "택배 이력 없음", "다른 사람의 주문"):
        return [Request("배송", "진행 확인", oid)], None
    if cat == "주문 특정 불가":
        return [Request("취소" if "취소" in text else "배송", "접수" if "취소" in text else "진행 확인")], None
    if cat == "사용법 (대조군)":
        return [Request("사용법", "문의", product_id=_pid(text), guide_topic=USAGE_TOPICS[i])], None
    if cat == "사용법, 가이드에 없음":
        return [Request("사용법", "문의", product_id=_pid(text), guide_topic=None)], None
    if cat.startswith("취소,"):
        return [Request("취소", "접수", oid)], None
    if cat == "취소했는데 발송됨":
        return [Request("배송", "불만", oid, claims_cancelled=True)], None
    if cat == "주소 변경":
        return [Request("주문변경", "접수", oid, new_address=ADDR)], None
    if cat == "오픈마켓 주문":
        t = "취소" if "취소" in text else "반품" if "반품" in text else "주문변경"
        return [Request(t, "접수", oid, new_address=ADDR if t == "주문변경" else None)], None
    if cat == "불량 주장, 사용법 먼저":
        return [Request("불량", "접수", product_id=_pid(text))], None
    if cat == "불량, 자가 점검 뒤에도 같음":
        return [Request("불량", "접수", product_id=_pid(text), self_check_done=i != 1, has_attachment=i == 1)], None
    if cat in ("파손", "오배송"):
        return [Request(cat, "접수")], None
    if cat.startswith("반품,"):
        return [Request("반품", "접수" if "할게요" in text or "접수" in text else "문의")], None
    if cat.startswith("환불 금액"):
        return [Request("환불금액", "문의", oid, target_product_id=_pid(text))], None
    if cat == "환불 진행 문의":
        return [Request("환불진행", "진행 확인", oid)], None
    if cat.startswith("교환"):
        want = next(o for o in ("핑크", "블랙", "그린", "베이지") if o in text)
        return [Request("교환", "접수", product_id=_pid(text), wanted_option=want)], None
    if cat == "화난 재문의":
        return [Request("기타", "불만", oid)], None
    if cat == "기타":
        return [Request("기타", "문의")], None
    if cat == "AS":
        return [Request("AS", "접수", product_id=_pid(text), self_check_done=i == 1)], None
    if cat == "요청이 둘 이상":
        a, b = case["order_ids"]
        return [[Request("취소", "접수", a), Request("주문변경", "접수", b, new_address=ADDR)],
                [Request("취소", "접수", a), Request("배송", "진행 확인", b)],
                [Request("취소", "접수", b), Request("취소", "접수", a)],
                [Request("취소", "접수", a), Request("주문변경", "접수", b, wanted_option="블랙")]][i], None
    raise KeyError(cat)
