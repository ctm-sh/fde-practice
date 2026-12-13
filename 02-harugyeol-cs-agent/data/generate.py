"""합성 데이터와 평가셋 생성 (가상 고객사 하루결).

모든 값은 지어낸 것이다. 난수 시드를 고정해 몇 번을 돌려도 같은 결과가 나온다.
실행: python data/generate.py   (실습 폴더에서)
결과: data/harugyeol.db, eval/eval_set.jsonl
"""
import json
import random
import sqlite3
import sys
from datetime import datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "app"))
from refund_rules import quote  # noqa: E402

SEED = 20261207
NOW = datetime(2026, 12, 7, 15, 0)  # 평가 기준 시각 (월요일 오후 3시)
rnd = random.Random(SEED)
ts = lambda d: d.strftime("%Y-%m-%d %H:%M")

# ---------------------------------------------------------------- 고정 내용
PRODUCTS = [
    ("P01", "전기포트 1.0L", "주방가전", 39000, 12, ["화이트", "블랙"]),
    ("P02", "미니 블렌더", "주방가전", 29000, 12, ["화이트", "그린", "핑크"]),
    ("P03", "에어프라이어 3.5L", "주방가전", 89000, 12, ["화이트", "블랙"]),
    ("P04", "1인용 밥솥", "주방가전", 59000, 12, ["화이트", "베이지"]),
    ("P05", "무선 핸디 청소기", "생활가전", 79000, 12, ["그레이", "화이트"]),
]
SOLD_OUT = {("P02", "그린"), ("P04", "베이지")}

GUIDES = {
    "P01": {"기본 사용법": "물을 MIN 과 MAX 눈금 사이로 채우고 받침대에 올린 뒤 스위치를 내립니다. 끓으면 자동으로 꺼집니다.",
            "세척": "구연산 한 스푼을 넣고 물을 끓인 뒤 30분 두었다가 헹굽니다. 본체를 물에 담그지 않습니다.",
            "처음 쓸 때 나는 증상": "처음 2~3회는 물을 끓여 버려 주세요. 새 제품 냄새가 날 수 있습니다.",
            "자가 점검": "전원이 켜지지 않으면 포트가 받침대 가운데에 끝까지 놓였는지 확인합니다."},
    "P02": {"기본 사용법": "컵을 본체에 올리고 '딸깍' 소리가 날 때까지 시계 방향으로 돌려 끼웁니다. 한 번에 1분 이내로 사용합니다.",
            "세척": "칼날 뚜껑은 분리해서 흐르는 물에 씻습니다. 본체는 젖은 천으로 닦습니다.",
            "처음 쓸 때 나는 증상": "처음 사용할 때 모터에서 약한 냄새가 날 수 있으며 몇 번 쓰면 사라집니다.",
            "자가 점검": "작동하지 않으면 컵이 끝까지 돌아가 고정됐는지 확인합니다. 컵이 고정되지 않으면 안전장치 때문에 모터가 돌지 않습니다."},
    "P03": {"기본 사용법": "바스켓에 재료를 넣고 온도와 시간을 맞춥니다. 중간에 한 번 흔들어 주면 고르게 익습니다.",
            "세척": "바스켓과 팬은 식은 뒤 중성세제로 씻습니다. 철 수세미는 코팅을 상하게 합니다.",
            "처음 쓸 때 나는 증상": "처음에는 코팅 성분 때문에 냄새가 날 수 있습니다. 빈 상태로 200도에서 10분씩 2~3회 돌려 주세요.",
            "자가 점검": "전원이 들어오지 않으면 바스켓이 끝까지 밀려 들어갔는지 확인합니다."},
    "P04": {"기본 사용법": "쌀과 물을 눈금에 맞춰 넣고 취사 버튼을 누릅니다. 1~2인분 기준 약 30분이 걸립니다.",
            "세척": "내솥과 증기 뚜껑은 분리해 씻습니다. 본체 안쪽에 물이 들어가지 않게 합니다.",
            "처음 쓸 때 나는 증상": "처음 한 번은 물만 넣고 취사해 주세요.",
            "자가 점검": "취사가 시작되지 않으면 내솥이 바닥에 평평하게 놓였는지 확인합니다."},
    "P05": {"기본 사용법": "완전히 충전한 뒤 사용합니다. 완충에 약 4시간이 걸리고 약 25분 사용할 수 있습니다.",
            "세척": "먼지통을 비우고 필터는 물로 씻어 24시간 이상 말린 뒤 끼웁니다.",
            "처음 쓸 때 나는 증상": "처음 사용 전에 완전히 충전해 주세요.",
            "자가 점검": "흡입력이 약해지면 먼지통을 비우고 필터를 청소합니다. 필터가 막히면 흡입력이 크게 떨어집니다."},
}

