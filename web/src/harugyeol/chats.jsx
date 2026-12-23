import {useEffect, useRef, useState} from 'react';
import {Layout, LayoutContent, LayoutFooter, LayoutHeader, LayoutPanel} from '@astryxdesign/core/Layout';
import {HStack} from '@astryxdesign/core/HStack';
import {VStack} from '@astryxdesign/core/VStack';
import {StackItem} from '@astryxdesign/core/Stack';
import {List, ListItem} from '@astryxdesign/core/List';
import {TabList, Tab} from '@astryxdesign/core/TabList';
import {Text} from '@astryxdesign/core/Text';
import {Heading} from '@astryxdesign/core/Heading';
import {Token} from '@astryxdesign/core/Token';
import {Button} from '@astryxdesign/core/Button';
import {Icon} from '@astryxdesign/core/Icon';
import {TextArea} from '@astryxdesign/core/TextArea';
import {Divider} from '@astryxdesign/core/Divider';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {ChatMessage, ChatMessageBubble, ChatMessageList, ChatSystemMessage} from '@astryxdesign/core/Chat';
import {useMediaQuery} from '@astryxdesign/core/hooks';
import {Note, Prose} from '../shared/ui.jsx';
import {api, post} from './common.jsx';
import {Late, Level, Loading, State, Todo, useAct, useApi, Wms} from './parts.jsx';

const FROM = {staff: '담당자: ', ai: 'AI: '};
export function Chats({me, arg: cid, onChanged}) {
  const [filter, setFilter] = useState('wait');
  const narrow = useMediaQuery('(max-width: 900px)');
  const wide = useMediaQuery('(min-width: 1320px)');
  const {data, error, reload} = useApi('/api/console/chats', 5000);
  if (!data) return <Loading error={error} onRetry={reload} />;
  const waiting = data.filter(r => r.waiting);
  const rows = filter === 'wait' ? waiting : data;
  const list = (
    <Layout header={<LayoutHeader padding={3} paddingBlockEnd={0} hasDivider><VStack gap={2}>
      <Heading level={1}>상담 채팅</Heading>
      <TabList value={filter} onChange={setFilter} size="sm" layout="fill"><Tab value="wait" label={`담당자 대기 ${waiting.length}`} /><Tab value="all" label={`전체 ${data.length}`} /></TabList>
    </VStack></LayoutHeader>} content={<LayoutContent padding={0} label="대화 목록">
      {rows.length ? <List hasDividers edge="bleed">{rows.map(r => (
        <ListItem key={r.customer_id} align="start" isSelected={r.customer_id === cid} onClick={() => { location.hash = '#chat/' + r.customer_id; }}
          label={<HStack hAlign="between" gap={2}><Text weight="semibold" maxLines={1}>{r.name || r.customer_id}</Text><Text type="supporting" color="secondary" hasTabularNumbers style={{flexShrink: 0}}>{r.last_at.slice(5, 16)}</Text></HStack>}
          description={<VStack gap={1}><Text type="supporting" color="secondary" maxLines={1} hasTruncateTooltip={false}>{FROM[r.last_sender] || ''}{r.last_text}</Text>{r.waiting && <HStack gap={2}><Level v={r.urgency} /><Text type="supporting" color="secondary">담당 {r.assignee}</Text></HStack>}</VStack>} />
      ))}</List> : <EmptyState title="기다리는 고객 없음" description="전체 탭에서 지난 대화를 볼 수 있습니다." isCompact />}
    </LayoutContent>} />
  );
  const detail = cid ? <Talk key={cid} cid={cid} me={me} wide={wide} onBack={narrow ? () => { location.hash = '#chat'; } : null} onChanged={() => { reload(); onChanged(); }} />
    : <EmptyState title="대화를 고르세요" description="왼쪽 목록에서 고객을 누르면 대화와 주문 정보가 열립니다." />;
  if (narrow) return cid ? detail : list;
  return <Layout start={<LayoutPanel width={320} padding={0} hasDivider isScrollable={false} label="대화">{list}</LayoutPanel>} content={<LayoutContent padding={0} isScrollable={false}>{detail}</LayoutContent>} />;
}

