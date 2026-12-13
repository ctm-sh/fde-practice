# 04. 가짜 API 명세

- 판: 1.0 (2026-12-07). FastAPI 서버 하나에 네 묶음을 둔다.
- **실제 시스템의 API 를 본뜬 것이 아니다.** 이 프로토타입을 위해 지어낸 것이다. 실제 도입이라면 고객사 어드민, 택배사, 물류센터가 실제로 주는 연동 방식에 맞춰 이 층만 바꾼다.
- 에이전트의 조회와 실행은 모두 이 API 를 거친다. LLM 은 부르지 않는다. 쓰기 호출은 결정 단계의 코드만 부른다.

## 공통
- 응답은 JSON. 성공은 200, 없는 대상은 404, 규칙상 거절은 409 와 `{"error": "코드", "message": "설명"}`.
- 실패 넣기: `POST /_test/faults` 로 특정 호출에 지연(초)이나 실패(HTTP 503)를 건다. 평가에서 "조회 실패 → 넘김"을 시험한다. `DELETE /_test/faults` 로 푼다.
- 상태 바꾸기: `POST /_test/wms/{order_id}/hold_result` 로 보류 요청의 결과(held / already_shipped)를 미리 정해 둔다. 평가 사례의 조건(`wms_hold=...`)을 재현한다.

## 어드민
| 호출 | 하는 일 | 응답 | 거절·예외 |
|---|---|---|---|
| `GET /admin/orders/{order_id}` | 주문 조회 | 주문, 품목, 상태, 채널, 금액, 송장, 수령일, 주문자·수령인 | 404 |
| `GET /admin/orders?customer_id=&active=true` | 고객의 주문 목록 | 주문 요약 목록 | — |
| `POST /admin/orders/{order_id}/cancel` | 취소 실행 (전체 또는 `item_ids`) | 취소된 품목, 주문 상태 | 409 `already_shipped`(배송중 이후), `marketplace_order`(오픈마켓 주문), `wms_not_held`(상품준비중인데 보류되지 않음) |
| `POST /admin/orders/{order_id}/address` | 주소 변경 | 바뀐 주소 | 409 위와 같음 |
| `GET /admin/products/{product_id}/stock` | 옵션별 재고 | `[{option_name, stock}]`. 입고 예정일은 주지 않는다 | 404 |
| `POST /admin/returns` | 반품·교환 접수 (`order_id`, `item_id`, `kind`, `free_pickup`) | `return_id` | 409 `marketplace_order` |
| `GET /admin/returns?order_id=` | 반품 진행 조회 | 접수, 회수, 검수, 환불 시각과 결과. 끝나지 않은 단계는 null | — |
| `GET /admin/customers/{customer_id}/tickets?order_id=` | 이전 문의 조회 | 문의 목록 (취소 요청 기록 확인, 재문의 수) | — |

## 택배
| 호출 | 하는 일 | 응답 | 거절·예외 |
|---|---|---|---|
| `GET /courier/tracking/{tracking_no}` | 배송 이력 | `[{event_at, location, event}]`. 이력이 아직 없으면 빈 목록 | 404 |

## 물류센터
| 호출 | 하는 일 | 응답 | 거절·예외 |
|---|---|---|---|
| `GET /wms/jobs/{order_id}` | 작업 상태 | `work_status`(대기 / 피킹 / 포장완료 / 송장출력 / 집화), `hold_status` | 404, 503 (실패 넣기) |
| `POST /wms/jobs/{order_id}/hold` | 출고 보류 요청 | `{"result": "held"}` 또는 `{"result": "already_shipped"}` | 503 |

- 어드민의 `status` 가 상품준비중이어도 `work_status` 는 포장완료·송장출력일 수 있다. 이 차이가 이 프로토타입이 다루는 핵심 문제다.

## 환불 계산
| 호출 | 하는 일 | 응답 |
|---|---|---|
| `POST /refund/quote` (`order_id`, `item_ids`, `kind`) | 환불 예정액 계산 | `{"status": "ok", "refund_cash", "refund_points", "charge", "breakdown"}` / `{"status": "rule_not_covered", "reason"}` / `{"status": "pending_inspection"}` |

- `kind`: `cancel_full` / `cancel_partial` / `return_change_of_mind` / `return_defect` / `return_damaged` / `return_wrong_item` / `exchange`
- 규칙 (`app/refund_rules.py`, 가상 결정)
	- 적립금 사용분은 상품 금액 비율로 나눠 적립금으로 돌려준다.
	- 남는 상품 금액이 쿠폰 최소 금액에 못 미치면 쿠폰 할인액을 회수한다.
	- 단순 변심 반품은 회수 배송비 3,000원을 뺀다. 무료배송이던 주문이 조건(50,000원)에 못 미치게 되면 최초 배송비 3,000원도 뺀다.
	- 불량·파손·오배송은 배송비를 빼지 않는다. 불량은 검수 전에는 `pending_inspection`.
	- 교환은 왕복 배송비 6,000원 청구.
	- 사은품·묶음 할인 주문은 `rule_not_covered`.
- 예: 전기포트 39,000원 + 미니 블렌더 29,000원, 쿠폰 5,000원(5만 원 이상), 적립금 2,000원 사용, 무료배송. 블렌더만 단순 변심 반품 → 29,000 − 853(적립금 환급) − 5,000(쿠폰 회수) − 3,000(회수 배송비) − 3,000(최초 배송비) = 현금 17,147원, 적립금 853원.