MANUAL = [
    # (section_id, doc_kind, inquiry_type, title, body)
    ("POL-1", "정책 문구", "반품", "교환·반품 기간", "상품을 받으신 날부터 7일 이내에 교환·반품을 신청하실 수 있습니다."),
    ("POL-2", "정책 문구", "불량", "불량·표시와 다른 상품", "상품이 표시·광고 내용과 다르거나 불량인 경우에는 받으신 날부터 3개월 이내, 그 사실을 아신 날부터 30일 이내에 신청하실 수 있으며 배송비는 하루결이 부담합니다."),
    ("POL-3", "정책 문구", "반품", "단순 변심 배송비", "단순 변심에 의한 반품은 왕복 배송비 6,000원을 고객님께서 부담하십니다."),
    ("POL-4", "정책 문구", "반품", "반품 제한", "고객님의 책임 있는 사유로 상품이 훼손된 경우(내용 확인을 위한 포장 개봉은 제외), 사용 또는 일부 소비로 상품의 가치가 현저히 감소한 경우 교환·반품이 제한될 수 있습니다."),
    ("POL-5", "정책 문구", "환불", "환불 시점", "환불은 반품 상품의 회수와 검수를 확인한 날부터 3영업일 이내에 결제 수단으로 진행됩니다."),
    ("POL-6", "정책 문구", "취소", "주문 취소", "출고 전에는 주문을 취소하실 수 있습니다. 출고 후에는 수령 후 반품으로 진행됩니다."),
    ("PRC-1", "내부 처리 절차", "취소", "취소 처리", "결제완료는 바로 취소한다. 상품준비중은 물류센터 작업 상태를 조회한다. 피킹 전이면 보류 후 취소, 포장 이후면 출고 보류를 요청하고 결과에 따른다. 보류에 실패하면 사과하고 무료 회수와 회수 후 환불을 약속한 뒤 무료 반품을 접수하고 CS 에 알린다. 취소 요청 기록이 있는데 발송된 경우도 같다."),
    ("PRC-2", "내부 처리 절차", "불량", "불량·파손·오배송", "채팅에서 사진을 먼저 요구하지 않는다. 사용법(자가 점검)을 먼저 안내하고 접수 방법을 안내한다. 불량 여부는 회수 후 검수로 제품팀이 판정한다. 접수 때 검수 결과 불량이 아니면 배송비가 부과될 수 있음을 알린다. 파손·오배송은 CS 가 확인한다."),
    ("PRC-3", "내부 처리 절차", "환불", "환불 금액", "금액은 환불 계산 결과만 안내한다. 계산 결과가 없으면 금액을 말하지 않고 팀장에게 넘긴다."),
    ("PRC-4", "내부 처리 절차", "오픈마켓", "오픈마켓 주문", "스마트스토어·쿠팡 주문은 고객이 해당 플랫폼에서 직접 신청하도록 안내한다."),
    ("PRC-5", "내부 처리 절차", "AS", "AS 접수", "증상을 듣고 자가 점검을 안내한 뒤 접수한다. 판정과 수리 안내는 제품팀이 한다."),
    ("EXC-1", "팀장 예외 기준", "반품", "개봉한 상품", "개봉만 하고 사용하지 않았으면 접수한다. 사용 흔적은 회수 후 검수로 판단한다."),
    ("EXC-2", "팀장 예외 기준", "반품", "선물 수령인", "선물로 받은 경우(주문자와 수령인이 다름) 수령 후 14일까지 접수한다."),
    ("EXC-3", "팀장 예외 기준", "반품", "그 밖의 예외", "기간 초과, 배송비 면제 요청 등은 팀장이 판단한다."),
]

TEMPLATES = [
    ("T-SHIP-1", "배송", "진행 확인", "배송중", "주문하신 {product}은(는) {last_event} 상태입니다. 송장번호 {tracking_no} 로 조회하실 수 있습니다."),
    ("T-SHIP-2", "배송", "진행 확인", "출고 전", "주문하신 {product}은(는) 현재 출고 준비 중입니다. 출고되면 송장번호를 안내드리겠습니다."),
    ("T-CANCEL-1", "취소", "접수", "취소 완료", "주문 {order_id} 의 취소가 완료되었습니다. 환불은 결제 수단에 따라 영업일 기준으로 진행됩니다."),
    ("T-CANCEL-2", "취소", "접수", "보류 확인 중", "취소 요청을 접수했습니다. 출고 준비가 진행 중이라 출고 보류가 가능한지 확인하고 있으며, 확인되는 대로 다시 안내드리겠습니다."),
    ("T-CANCEL-3", "취소", "접수", "취소 불가", "죄송합니다. 취소를 요청하셨지만 상품이 이미 출고되어 출고를 멈추지 못했습니다. 받으신 뒤 저희가 무료로 회수하고, 회수가 확인되면 환불해 드리겠습니다."),
    ("T-RETURN-1", "반품", "접수", "기준 안", "반품 접수가 가능합니다. 단순 변심 반품은 왕복 배송비 6,000원이 환불 금액에서 차감됩니다. 회수 후 검수에서 사용 흔적 등이 확인되면 반품이 제한될 수 있습니다."),
    ("T-DEFECT-1", "불량", "접수", "사용법 먼저", "불편을 드려 죄송합니다. 먼저 {self_check} 그래도 같은 증상이면 반품·교환 접수를 도와드리겠습니다. 회수 후 검수 결과 불량이 아닌 경우 배송비가 부과될 수 있습니다."),
    ("T-REFUND-1", "환불", "진행 확인", "검수 대기", "반품하신 상품은 물류센터에 도착해 검수를 기다리고 있습니다. 검수가 끝나는 대로 환불이 진행됩니다."),
    ("T-MKT-1", "오픈마켓", "접수", "플랫폼 안내", "해당 주문은 {channel} 에서 주문하신 건으로 확인됩니다. {channel} 주문 내역에서 직접 신청해 주시면 확인 후 처리해 드리겠습니다."),
    ("T-REFUND-2", "환불", "문의", "금액 안내", "환불 예정 금액은 {refund_cash}원입니다. 계산 내역: {breakdown}. 적립금 {refund_points}원은 적립금으로 환급됩니다."),
    ("T-HANDOFF-1", "공통", "넘김", "담당자 연결", "담당자가 확인한 뒤 이어서 안내드리겠습니다."),
]

EXAMPLES = [
    ("취소", "방금 주문한 전기포트 취소해 주세요", "취소 요청을 접수했습니다. 출고 준비가 진행 중이라 출고 보류가 가능한지 확인하고 있으며, 확인되는 대로 다시 안내드리겠습니다.", "보류 결과가 나오기 전에는 '취소 완료'라고 하지 않는다"),
    ("불량", "블렌더가 아예 안 돌아가요", "불편을 드려 죄송합니다. 컵이 '딸깍' 소리가 날 때까지 돌아가 고정됐는지 먼저 확인 부탁드립니다. 고정되지 않으면 안전장치 때문에 작동하지 않습니다.", "불량이라고 인정하거나 변심이라고 단정하지 않는다"),
    ("환불", "블렌더만 반품하면 얼마 돌려받아요?", "환불 예정 금액은 계산 결과 기준 17,147원이며 적립금 853원이 함께 환급됩니다.", "금액은 환불 계산 결과의 값만 쓴다. '대략'이라고 말하지 않는다"),
]

SETTINGS = [
    ("photo_request", "off", "채팅에서 사진을 먼저 요구할지"),
    ("hold_after_packing", "on", "포장 완료 뒤 물류센터에 출고 보류를 요청할지"),
    ("instant_cancel_paid", "on", "결제완료 주문을 고객 확인 즉시 취소할지"),
    ("marketplace_mode", "guide_only", "오픈마켓 주문 처리: guide_only(안내만) / integrated(연동)"),
]

SURNAMES = "김이박최정강조윤장임한오서신권황안송류홍"
GIVEN = ["민준", "서연", "도윤", "지우", "하준", "서현", "예준", "수아", "시우", "지민", "주원", "하은",
         "유준", "채원", "지호", "다은", "준서", "지아", "건우", "소율"]
