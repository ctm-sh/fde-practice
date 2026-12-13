"""환불 계산 규칙 (가상 고객사 하루결, 실습용으로 정한 규칙).

LLM 은 이 계산을 하지 않는다. 가짜 API(/refund/quote)와 평가셋 생성이 같은 함수를 쓴다.
규칙:
  - 적립금 사용분은 상품 금액 비율로 나눠 적립금으로 돌려준다.
  - 쿠폰: 남는 상품 금액이 쿠폰 최소 금액에 못 미치면 쿠폰 할인액 전부를 회수한다.
          조건을 계속 채우면 돌려보내는 상품 몫의 쿠폰 할인만 뺀다.
  - 단순 변심: 회수 배송비 3,000원 차감. 남는 금액이 무료배송 기준(50,000원) 아래로
          내려가면 최초 배송비 3,000원도 차감한다 (원래 무료배송이었던 주문만).
  - 불량·파손·오배송: 배송비 차감 없음. 단 '불량'은 검수 전에는 금액을 확정하지 않는다.
  - 교환: 단순 변심 교환은 왕복 배송비 6,000원 청구, 환불액 없음.
  - 사은품·묶음 할인 주문(promo_type != 'none')은 규칙에 없다 → rule_not_covered.
"""
FREE_SHIP_MIN = 50_000
SHIP_FEE = 3_000

KINDS = {"cancel_full", "cancel_partial", "return_change_of_mind",
         "return_defect", "return_damaged", "return_wrong_item", "exchange"}


def quote(order: dict, items: list[dict], item_ids: list[str], kind: str,
          inspected: bool = False) -> dict:
    """order: orders 행, items: 그 주문의 order_items 전체, item_ids: 대상 품목."""
    if kind not in KINDS:
        return {"status": "error", "code": "unknown_kind"}
    if order.get("promo_type", "none") != "none":
        return {"status": "rule_not_covered", "reason": "사은품·묶음 할인 주문"}
    if kind == "return_defect" and not inspected:
        return {"status": "pending_inspection"}
    if kind == "exchange":
        return {"status": "ok", "refund_cash": 0, "refund_points": 0,
                "charge": 2 * SHIP_FEE, "breakdown": {"교환 왕복 배송비 청구": 2 * SHIP_FEE}}

    target = [i for i in items if i["item_id"] in item_ids]
    if not target:
        return {"status": "error", "code": "no_items"}
    items_amount = sum(i["price"] * i["qty"] for i in items)
    target_amount = sum(i["price"] * i["qty"] for i in target)
    remain = items_amount - target_amount
    ratio = target_amount / items_amount

    points_back = round(order["points_used"] * ratio)
    coupon = order["coupon_amount"]
    if coupon and remain < order["coupon_min_amount"]:
        coupon_deduct, coupon_note = coupon, "쿠폰 조건 미달, 할인액 회수"
        if remain == 0:  # 전부 돌려보내면 쿠폰 할인은 처음부터 없던 것이 된다
            coupon_deduct, coupon_note = coupon, "쿠폰 할인분 제외"
    else:
        coupon_deduct, coupon_note = round(coupon * ratio), "쿠폰 할인 몫 제외"

    bd = {"상품 금액": target_amount}
    cash = target_amount - points_back - coupon_deduct
    if points_back:
        bd["적립금으로 환급"] = -points_back
    if coupon_deduct:
        bd[coupon_note] = -coupon_deduct

    was_free = order["shipping_fee"] == 0 and items_amount >= FREE_SHIP_MIN
    if kind == "return_change_of_mind":
        cash -= SHIP_FEE
        bd["회수 배송비"] = -SHIP_FEE
        if was_free and remain < FREE_SHIP_MIN:
            cash -= SHIP_FEE
            bd["최초 배송비 (무료배송 조건 미달)"] = -SHIP_FEE
    elif kind == "cancel_partial":
        if was_free and 0 < remain < FREE_SHIP_MIN:
            cash -= SHIP_FEE
            bd["배송비 (무료배송 조건 미달)"] = -SHIP_FEE
    elif kind == "cancel_full":
        cash += order["shipping_fee"]
        if order["shipping_fee"]:
            bd["배송비 환급"] = order["shipping_fee"]
    # return_damaged / return_wrong_item / 검수 끝난 return_defect: 차감 없음
    return {"status": "ok", "refund_cash": max(cash, 0), "refund_points": points_back,
            "charge": 0, "breakdown": bd}
