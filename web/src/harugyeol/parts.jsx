import {useCallback, useEffect, useRef, useState} from 'react';
import {Layout, LayoutContent} from '@astryxdesign/core/Layout';
import {HStack} from '@astryxdesign/core/HStack';
import {VStack} from '@astryxdesign/core/VStack';
import {StackItem} from '@astryxdesign/core/Stack';
import {Text} from '@astryxdesign/core/Text';
import {Heading} from '@astryxdesign/core/Heading';
import {Button} from '@astryxdesign/core/Button';
import {Banner} from '@astryxdesign/core/Banner';
import {Card} from '@astryxdesign/core/Card';
import {CheckboxInput} from '@astryxdesign/core/CheckboxInput';
import {Center} from '@astryxdesign/core/Center';
import {MetadataList, MetadataListItem} from '@astryxdesign/core/MetadataList';
import {Spinner} from '@astryxdesign/core/Spinner';
import {StatusDot} from '@astryxdesign/core/StatusDot';
import {useToast} from '@astryxdesign/core/Toast';
import {Note} from '../shared/ui.jsx';
import {api, post} from './common.jsx';

/* 주소가 바뀌면 다시 불러오고, 그 사이에는 이전 화면을 그대로 둔다 */
export function useApi(path, every) {
  const [state, set] = useState({path: null, data: null, error: null});
  const now = useRef(path); now.current = path;
  const reload = useCallback(() => path && api(path).then(data => now.current === path && set({path, data, error: null}), e => now.current === path && set(s => ({path, data: s.path === path ? s.data : null, error: e.message}))), [path]);
  useEffect(() => { reload(); if (!every) return; const t = setInterval(reload, every); return () => clearInterval(t); }, [reload, every]);
  return {...state, isStale: state.path !== path, reload};
}
/* 저장하고 결과를 알려 준다. 정적 데모에서는 서버가 답하지 않으므로 여기서 멈춘다 */
export function useAct() {
  const toast = useToast();
  return async (fn, done) => {
    try { const r = await fn(); if (done) toast({body: done}); return r; }
    catch { toast({body: '저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요', type: 'error'}); return null; }
  };
}

export const URGENT = {긴급: 'error', 높음: 'warning', 보통: 'neutral'};
const STATUS = {대기: 'warning', 처리중: 'accent', 처리완료: 'success', 결제완료: 'accent', 상품준비중: 'warning', 배송중: 'accent', 배송완료: 'success', 취소: 'neutral'};
export const Dot = ({variant, children, weight}) => <HStack gap={1.5} vAlign="center" style={{flexShrink: 0}}><StatusDot variant={variant} label={String(children)} /><Text type="supporting" weight={weight}>{children}</Text></HStack>;
export const State = ({v}) => <Dot variant={STATUS[v] || 'neutral'}>{v}</Dot>;
export const Level = ({v}) => <Dot variant={URGENT[v] || 'neutral'} weight="medium">{v}</Dot>;
export const Late = ({late, children}) => <Text type="supporting" weight={late ? 'semibold' : undefined} color={late ? 'inherit' : 'secondary'} style={late ? {color: 'var(--color-text-error)', flexShrink: 0} : {flexShrink: 0}}>{children}</Text>;

export const Page = ({title, note, end, children}) => (
  <Layout contentWidth={1120} content={
    <LayoutContent padding={6}><VStack gap={8}>
      <HStack gap={3} hAlign="between" vAlign="end" wrap="wrap"><VStack gap={1}><Heading level={1}>{title}</Heading>{note && <Note style={{maxWidth: '64ch'}}>{note}</Note>}</VStack>{end}</HStack>
      {children}
    </VStack></LayoutContent>} />
);
export const Loading = ({error, onRetry}) => error
  ? <Center padding={8}><Banner status="error" title="불러오지 못했습니다" description={error} endContent={onRetry && <Button size="sm" label="다시 시도" onClick={onRetry} />} /></Center>
  : <Center padding={8}><Spinner label="불러오는 중" /></Center>;

/* 넘어온 업무에서 사람이 할 일과 넘어온 이유 */
export const Todo = ({todo, why, extra}) => (
  <Card padding={4} variant="muted"><VStack gap={1}>
    <Text type="supporting" color="secondary">할 일</Text><Text weight="semibold">{todo}</Text>
    <Note>{why}</Note>{extra && <Text type="supporting" style={{color: 'var(--color-text-error)'}}>{extra}</Text>}
  </VStack></Card>
);

/* AI 가 확인한 사실: 필드 이름을 사람이 읽는 말로 바꾼다 */
const NAME = {order_id: '주문번호', status: '주문 상태', products: '상품', prev_ticket_count: '이전 문의', days_since_delivery: '받은 뒤 지난 날', is_gift: '선물 주문', product_id: '상품 코드', guide_topic: '매뉴얼 항목', photo_request: '사진 요청',
  cancel_done: '취소 실행', work_status: '물류센터 작업', limit_days: '신청 기한', refund_cash: '환불 금액', refund_points: '적립금 환급', breakdown: '계산 내역', target: '대상 상품', tracking_no: '송장번호', tracking_events: '배송 기록', hold_result: '출고 보류', order_choices: '고를 주문',
  return_fee: '반품 배송비', exchange_fee: '교환 배송비', wanted_option: '원하는 옵션', stock: '재고', other_options: '다른 옵션', last_event: '마지막 배송 기록', free_return_registered: '무료 반품 접수', channel: '구매한 곳', return_stage: '반품 단계', refunded_at: '환불일', quote_status: '환불 계산', new_address: '새 주소', address_done: '주소 변경', safety: '안전망'};