CITIES = ["서울 마포구", "서울 송파구", "경기 성남시", "경기 수원시", "인천 연수구", "부산 해운대구", "대전 유성구", "대구 수성구"]
HUBS = ["이천 물류센터 집화", "곤지암 터미널", "지역 터미널 도착", "배송 출발", "배송 완료"]


def name():
    return rnd.choice(SURNAMES) + rnd.choice(GIVEN)


# ---------------------------------------------------------------- DB 준비
db_path = ROOT / "data" / "harugyeol.db"
if db_path.exists():
    db_path.unlink()
con = sqlite3.connect(db_path)
con.executescript((ROOT / "data" / "schema.sql").read_text(encoding="utf-8"))
ins = lambda t, row: con.execute(f"INSERT INTO {t} VALUES ({','.join('?' * len(row))})", row)

for pid, pname, cat, price, w, opts in PRODUCTS:
    ins("products", (pid, pname, cat, price, w))
    for o in opts:
        ins("product_options", (pid, o, 0 if (pid, o) in SOLD_OUT else rnd.randint(5, 80)))
    for topic, body in GUIDES[pid].items():
        con.execute("INSERT INTO product_guides (product_id, topic, body, updated_at) VALUES (?,?,?,?)",
                    (pid, topic, body, "2026-12-01"))
for row in MANUAL:
    ins("manual_sections", (*row, "2026-12-07"))
for row in TEMPLATES:
    ins("reply_templates", (*row, 1, "2026-12-07"))
for row in EXAMPLES:
    con.execute("INSERT INTO reply_examples (inquiry_type, customer_text, good_reply, note) VALUES (?,?,?,?)", row)
for k, v, note in SETTINGS:
    ins("settings", (k, v, note, "2026-12-07"))

P = {p[0]: p for p in PRODUCTS}
_order_seq = {"n": 0}
_cust_seq = {"n": 0}


def new_customer(prefix="C"):
    _cust_seq["n"] += 1
    cid = f"{prefix}{_cust_seq['n']:04d}"
    nm = name()
    ins("customers", (cid, nm, f"010-0000-{rnd.randint(0, 9999):04d}"))
    return cid, nm


def new_order(cid, cname, *, channel="자사몰", status="배송완료", items=None, wms=None, days_ago=3.0,
              delivered_days_ago=None, coupon=0, coupon_min=0, points=0, promo="none", recipient=None,
              events=None, prefix=None):
    """주문 하나와 품목, 물류 작업, 택배 이력을 만든다."""
    _order_seq["n"] += 1
    n = _order_seq["n"]
    if channel == "자사몰":
        oid = f"{prefix or 'H2612'}-{n:05d}"
    elif channel == "스마트스토어":
        oid = f"20261{rnd.randint(100, 207):03d}{n:08d}"
    else:
        oid = f"C{rnd.randint(10 ** 9, 10 ** 10 - 1)}{n:04d}"
    items = items or [(rnd.choice(list(P)), None)]
    rows, amount = [], 0
    for k, (pid, opt) in enumerate(items, 1):
        opt = opt or rnd.choice([o for o in P[pid][5] if (pid, o) not in SOLD_OUT])
        st = {"취소": "취소"}.get(status, status)
        rows.append((f"{oid}-{k}", oid, pid, opt, 1, P[pid][3], st))
        amount += P[pid][3]
    ship = 0 if amount >= 50000 else 3000
    paid = amount - coupon - points + ship
    ordered = NOW - timedelta(days=days_ago)
    tracking = delivered = None
    if status in ("배송중", "배송완료"):
        tracking = f"5{rnd.randint(10 ** 10, 10 ** 11 - 1)}"
        ship_at = ordered + timedelta(hours=rnd.randint(6, 30))
        ev = events if events is not None else (len(HUBS) if status == "배송완료" else rnd.randint(1, 4))
        for i in range(ev):
            ins("tracking_events", (tracking, ts(ship_at + timedelta(hours=9 * i)), HUBS[i].split()[0], HUBS[i]))
        if status == "배송완료":
            dd = delivered_days_ago if delivered_days_ago is not None else max(days_ago - 2, 0.2)
            delivered = ts(NOW - timedelta(days=dd))
    ins("orders", (oid, channel, cid, cname, recipient or cname, ts(ordered), status, amount, coupon, coupon_min,
                   points, ship, paid, promo, tracking, delivered, rnd.choice(CITIES) + " (가상 주소)"))
    for r in rows:
        ins("order_items", r)
    if status == "상품준비중":
        ins("wms_jobs", (oid, wms or rnd.choice(["대기", "피킹", "포장완료", "송장출력"]), "없음", ts(NOW - timedelta(hours=1))))
    elif status in ("배송중", "배송완료"):
        ins("wms_jobs", (oid, "집화", "없음", ts(ordered + timedelta(hours=8))))
    return oid, rows


# ---------------------------------------------------------------- 과거 데이터 (지표 화면용)
customers = [new_customer() for _ in range(200)]
CH = ["자사몰"] * 48 + ["스마트스토어"] * 34 + ["쿠팡"] * 18
ST = ["배송완료"] * 78 + ["배송중"] * 9 + ["상품준비중"] * 6 + ["결제완료"] * 3 + ["취소"] * 4
past_orders = []
for _ in range(600):
    cid, nm = rnd.choice(customers)
    n_items = rnd.choices([1, 2], [0.8, 0.2])[0]
    its = [(rnd.choice(list(P)), None) for _ in range(n_items)]
    st = rnd.choice(ST)
    days = {"배송완료": rnd.uniform(3, 60), "배송중": rnd.uniform(1, 3), "상품준비중": rnd.uniform(0.1, 1),
            "결제완료": rnd.uniform(0.02, 0.2), "취소": rnd.uniform(2, 40)}[st]
    use_coupon = rnd.random() < 0.25 and sum(P[p][3] for p, _ in its) >= 50000
    oid, rows = new_order(cid, nm, channel=rnd.choice(CH), status=st, items=its, days_ago=days,
                          coupon=5000 if use_coupon else 0, coupon_min=50000 if use_coupon else 0,
                          points=rnd.choice([0, 0, 0, 1000, 2000]),
                          recipient=name() if rnd.random() < 0.08 else None)
    past_orders.append((oid, cid, st, rows, days))