function Talk({cid, me, wide, onBack, onChanged}) {
  const {data: d, error, reload} = useApi(`/api/console/chats/${cid}`);
  const [more, setMore] = useState([]);
  const [text, setText] = useState(null);     // null: 아직 손대지 않아 초안을 그대로 보여 준다
  const act = useAct();
  const end = useRef(null), last = useRef(0), sending = useRef(false);
  const messages = d ? [...d.messages, ...more.filter(m => !d.messages.some(x => x.msg_id === m.msg_id))] : [];
  last.current = messages.length ? messages[messages.length - 1].msg_id : 0;
  const poll = async () => {
    try { const r = await api(`/api/console/chats/${cid}?after=${last.current}`); if (r.messages.length) setMore(a => [...a, ...r.messages.filter(m => !a.some(x => x.msg_id === m.msg_id))]); } catch { /* 다음 차례에 다시 가져온다 */ }
  };
  const ready = !!d;
  useEffect(() => { if (!ready) return; const t = setInterval(poll, 3000); return () => clearInterval(t); }, [ready]);
  useEffect(() => { end.current?.scrollIntoView({block: 'nearest'}); }, [messages.length]);
  if (!d) return <Loading error={error} onRetry={reload} />;
  const c = d.customer, live = d.live, value = text ?? live?.draft ?? '';
  const send = async () => {
    const t = value.trim(); if (!t || sending.current) return;
    sending.current = true;
    setTimeout(() => { sending.current = false; }, 1500);
    if (await act(() => post(`/api/console/chats/${cid}/send`, {me, text: t}))) { setText(''); await poll(); onChanged(); }
  };
  const close = async () => { if (await act(() => post(`/api/console/chats/${cid}/close`, {me}), '상담을 종료했습니다')) { setText(''); await reload(); onChanged(); } };
  const side = (
    <VStack gap={5}>
      <VStack gap={1} as="section"><Heading level={3}>고객</Heading><Text>{c.name}</Text><Text type="supporting" color="secondary" hasTabularNumbers>{c.phone} · {cid}</Text></VStack>
      <Divider />
      <VStack gap={4} as="section"><Heading level={3}>주문</Heading>
        {d.orders.length ? d.orders.map(o => (
          <VStack key={o.order_id} gap={1.5}>
            <HStack hAlign="between" gap={2}><Text weight="medium">{o.products}</Text><State v={o.status} /></HStack>
            <Text type="supporting" color="secondary" hasTabularNumbers>{o.order_id}</Text>
            <Text type="supporting" color="secondary" hasTabularNumbers>{o.ordered_at} · {o.channel} · {(o.paid_amount || 0).toLocaleString()}원</Text>
            {o.recipient_name !== o.orderer_name && <Token size="sm" label={`선물 · 받는 분 ${o.recipient_name}`} />}
            {o.status === '상품준비중' && live && <Wms me={me} order={o.order_id} requestId={live.request_id} type="취소" onFill={setText} />}
          </VStack>
        )) : <Note>주문이 없습니다.</Note>}
      </VStack>
    </VStack>
  );
  return (
    <Layout
      header={<LayoutHeader hasDivider padding={4}><HStack gap={3} rowGap={1} vAlign="center" wrap="wrap">
        {onBack && <Button label="목록" size="sm" variant="ghost" icon={<Icon icon="chevronLeft" />} onClick={onBack} />}
        <Heading level={2}>{c.name || cid}</Heading>
        {live ? <><Level v={live.urgency} /><Late late={/지남/.test(live.time_left)}>처리 기한 {live.time_left}</Late><StackItem size="fill"><Text type="supporting" color="secondary">담당 {live.assignee}</Text></StackItem></>
          : <StackItem size="fill"><Text type="supporting" color="secondary">AI가 응대하는 중</Text></StackItem>}
        {live && <Button size="sm" label="상담 종료" onClick={close} />}
      </HStack></LayoutHeader>}
      content={<LayoutContent padding={4} label="대화"><VStack gap={4} style={{maxWidth: 760, marginInline: 'auto'}}>
        {live && <Todo todo={live.todo} why={live.why} />}
        <ChatMessageList density="compact" align="top" gap={3}>{messages.map(m => m.sender === 'system' ? <ChatSystemMessage key={m.msg_id}>{m.text}</ChatSystemMessage> : (
          <ChatMessage key={m.msg_id} sender={m.sender === 'customer' ? 'assistant' : 'user'} name={{customer: '고객', ai: 'AI 상담원', staff: '담당자 ' + (m.sender_name || '')}[m.sender]} metadata={<Text type="supporting" color="secondary" hasTabularNumbers>{m.at.slice(5, 16)}</Text>}>
            <ChatMessageBubble style={m.sender === 'staff' ? {background: 'var(--color-accent-muted)'} : undefined}><Prose>{m.text}</Prose></ChatMessageBubble>
          </ChatMessage>
        ))}</ChatMessageList>
        {!wide && <><Divider />{side}</>}
        <VStack ref={wide ? end : undefined} />
      </VStack></LayoutContent>}
      end={wide ? <LayoutPanel width={320} hasDivider padding={4} label="고객과 주문">{side}</LayoutPanel> : undefined}
      footer={<LayoutFooter hasDivider padding={3}><HStack gap={2} vAlign="end">
        <StackItem size="fill"><TextArea label="답장" isLabelHidden width="100%" rows={value.length > 90 ? 6 : 2} value={value} onChange={setText} hasSpellCheck={false}
          placeholder={live ? '답장 입력 (Enter 전송, Shift+Enter 줄바꿈)' : '직접 답하면 고객 채팅창에 바로 보입니다'}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} /></StackItem>
        <Button variant="primary" label="보내기" isDisabled={!value.trim()} onClick={send} />
      </HStack></LayoutFooter>}
    />
  );
}
