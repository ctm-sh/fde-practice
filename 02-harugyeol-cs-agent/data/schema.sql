-- 가상 고객사 하루결. 모든 데이터는 합성이다.
CREATE TABLE customers (customer_id TEXT PRIMARY KEY, name TEXT, phone TEXT);
CREATE TABLE products (product_id TEXT PRIMARY KEY, name TEXT, category TEXT, price INTEGER, warranty_months INTEGER);
CREATE TABLE product_options (product_id TEXT, option_name TEXT, stock INTEGER, PRIMARY KEY (product_id, option_name));
CREATE TABLE product_guides (guide_id INTEGER PRIMARY KEY, product_id TEXT, topic TEXT, body TEXT, updated_at TEXT);
CREATE TABLE orders (
  order_id TEXT PRIMARY KEY, channel TEXT, customer_id TEXT, orderer_name TEXT, recipient_name TEXT,
  ordered_at TEXT, status TEXT, items_amount INTEGER, coupon_amount INTEGER, coupon_min_amount INTEGER,
  points_used INTEGER, shipping_fee INTEGER, paid_amount INTEGER, promo_type TEXT,
  tracking_no TEXT, delivered_at TEXT, address TEXT);
CREATE TABLE order_items (item_id TEXT PRIMARY KEY, order_id TEXT, product_id TEXT, option_name TEXT, qty INTEGER, price INTEGER, item_status TEXT);
CREATE TABLE wms_jobs (order_id TEXT PRIMARY KEY, work_status TEXT, hold_status TEXT, updated_at TEXT);
CREATE TABLE tracking_events (tracking_no TEXT, event_at TEXT, location TEXT, event TEXT);
CREATE TABLE returns (
  return_id TEXT PRIMARY KEY, order_id TEXT, item_id TEXT, kind TEXT, requested_at TEXT,
  pickup_done_at TEXT, inspected_at TEXT, inspection_result TEXT, refund_amount INTEGER, refunded_at TEXT);
CREATE TABLE manual_sections (section_id TEXT PRIMARY KEY, doc_kind TEXT, inquiry_type TEXT, title TEXT, body TEXT, updated_at TEXT);
CREATE TABLE reply_templates (template_id TEXT PRIMARY KEY, inquiry_type TEXT, intent TEXT, situation TEXT, body TEXT, version INTEGER, updated_at TEXT);
CREATE TABLE reply_examples (example_id INTEGER PRIMARY KEY, inquiry_type TEXT, customer_text TEXT, good_reply TEXT, note TEXT);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT, note TEXT, updated_at TEXT);
-- 에이전트가 남기는 표
CREATE TABLE tickets (ticket_id TEXT PRIMARY KEY, customer_id TEXT, channel TEXT, text TEXT, created_at TEXT, prev_ticket_id TEXT, status TEXT, legacy_tag TEXT);
CREATE TABLE ticket_requests (request_id TEXT PRIMARY KEY, ticket_id TEXT, inquiry_type TEXT, intent TEXT, order_id TEXT, uncertain INTEGER,
  urgency TEXT, urgency_rule TEXT);  -- 긴급 / 높음 / 보통, 적용된 규칙
CREATE TABLE lookups (lookup_id INTEGER PRIMARY KEY, request_id TEXT, api_name TEXT, request_json TEXT, response_json TEXT, ok INTEGER, called_at TEXT,
  called_by TEXT);  -- 상담원이 화면에서 부른 호출이면 그 사람, AI 면 비어 있음
CREATE TABLE decisions (request_id TEXT PRIMARY KEY, route TEXT, rule_id TEXT, handoff_to TEXT, reason TEXT);
CREATE TABLE drafts (draft_id INTEGER PRIMARY KEY, request_id TEXT, text TEXT, check_passed INTEGER, check_findings TEXT, template_version INTEGER, prompt_version TEXT, created_at TEXT);
CREATE TABLE replies (reply_id INTEGER PRIMARY KEY, ticket_id TEXT, text TEXT, sent_by TEXT, approved_by TEXT, edited INTEGER, sent_at TEXT);
CREATE TABLE handoffs (handoff_id INTEGER PRIMARY KEY, request_id TEXT, to_role TEXT, summary TEXT, created_at TEXT, picked_at TEXT, resolved_at TEXT,
  urgency TEXT, due_at TEXT,   -- 긴급도와 처리 기한 (created_at + 규칙의 목표 시간)
  assignee TEXT);              -- 배정된 담당자
-- 사람에게 넘긴 문의를 모아 두고, 매뉴얼·템플릿·규칙을 보완할지 팀장이 판단한다.
CREATE TABLE knowledge_gaps (
  gap_id INTEGER PRIMARY KEY, request_id TEXT, ticket_id TEXT, inquiry_type TEXT,
  reason_code TEXT,        -- 가이드에 없음 / 규칙 밖 / 예외 판단 / 조회 실패 / 분류 확신 없음 / 안전망 / 검사 실패
  customer_text TEXT, handoff_to TEXT, human_resolution TEXT, created_at TEXT,
  review_status TEXT,      -- 미검토 / 매뉴얼 추가 / 템플릿 추가 / 규칙 추가 / 그대로 사람이 처리
  reviewed_by TEXT, reviewed_at TEXT, linked_section_id TEXT, review_note TEXT,
  assignee TEXT);          -- 검토를 맡은 사람
-- 긴급도 규칙. 코드가 이 표를 읽어 문의마다 긴급도를 정한다. 팀장이 목표 시간을 고칠 수 있다.
CREATE TABLE urgency_rules (rule_id TEXT PRIMARY KEY, level TEXT, condition TEXT, target_minutes INTEGER, updated_at TEXT);