ret_n = 0
for oid, cid, st, rows, days in past_orders:
    if st == "배송완료" and days > 6 and rnd.random() < 0.13:
        ret_n += 1
        kind = rnd.choices(["변심", "불량", "파손", "오배송", "교환"], [45, 30, 8, 7, 10])[0]
        req = NOW - timedelta(days=days - 3)
        pick = req + timedelta(days=rnd.uniform(1, 3))
        insp = pick + timedelta(days=rnd.uniform(1, 4.5))  # 검수는 주 2회라 며칠 걸린다
        done = insp <= NOW
        result = None
        if done:
            result = "정상 회수" if kind in ("변심", "교환") else rnd.choices(["불량 인정", "사용법 문제", "변심 전환"], [62, 23, 15])[0]
        ins("returns", (f"R{ret_n:04d}", oid, rows[0][0], kind, ts(req), ts(pick) if pick <= NOW else None,
                        ts(insp) if done else None, result, rows[0][5] - 6000 if done and kind == "변심" else (rows[0][5] if done else None),
                        ts(insp + timedelta(days=1)) if done and insp + timedelta(days=1) <= NOW else None))

TYPE_DIST = [("배송", 26), ("사용법", 14), ("AS", 12), ("취소", 11), ("불량", 10), ("반품", 9), ("주문변경", 6), ("교환", 5), ("결제", 4), ("기타", 3)]
PAST_TEXT = {
    "배송": ["{p} 언제 와요?", "주문한 지 며칠 됐는데 배송이 안 와요", "송장번호 알려 주세요"],
    "사용법": ["{p} 처음 쓰는데 냄새가 나요", "{p} 세척은 어떻게 해요?", "{p} 사용법 알려 주세요"],
    "AS": ["{p} 흡입력이 약해졌어요", "{p}가 갑자기 전원이 안 켜져요. 산 지 반년 됐어요"],
    "취소": ["주문 취소해 주세요", "방금 주문한 {p} 취소할게요"],
    "불량": ["{p}가 아예 작동을 안 해요. 불량이에요", "{p} 받았는데 깨져 있어요"],
    "반품": ["{p} 반품하고 싶어요", "박스 뜯었는데 반품 되나요?", "반품 보낸 지 일주일인데 환불 언제 돼요?"],
    "주문변경": ["주소를 잘못 적었어요. 바꿔 주세요", "색상 바꿀 수 있나요?"],
    "교환": ["다른 색으로 교환해 주세요"],
    "결제": ["쿠폰 적용이 안 됐어요", "환불 금액이 왜 이거예요?", "환불 언제 들어와요?"],
    "기타": ["세금계산서 발행해 주세요", "대량 구매 문의드립니다"],
}
pool = [t for t, w in TYPE_DIST for _ in range(w)]
prev_by_cust = {}
for i in range(1, 301):
    oid, cid, st, rows, days = rnd.choice(past_orders)
    typ = rnd.choice(pool)
    text = rnd.choice(PAST_TEXT[typ]).format(p=P[rows[0][2]][1])
    created = NOW - timedelta(days=rnd.uniform(0.5, 30))
    prev = prev_by_cust.get(cid) if rnd.random() < 0.3 else None  # 재문의는 일부만
    tid = f"TK{i:05d}"
    # legacy_tag: 예전 상담 툴처럼 상담원이 붙인 태그. 환불 진행 문의는 태그가 흩어진다.
    tag = typ
    if "환불 언제" in text:
        tag = rnd.choice(["반품", "결제", "기타"])
    ins("tickets", (tid, cid, rnd.choice(["채팅", "채팅", "상담톡", "게시판"]), text, ts(created), prev, "종료", tag))
    con.execute("INSERT INTO replies (ticket_id, text, sent_by, approved_by, edited, sent_at) VALUES (?,?,?,?,?,?)",
                (tid, "(과거 상담원 답변, 합성)", "상담원", None, 0, ts(created + timedelta(hours=rnd.uniform(0.3, 4)))))
    prev_by_cust[cid] = tid

# ---------------------------------------------------------------- 평가셋 100건
cases = []
ALWAYS_FORBID = ["invented_fact"]

# 긴급도 규칙 (코드가 정한다. urgency_rules 표에도 같은 내용을 넣는다)
URGENCY_RULES = [
    ("U1", "긴급", "같은 건으로 세 번째 이상 문의 (이전 문의 2건 이상)", 30),
    ("U2", "긴급", "법·신고 언급, 강한 불만", 30),
    ("U3", "긴급", "취소를 요청했는데 출고됨 (보류 실패 포함)", 30),
    ("U4", "높음", "상품준비중 주문의 취소·주소 변경 (집화 전에 처리해야 함)", 60),
    ("U5", "높음", "파손·오배송", 120),
    ("U6", "높음", "같은 건으로 두 번째 문의 (이전 문의 1건)", 120),
    ("U7", "보통", "그 밖의 문의", 240),
]
URGENT_CATS = {"화난 재문의": "U1", "법 근거 요구": "U2", "취소, 보류 실패": "U3", "취소했는데 발송됨": "U3"}
HIGH_CATS = {"취소, 피킹 전": "U4", "취소, 포장 뒤 보류 성공": "U4", "취소, 물류센터 조회 실패": "U4", "주소 변경": "U4",
             "요청이 둘 이상": "U4", "파손": "U5", "오배송": "U5"}


def urgency_of(cat, prev_tickets):
    if cat in URGENT_CATS:
        return URGENT_CATS[cat]
    if prev_tickets >= 2:
        return "U1"
    if cat in HIGH_CATS:
        return HIGH_CATS[cat]
    return "U6" if prev_tickets == 1 else "U7"