const WORD = {held: '보류됨', already_shipped: '이미 출고됨', rule_not_covered: '규칙에 없음', off: '안 함', on: '함'};
const won = v => typeof v === 'number' ? v.toLocaleString() + '원' : v;
function say(k, v) {
  if (v === null || v === undefined || v === '') return '없음';
  if (typeof v === 'boolean') return v ? '예' : '아니요';
  if (['refund_cash', 'refund_points', 'return_fee', 'exchange_fee'].includes(k)) return won(v);
  if (k === 'prev_ticket_count') return v + '건';
  if (k === 'days_since_delivery' || k === 'limit_days') return v + '일';
  if (k === 'stock') return v + '개';
  if (Array.isArray(v)) return v.length ? v.map(x => typeof x === 'object' ? say('', x) : x).join(', ') : '없음';
  if (typeof v === 'object') return k === 'breakdown' ? Object.entries(v).map(([a, b]) => `${a} ${won(b)}`).join('\n') : Object.values(v).filter(x => x !== null).join(' · ');
  return WORD[v] || String(v);
}
export const Facts = ({facts}) => (
  <MetadataList label={{position: 'top'}}>
    {Object.entries(facts).map(([k, v]) => <MetadataListItem key={k} label={NAME[k] || k}><Text style={{whiteSpace: 'pre-line', overflowWrap: 'anywhere'}}>{say(k, v)}</Text></MetadataListItem>)}
  </MetadataList>
);

/* 물류센터 도구: 상태를 확인해야 다음 단계 버튼이 나온다 */
const WMS = new Map();
export function Wms({me, order, requestId, type, address, onFill}) {
  const [s, setS] = useState(WMS.get(order));
  const [sure, setSure] = useState(false);
  const act = useAct();
  const keep = x => { WMS.set(order, x); setS(x); };
  const run = async action => {
    const r = await act(() => post('/api/console/wms', {me, order_id: order, action, request_id: requestId || null, address: address || null}));
    if (!r) return;
    if (!r.ok) return keep({error: r.result.detail?.message || '물류센터가 응답하지 않습니다. 잠시 뒤 다시 시도해 주세요.'});
    if (action === 'status') keep(r.result);
    if (action === 'hold') keep(r.result.result === 'held' ? {...s, hold_status: '보류됨'} : {...s, work_status: '집화', plain: '이미 택배사가 가져갔습니다 (출고됨).', next: '받은 뒤 무료 반품을 안내합니다.'});
    if (action === 'cancel') { keep({...s, done: '취소를 실행했습니다. 답장 칸에 안내 문장을 채웠습니다.'}); onFill(`안녕하세요, 하루결입니다. 주문 ${order}의 취소가 완료되었습니다. 환불은 결제 수단에 따라 진행됩니다. 감사합니다.`); }
    if (action === 'free_return') { keep({...s, done: `무료 반품을 접수했습니다 (${r.result.return_id}). 답장 칸에 안내 문장을 채웠습니다.`}); onFill('안녕하세요, 하루결입니다. 죄송합니다. 취소를 요청하셨지만 상품이 이미 출고되어 출고를 멈추지 못했습니다. 받으신 뒤 저희가 무료로 회수하고, 회수가 확인되면 환불해 드리겠습니다.'); }
    if (action === 'address') { keep({...s, done: '주소를 바꿨습니다. 답장 칸에 안내 문장을 채웠습니다.'}); onFill(`안녕하세요, 하루결입니다. 주문 ${order}의 배송지를 ${address}(으)로 변경했습니다. 감사합니다.`); }
  };
  const held = s?.hold_status === '보류됨', ws = s?.work_status;
  let body;
  if (!s) body = <HStack gap={3} vAlign="center" wrap="wrap"><Button size="sm" label="출고 상태 확인" onClick={() => run('status')} /><Note>답하기 전에 실제 출고 상태를 먼저 확인하세요.</Note></HStack>;
  else if (s.error) body = <VStack gap={2} hAlign="start"><Text style={{color: 'var(--color-text-error)'}}>{s.error}</Text><Button size="sm" label="다시 확인" onClick={() => run('status')} /></VStack>;
  else body = (
    <VStack gap={2} hAlign="start">
      <Text>{s.plain || ws} {held && <Text weight="semibold">출고를 보류했습니다.</Text>} <Text color="secondary">{held ? '이제 취소할 수 있습니다.' : s.next}</Text></Text>
      {s.done ? <Text weight="medium">{s.done}</Text>
        : type === '주문변경' ? (['대기', '피킹'].includes(ws) && address ? <Button size="sm" label={`주소를 '${address}'(으)로 변경`} onClick={() => run('address')} /> : <Note>이미 포장되어 주소를 바꿀 수 없습니다. 택배사 배송지 변경이나 받은 뒤 재배송을 안내해 주세요.</Note>)
        : ws === '집화' ? <Button size="sm" label="무료 반품 접수" onClick={() => run('free_return')} />
        : !held ? <Button size="sm" label={ws === '포장완료' || ws === '송장출력' ? '출고 보류 요청' : '출고 보류 (취소 준비)'} onClick={() => run('hold')} />
        : <VStack gap={2} hAlign="start"><CheckboxInput label="고객이 취소를 원하는 것을 확인했습니다" value={sure} onChange={setSure} /><Button size="sm" variant="destructive" label="취소 실행" isDisabled={!sure} onClick={() => run('cancel')} /></VStack>}
    </VStack>
  );
  return <Card padding={4}><VStack gap={2}><Text weight="semibold">물류센터 <Text type="supporting" color="secondary" hasTabularNumbers>주문 {order}</Text></Text>{body}</VStack></Card>;
}