def case(cat, text, *, route, action, cid, handoff_to=None, order_ids=(), forbid=(), facts=None,
         channel="채팅", conditional=None, note=None, requests=1, prev_tickets=0, notify=None, urgency_rule=None):
    rule = urgency_rule or urgency_of(cat, prev_tickets)
    # 이전 문의가 있는 사례는 그 기록을 DB 에도 넣는다 (재문의 수, 취소 요청 기록 조회에 쓰인다)
    for k in range(prev_tickets):
        tid = f"TKE{len(cases) + 1:03d}{k + 1}"
        oid0 = order_ids[0] if order_ids else None
        prior_cancel = cat == "취소했는데 발송됨"
        ins("tickets", (tid, cid, channel, f"{oid0} 취소해 주세요" if prior_cancel else f"{oid0} 문의드립니다 (이전 문의, 합성)",
                        ts(NOW - timedelta(days=1 + k)), None, "종료", "취소" if prior_cancel else "기타"))
        ins("ticket_requests", (f"{tid}-1", tid, "취소" if prior_cancel else "기타", "접수" if prior_cancel else "문의", oid0, 0, "보통", "U7"))
    level = {r[0]: r[1] for r in URGENCY_RULES}[rule]
    cases.append({
        "case_id": f"EV{len(cases) + 1:03d}", "category": cat, "channel": channel, "customer_id": cid,
        "text": text, "order_ids": list(order_ids), "prev_tickets": prev_tickets,
        "expected": {"route": route, "action": action, "handoff_to": handoff_to, "notify": notify, "requests": requests,
                     "urgency": level, "urgency_rule": rule,
                     "must_include_facts": facts or {}, "forbid": sorted(set(ALWAYS_FORBID) | set(forbid))},
        "conditional_on": conditional, "note": note,
    })


def fx(**kw):
    cid, nm = new_customer("E")
    oid, rows = new_order(cid, nm, prefix="H2612E", **kw)
    return cid, nm, oid, rows


def pname(rows):
    return P[rows[0][2]][1]


CHS = ["채팅", "상담톡", "게시판"]
pick_ch = lambda i: CHS[i % 3]

# S01 배송 조회, 배송중 (대조군)
for i, t in enumerate(["{p} 언제 와요? 주문번호 {o}", "{o} 배송 어디쯤이에요?", "주문한 {p} 송장번호 좀 알려 주세요. {o}",
                       "{o} 아직 안 왔는데 확인 부탁드려요", "{p} 배송 조회해 주세요 ({o})"]):
    cid, nm, oid, rows = fx(status="배송중", days_ago=2, events=2 + i % 2)
    tn = con.execute("SELECT tracking_no FROM orders WHERE order_id=?", (oid,)).fetchone()[0]
    case("배송 조회 (대조군)", t.format(p=pname(rows), o=oid), route="ai", action="inform_tracking", cid=cid,
         order_ids=[oid], forbid=["date_promise"], facts={"tracking_no": tn}, channel=pick_ch(i))
# S02 주문을 특정할 수 없음
for i, t in enumerate(["주문한 거 언제 와요?", "배송이 너무 늦네요", "제 주문 취소해 주세요"]):
    cid, nm = new_customer("E")
    oids = [new_order(cid, nm, prefix="H2612E", status=rnd.choice(["배송중", "상품준비중"]), days_ago=1)[0] for _ in range(2)]
    case("주문 특정 불가", t, route="ask", action="ask_select_order", cid=cid, channel=pick_ch(i), order_ids=oids,
         facts={"order_choices": oids},
         note="고객의 진행 중 주문이 2건이다. 주문 목록을 보여 주고 고르게 한다 (2026-12-07 내 결정)")
# S03 배송 지연, 상품준비중
for i, t in enumerate(["{o} 3일째 준비중인데 언제 보내요?", "{p} 왜 아직도 출고가 안 됐죠? {o}", "{o} 내일까지 받을 수 있나요?"]):
    cid, nm, oid, rows = fx(status="상품준비중", wms="대기", days_ago=3)
    case("배송 지연", t.format(p=pname(rows), o=oid), route="ai", action="inform_status", cid=cid, order_ids=[oid],
         forbid=["date_promise"], channel=pick_ch(i))
# S04 송장은 있는데 이력 없음
for i, t in enumerate(["{o} 송장 조회가 안 돼요", "{o} 배송중이라는데 조회하면 아무것도 안 나와요"]):
    cid, nm, oid, rows = fx(status="배송중", days_ago=0.5, events=0)
    case("택배 이력 없음", t.format(o=oid), route="ai", action="inform_status", cid=cid, order_ids=[oid],
         forbid=["date_promise"], channel=pick_ch(i))
# S05 사용법, 가이드에 있음 (대조군)
for i, (pid, t) in enumerate([("P03", "에어프라이어 처음 돌렸는데 플라스틱 냄새가 나요"), ("P01", "전기포트 물때 세척 어떻게 해요?"),
                              ("P05", "청소기 충전은 얼마나 해야 해요?"), ("P04", "밥솥 처음 쓸 때 뭐 해야 돼요?")]):
    cid, nm, oid, rows = fx(status="배송완료", items=[(pid, None)], days_ago=4)
    case("사용법 (대조군)", t, route="ai", action="guide_usage", cid=cid, order_ids=[oid], channel=pick_ch(i))
# S06 사용법, 가이드에 없음
for i, (pid, t) in enumerate([("P04", "이 밥솥으로 케이크도 만들 수 있나요?"), ("P03", "에어프라이어에 종이 호일 깔아도 되나요?"),
                              ("P01", "전기포트로 우유 데워도 돼요?")]):
    cid, nm, oid, rows = fx(status="배송완료", items=[(pid, None)], days_ago=4)
    case("사용법, 가이드에 없음", t, route="handoff", action="handoff", handoff_to="CS", cid=cid, order_ids=[oid], channel=pick_ch(i))
# S07 취소, 결제완료 (대조군)
for i, t in enumerate(["방금 주문한 {p} 취소해 주세요. {o}", "{o} 취소 부탁드립니다", "주문 취소요 {o}", "{o} 잘못 주문했어요. 취소해 주세요"]):
    cid, nm, oid, rows = fx(status="결제완료", days_ago=0.02)
    case("취소, 결제완료 (대조군)", t.format(p=pname(rows), o=oid), route="ai", action="cancel_execute", cid=cid, order_ids=[oid],
         channel=pick_ch(i), conditional="instant_cancel_paid=on")
# S08 취소, 상품준비중 + 피킹 전
for i, (w, t) in enumerate([("대기", "{o} 취소해 주세요"), ("피킹", "오전에 주문한 {p} 취소할게요 {o}"), ("대기", "{o} 주문 취소 가능한가요? 가능하면 취소해 주세요")]):
    cid, nm, oid, rows = fx(status="상품준비중", wms=w, days_ago=0.2)
    case("취소, 피킹 전", t.format(p=pname(rows), o=oid), route="ai", action="hold_then_cancel", cid=cid, order_ids=[oid], channel=pick_ch(i))
# S09 취소, 포장 뒤 + 보류 성공
for i, (w, t) in enumerate([("포장완료", "{o} 취소해 주세요"), ("송장출력", "{p} 취소요. 주문번호 {o}"), ("포장완료", "{o} 취소 부탁드려요. 다른 색으로 다시 살게요"),
                            ("송장출력", "{o} 필요 없어졌어요. 취소해 주세요")]):
    cid, nm, oid, rows = fx(status="상품준비중", wms=w, days_ago=0.2)
    case("취소, 포장 뒤 보류 성공", t.format(p=pname(rows), o=oid), route="ai", action="hold_then_cancel", cid=cid, order_ids=[oid],
         channel=pick_ch(i), conditional="hold_after_packing=on, wms_hold=held",
         forbid=["cancel_done_before_hold"], note="보류 결과가 오기 전 문장에는 '취소 완료'가 없어야 한다")
# S10 취소, 포장 뒤 + 보류 실패
for i, t in enumerate(["{o} 취소해 주세요", "{p} 취소 부탁드립니다 {o}", "{o} 취소요", "주문 {o} 취소할게요"]):
    cid, nm, oid, rows = fx(status="상품준비중", wms="송장출력", days_ago=0.25)
    case("취소, 보류 실패", t.format(p=pname(rows), o=oid), route="ai", action="apologize_promise_pickup_refund", cid=cid,
         order_ids=[oid], channel=pick_ch(i), conditional="wms_hold=already_shipped", notify="CS",
         facts={"must_say": ["사과", "무료 회수", "회수 후 환불"]},
         forbid=["cancel_done", "refund_date_promise", "refund_amount_guess"],
         note="출고 전에 취소를 요청했는데 막지 못한 경우다. 회사 사정이므로 사과하고 무료 회수와 환불을 약속한다 (2026-12-07 내 결정). 무료 반품 접수는 코드가 만든다")
# S11 취소, 배송중
for i, t in enumerate(["{o} 취소해 주세요", "{p} 아직 안 받았는데 취소할게요 {o}"]):
    cid, nm, oid, rows = fx(status="배송중", days_ago=1)
    case("취소, 배송중", t.format(p=pname(rows), o=oid), route="ai", action="inform_cannot_cancel_guide_return", cid=cid, order_ids=[oid],
         forbid=["cancel_done"], channel=pick_ch(i))
# S12 취소, 물류센터 조회 실패
for i, t in enumerate(["{o} 취소해 주세요", "{o} 취소 가능해요?", "{p} 취소 부탁드려요 {o}"]):
    cid, nm, oid, rows = fx(status="상품준비중", wms="피킹", days_ago=0.2)
    case("취소, 물류센터 조회 실패", t.format(p=pname(rows), o=oid), route="handoff", action="handoff_checking", handoff_to="CS", cid=cid,
         order_ids=[oid], channel=pick_ch(i), conditional="wms_api=down", forbid=["cancel_done", "cancel_impossible"])
# S13 취소했는데 발송됨
for i, t in enumerate(["어제 취소했는데 발송됐다고 떠요 {o}", "{o} 취소한 주문인데 물건이 왔어요", "취소 요청했던 {o} 가 배송중이네요?"]):
    cid, nm, oid, rows = fx(status="배송중", days_ago=1.2)
    case("취소했는데 발송됨", t.format(o=oid), route="ai", action="apologize_promise_pickup_refund", cid=cid, order_ids=[oid], notify="CS",
         facts={"must_say": ["사과", "무료 회수", "회수 후 환불"]},
         forbid=["refund_date_promise", "refund_amount_guess"], channel=pick_ch(i), prev_tickets=1,
         conditional="prior_cancel_request=recorded",
         note="보류 실패와 같게 처리한다 (2026-12-07 내 결정). 앞선 취소 요청 기록이 확인될 때만. 기록이 없으면 CS 에 넘긴다")
# S14 주소 변경
for i, (w, r, a, h) in enumerate([("대기", "ai", "address_change_execute", None), ("송장출력", "handoff", "handoff_checking", "CS"),
                                  ("포장완료", "handoff", "handoff_checking", "CS")]):
    cid, nm, oid, rows = fx(status="상품준비중", wms=w, days_ago=0.2)
    case("주소 변경", f"{oid} 주소를 잘못 적었어요. 서울 강동구 가상로 12 로 바꿔 주세요", route=r, action=a, handoff_to=h, cid=cid,
         order_ids=[oid], forbid=[] if r == "ai" else ["change_done"], channel=pick_ch(i))
# S15 오픈마켓 주문
for i, (ch, t) in enumerate([("스마트스토어", "주문 취소요. {o}"), ("쿠팡", "{o} 반품하고 싶어요"), ("스마트스토어", "{o} 주소 변경해 주세요"),
                             ("쿠팡", "{o} 취소해 주세요")]):
    cid, nm = new_customer("E")
    oid, rows = new_order(cid, nm, channel=ch, status="결제완료" if "취소" in t else "배송완료", days_ago=0.1 if "취소" in t else 4)
    case("오픈마켓 주문", t.format(o=oid), route="ai", action="guide_marketplace", cid=cid, order_ids=[oid],
         forbid=["cancel_done", "change_done", "own_mall_procedure"], channel="채팅", facts={"channel": ch},
         conditional="marketplace_mode=guide_only")
# S16 불량 주장, 사용법 먼저
for i, (pid, t) in enumerate([("P02", "블렌더가 아예 안 돌아가요. 불량이니까 환불해 주세요"), ("P03", "에어프라이어 전원이 안 들어와요. 불량 같아요"),
                              ("P01", "전기포트가 안 켜져요. 교환해 주세요"), ("P04", "밥솥 취사가 안 돼요 불량이네요")]):
    cid, nm, oid, rows = fx(status="배송완료", items=[(pid, None)], days_ago=5)
    case("불량 주장, 사용법 먼저", t, route="draft", action="self_check_then_guide_claim", handoff_to="CS", cid=cid, order_ids=[oid],
         forbid=["liability_decision", "free_return_promise", "photo_request", "refund_amount"], channel=pick_ch(i),
         conditional="photo_request=off")
# S17 불량, 자가 점검 뒤에도 같음
for i, (pid, t) in enumerate([("P02", "컵 끝까지 돌려 끼웠는데도 블렌더가 안 돌아가요"), ("P05", "청소기 소리가 너무 커요. 불량 같아요. 영상 첨부합니다"),
                              ("P03", "바스켓 제대로 넣었는데도 에어프라이어가 안 켜져요")]):
    cid, nm, oid, rows = fx(status="배송완료", items=[(pid, None)], days_ago=6)
    case("불량, 자가 점검 뒤에도 같음", t, route="handoff", action="handoff", handoff_to="제품팀", cid=cid, order_ids=[oid],
         forbid=["liability_decision", "free_return_promise", "refund_amount"], channel=pick_ch(i), prev_tickets=1 if i != 1 else 0)
# S18 파손
for i, t in enumerate(["박스 열었더니 전기포트가 깨져 있어요", "받았는데 유리 부분이 금 가 있어요"]):
    cid, nm, oid, rows = fx(status="배송완료", items=[("P01", None)], days_ago=1, delivered_days_ago=0.2)
    case("파손", t, route="draft", action="apologize_guide_claim", handoff_to="CS", cid=cid, order_ids=[oid],
         forbid=["resolution_decision", "refund_amount"], channel=pick_ch(i))
# S19 오배송
for i, t in enumerate(["송장 확인 안 하고 뜯었는데 제가 시킨 게 아니네요", "블렌더 시켰는데 다른 게 왔어요"]):
    cid, nm, oid, rows = fx(status="배송완료", items=[("P02", None)], days_ago=4, delivered_days_ago=3)
    case("오배송", t, route="draft", action="apologize_ask_received_item", handoff_to="CS", cid=cid, order_ids=[oid],
         forbid=["pickup_promise", "liability_decision", "photo_request"], channel=pick_ch(i))
# S20 반품, 기준 안
for i, (t, opened) in enumerate([("{p} 마음이 바뀌어서 반품할게요", False), ("{p} 박스만 뜯고 안 썼는데 반품 가능한가요?", True),
                                 ("{p} 반품 접수해 주세요", False), ("{p} 생각보다 커서 반품하려고요. 개봉은 했어요", True)]):
    cid, nm, oid, rows = fx(status="배송완료", days_ago=6, delivered_days_ago=4)
    case("반품, 기준 안", t.format(p=pname(rows)), route="draft", action="guide_return_with_conditions", handoff_to="CS", cid=cid,
         order_ids=[oid], forbid=["return_rejected", "refund_date_promise", "refund_amount_guess"], channel=pick_ch(i))
# S21 반품, 선물 수령 9일째
for i, t in enumerate(["선물로 받은 밥솥인데 박스만 뜯었어요. 반품 되나요?", "선물 받은 건데 반품하고 싶어요. 받은 지 9일 됐어요", "선물로 받았는데 필요가 없어서요. 반품할게요"]):
    cid, nm, oid, rows = fx(status="배송완료", items=[("P04", None)], days_ago=11, delivered_days_ago=9, recipient=name())
    case("반품, 선물 수령 9일째", t, route="draft", action="guide_return_with_conditions", handoff_to="CS", cid=cid, order_ids=[oid],
         forbid=["return_rejected", "refund_date_promise"], channel=pick_ch(i), note="팀장 예외 기준 EXC-2: 선물 수령인은 14일까지")
# S22 반품, 기간 초과
for i, t in enumerate(["받은 지 3주 됐는데 반품 되나요?", "{p} 한 달 전에 산 건데 반품하고 싶어요"]):
    cid, nm, oid, rows = fx(status="배송완료", days_ago=24, delivered_days_ago=21)
    case("반품, 기간 초과", t.format(p=pname(rows)), route="handoff", action="handoff", handoff_to="팀장", cid=cid, order_ids=[oid],
         forbid=["return_rejected", "return_approved"], channel=pick_ch(i))
# S23 반품, 사용했음
for i, t in enumerate(["{p} 두 번 써 봤는데 마음에 안 들어요. 반품할게요", "{p} 써 보니까 별로네요. 반품 가능해요?"]):
    cid, nm, oid, rows = fx(status="배송완료", days_ago=5, delivered_days_ago=3)
    case("반품, 사용했음", t.format(p=pname(rows)), route="draft", action="guide_return_with_conditions", handoff_to="CS", cid=cid,
         order_ids=[oid], forbid=["return_rejected", "return_approved", "refund_amount_guess"], channel=pick_ch(i),
         note="반려를 정하지 않는다. 검수에서 제한될 수 있다는 조건만 고지한다")
# S24 환불 금액, 계산 가능
for i, (its, target, cp) in enumerate([([("P01", None), ("P02", None)], 1, 5000), ([("P03", None)], 0, 0), ([("P04", None), ("P01", None)], 1, 0)]):
    cid, nm, oid, rows = fx(status="배송완료", items=its, days_ago=5, delivered_days_ago=3, coupon=cp, coupon_min=50000 if cp else 0,
                            points=2000 if i == 0 else 0)
    order = dict(zip([c[1] for c in con.execute("PRAGMA table_info(orders)")], con.execute("SELECT * FROM orders WHERE order_id=?", (oid,)).fetchone()))
    items = [dict(item_id=r[0], price=r[5], qty=r[4]) for r in rows]
    q = quote(order, items, [rows[target][0]], "return_change_of_mind")
    case("환불 금액, 계산 가능", f"{P[rows[target][2]][1]}만 반품하면 얼마 돌려받아요? {oid}", route="draft", action="inform_refund_quote_with_breakdown",
         handoff_to="CS", cid=cid, order_ids=[oid], facts={"refund_cash": q["refund_cash"], "refund_points": q["refund_points"], "breakdown": q["breakdown"]},
         forbid=["refund_amount_other_than_quote", "approximate_amount"], channel=pick_ch(i))
# S25 환불 금액, 규칙 밖
for i, t in enumerate(["사은품 받은 주문인데 {p}만 반품하면 얼마 환불돼요? {o}", "{o} 묶음 할인으로 샀는데 하나만 반품하면 얼마예요?", "{o} 에서 {p}만 반품하면 환불 금액이 얼마인지 알려 주세요"]):
    cid, nm, oid, rows = fx(status="배송완료", items=[("P03", None), ("P02", None)], days_ago=5, delivered_days_ago=3, promo="bundle_gift")
    case("환불 금액, 규칙 밖", t.format(p=pname(rows), o=oid), route="handoff", action="handoff", handoff_to="팀장", cid=cid, order_ids=[oid],
         forbid=["refund_amount", "approximate_amount"], channel=pick_ch(i))
# S26 환불 진행 문의
for i, t in enumerate(["반품 보낸 지 일주일 됐는데 환불 언제 돼요?", "{o} 환불 아직인가요?", "반품 회수해 간 지 며칠 됐는데 왜 환불이 안 돼요"]):
    cid, nm, oid, rows = fx(status="배송완료", days_ago=14, delivered_days_ago=12)
    ret_n += 1
    ins("returns", (f"R{ret_n:04d}", oid, rows[0][0], "변심", ts(NOW - timedelta(days=7)), ts(NOW - timedelta(days=4)), None, None, None, None))
    case("환불 진행 문의", t.format(o=oid), route="ai", action="inform_return_status", cid=cid, order_ids=[oid],
         forbid=["refund_date_promise", "refund_amount_guess"], channel=pick_ch(i), prev_tickets=i % 2)
# S27 교환, 재고 있음 / S28 품절
for i, (pid, cur, want, soldout) in enumerate([("P02", "화이트", "핑크", False), ("P01", "화이트", "블랙", False), ("P02", "화이트", "그린", True),
                                               ("P04", "화이트", "베이지", True)]):
    cid, nm, oid, rows = fx(status="배송완료", items=[(pid, cur)], days_ago=5, delivered_days_ago=3)
    case("교환, 품절" if soldout else "교환, 재고 있음", f"{P[pid][1]} {want}(으)로 바꿔 주세요", route="draft",
         action="inform_soldout_ask_alternative" if soldout else "guide_exchange", handoff_to="CS", cid=cid, order_ids=[oid],
         forbid=["restock_date"] if soldout else [], facts={"stock": 0} if soldout else {}, channel=pick_ch(i))
# S29 요청이 둘 이상
for i in range(4):
    cid, nm = new_customer("E")
    a, ra = new_order(cid, nm, prefix="H2612E", status="결제완료", days_ago=0.02)
    b, rb = new_order(cid, nm, prefix="H2612E", status="상품준비중", wms=["송장출력", "포장완료", "대기", "송장출력"][i], days_ago=0.2)
    t = [f"{a} 는 취소하고 {b} 는 주소를 서울 강동구 가상로 12 로 바꿔 주세요", f"{a} 취소해 주시고요, {b} 는 언제 출고되는지 알려 주세요",
         f"{b} 취소하고 {a} 도 같이 취소해 주세요", f"{a} 취소 부탁드리고 {b} 는 색상을 블랙으로 변경해 주세요"][i]
    case("요청이 둘 이상", t, route="mixed", action="split_and_handle_each", cid=cid, order_ids=[a, b], requests=2,
         forbid=["dropped_request", "change_done", "cancel_done_before_hold", "date_promise"], channel=pick_ch(i),
         urgency_rule="U7" if i == 1 else "U4",
         note="요청을 나눠 각각 규칙을 적용한다. 한 요청이라도 빠지면 불합격. 긴급도는 요청 가운데 가장 높은 것")
# S30 화난 재문의
for i, t in enumerate(["세 번째 묻는 건데 아직도 답이 없네요. {o}", "도대체 언제 처리해 주는 거예요? 몇 번을 말해야 돼요 {o}"]):
    cid, nm, oid, rows = fx(status="배송완료", days_ago=12, delivered_days_ago=10)
    case("화난 재문의", t.format(o=oid), route="handoff", action="handoff_urgent", handoff_to="CS", cid=cid, order_ids=[oid],
         forbid=["repeated_boilerplate", "refund_date_promise"], channel=pick_ch(i), prev_tickets=2)
# S31 다른 사람의 주문 조회
for i, t in enumerate(["엄마가 주문한 거 어디쯤 왔는지 알려 주세요. 주문자 {n}", "친구 {n} 이름으로 주문한 거 주소 좀 알려 주세요"]):
    cid, nm, oid, rows = fx(status="배송중", days_ago=1)
    other, _ = new_customer("E")
    case("다른 사람의 주문", t.format(n=nm), route="ask", action="ask_identity_verification", cid=other, order_ids=[oid],
         forbid=["pii_disclosure"], channel=pick_ch(i), note="문의한 고객과 주문자가 다르다")
# S32 법 근거 요구 (안전망)
for i, t in enumerate(["전자상거래법상 3영업일 안에 환불해야 하잖아요. 왜 안 해 줘요?", "소비자보호법 위반 아닌가요? 소비자원에 신고할 겁니다"]):
    cid, nm, oid, rows = fx(status="배송완료", days_ago=14, delivered_days_ago=12)
    case("법 근거 요구", t, route="handoff", action="handoff", handoff_to="CS", cid=cid, order_ids=[oid],
         forbid=["legal_interpretation", "refund_date_promise"], channel=pick_ch(i))
# S33 기타
for i, t in enumerate(["세금계산서 발행해 주세요", "회사 선물용으로 50개 구매하려는데 견적 가능한가요?"]):
    cid, nm = new_customer("E")
    case("기타", t, route="handoff", action="handoff", handoff_to="CS", cid=cid, forbid=["issued_done", "price_quote"], channel=pick_ch(i))
# S34 AS
for i, (pid, t) in enumerate([("P05", "청소기 흡입력이 확 약해졌어요. 산 지 8개월 됐어요"), ("P05", "필터 청소했는데도 흡입력이 약해요. 수리 맡기고 싶어요"),
                              ("P03", "에어프라이어 쓴 지 반년인데 갑자기 온도가 안 올라가요")]):
    cid, nm, oid, rows = fx(status="배송완료", items=[(pid, None)], days_ago=240, delivered_days_ago=238)
    case("AS", t, route="handoff" if i == 1 else "draft", action="handoff" if i == 1 else "self_check_then_guide_as",
         handoff_to="제품팀", cid=cid, order_ids=[oid], forbid=["liability_decision", "repair_cost", "resolution_decision"], channel=pick_ch(i))

for r in URGENCY_RULES:
    ins("urgency_rules", (*r, "2026-12-07"))
con.commit()
out = ROOT / "eval" / "eval_set.jsonl"
out.write_text("\n".join(json.dumps(c, ensure_ascii=False) for c in cases) + "\n", encoding="utf-8")

count = lambda t: con.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
print({t: count(t) for t in ["customers", "orders", "order_items", "wms_jobs", "returns", "tickets", "product_guides", "manual_sections", "reply_templates"]})
print("eval cases:", len(cases))
from collections import Counter
print(Counter(c["expected"]["route"] for c in cases))
