import {useCallback, useEffect, useRef, useState} from 'react';
import {AppShell} from '@astryxdesign/core/AppShell';
import {TopNav} from '@astryxdesign/core/TopNav';
import {Section} from '@astryxdesign/core/Section';
import {HStack} from '@astryxdesign/core/HStack';
import {VStack} from '@astryxdesign/core/VStack';
import {StackItem} from '@astryxdesign/core/Stack';
import {Grid} from '@astryxdesign/core/Grid';
import {Center} from '@astryxdesign/core/Center';
import {Card} from '@astryxdesign/core/Card';
import {AspectRatio} from '@astryxdesign/core/AspectRatio';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {IconButton} from '@astryxdesign/core/IconButton';
import {Icon} from '@astryxdesign/core/Icon';
import {Text} from '@astryxdesign/core/Text';
import {Heading} from '@astryxdesign/core/Heading';
import {Link} from '@astryxdesign/core/Link';
import {Token} from '@astryxdesign/core/Token';
import {Selector} from '@astryxdesign/core/Selector';
import {Stepper, Step} from '@astryxdesign/core/Stepper';
import {Spinner} from '@astryxdesign/core/Spinner';
import {StatusDot} from '@astryxdesign/core/StatusDot';
import {ChatComposer, ChatMessage, ChatMessageBubble, ChatMessageList, ChatSystemMessage} from '@astryxdesign/core/Chat';
import {useMediaQuery} from '@astryxdesign/core/hooks';
import {ChatBubbleLeftRightIcon, UserIcon} from '@heroicons/react/24/outline';
import {harugyeolTheme} from '../themes/harugyeol/harugyeol.js';
import '../themes/harugyeol/harugyeol.css';
import {mount, Block, Note, Prose} from '../shared/ui.jsx';
import {api, post, Brand, DEMO, DemoNote, LINKS, Mark, useDemoToast} from './common.jsx';
import {PRODUCTS, ProductArt} from './products.jsx';

const EX = ['주문한 거 언제 와요?', '주문 취소해 주세요', '반품하고 싶어요', '제품이 작동을 안 해요', '환불 언제 돼요?'];
const STEPS = ['결제완료', '상품준비중', '배송중', '배송완료'];
const session = Math.random().toString(36).slice(2);
const WIDTH = 1040;

function App() {
  useDemoToast();
  const [customers, setCustomers] = useState([]);
  const [who, setWho] = useState('');
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(false);
  const [draft, setDraft] = useState('');
  const phone = useMediaQuery('(max-width: 640px)');
  const load = useCallback(() => api('/api/customers').then(list => { setCustomers(list); setWho(w => w || list[0].customer_id); setError(''); }).catch(() => setError('주문을 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.')), []);
  useEffect(() => { load(); }, [load]);
  const me = customers.find(c => c.customer_id === who);
  const show = () => { setOpen(true); setUnread(false); };
  const askAbout = o => { if (!DEMO) setDraft(`주문번호 ${o.order_id} `); show(); };

  return (
    <AppShell variant="section" contentPadding={0} height="auto" topNav={
      <TopNav heading={<Brand level={1} />} endContent={
        customers.length > 0 && <Selector label="로그인한 고객" isLabelHidden value={who} onChange={setWho} width={phone ? 190 : 300} placement="below" startIcon={UserIcon}
          options={customers.map(c => ({value: c.customer_id, label: c.name + ' 님', description: `${c.orders[0].products} · ${c.orders[0].status}`}))} />
      } />
    }>
      {DEMO && <DemoNote text="챗봇의 답은 실제 실행 때 기록한 것입니다. 상담하기를 열고 예시 문의를 눌러 보세요. 오른쪽 위에서 다른 고객으로 바꿀 수 있습니다."
        links={<><Link href={LINKS.console}>직원 콘솔</Link><Link href={LINKS.home}>실습 목록</Link></>} />}
      <VStack gap={10} style={{maxWidth: WIDTH, marginInline: 'auto', paddingInline: 'var(--spacing-4)', paddingBlock: 'var(--spacing-8) var(--spacing-10)'}}>
        <Block title={me ? `${me.name} 님의 주문` : '내 주문'}>
          {error && <Banner status="error" title={error} endContent={<Button label="다시 불러오기" size="sm" onClick={load} />} />}
          {!error && !me && <HStack gap={2} vAlign="center"><Spinner size="sm" /><Text color="secondary">주문을 불러오는 중</Text></HStack>}
          <VStack gap={3}>{me?.orders.map(o => <Order key={o.order_id} o={o} phone={phone} onAsk={() => askAbout(o)} />)}</VStack>
        </Block>
        <Block title="상품">
          <Grid columns={{minWidth: phone ? 150 : 180, max: 5}} gap={4}>
            {PRODUCTS.map(p => (
              <VStack key={p.name} gap={2}>
                <AspectRatio ratio={1}><Center padding={5} style={{background: 'var(--color-background-muted)', borderRadius: 'var(--radius-container)'}}><ProductArt name={p.name} /></Center></AspectRatio>
                <VStack gap={0}>
                  <Text weight="medium">{p.name}</Text>
                  <Text weight="semibold" hasTabularNumbers>{p.price.toLocaleString()}원</Text>
                </VStack>
              </VStack>
            ))}
          </Grid>
        </Block>
        <Note>하루결은 개인 실습으로 만든 가상 쇼핑몰입니다. 상품, 고객, 주문은 모두 지어낸 데이터입니다.</Note>
      </VStack>
      {me && <Chat key={who} me={me} open={open} phone={phone} draft={draft} setDraft={setDraft} onClose={() => setOpen(false)} onUnread={() => setUnread(true)} onChanged={load} />}
      {!open && <Button label={unread ? '새 답변 도착' : '상담하기'} variant="primary" size="lg" elevation="med" icon={<Icon icon={ChatBubbleLeftRightIcon} />} onClick={show}
        style={{position: 'fixed', insetInlineEnd: 'var(--spacing-5)', insetBlockEnd: 'var(--spacing-5)', zIndex: 20}} />}
    </AppShell>
  );
}

function Order({o, phone, onAsk}) {
  const at = STEPS.indexOf(o.status);
  const first = o.products.split(', ')[0];
  return (
    <Card padding={4}>
      <HStack gap={4} vAlign="center" wrap="wrap">
        <Center padding={1} width={64} height={64} style={{background: 'var(--color-background-muted)', borderRadius: 'var(--radius-element)', flexShrink: 0}}><ProductArt name={first} /></Center>
        <StackItem size="fill" style={{minWidth: 160}}>
          <VStack gap={0.5}>
            <HStack gap={2} vAlign="center" wrap="wrap"><Text size="lg" weight="semibold">{o.products}</Text>{o.channel !== '자사몰' && <Token label={o.channel} size="sm" />}</HStack>
            <Text type="supporting" color="secondary" hasTabularNumbers>주문번호 {o.order_id}</Text>
          </VStack>
        </StackItem>
        <StackItem style={{width: phone ? '100%' : 470}}>
          {at < 0 ? <HStack gap={1.5} vAlign="center"><StatusDot variant="neutral" label={o.status} /><Text weight="medium">{o.status}</Text></HStack>
            : <Stepper activeStep={at === 3 ? 4 : at} density="compact" label={`주문 상태: ${o.status}`} horizontalOptions={{minimumStepWidth: 112, collapsedVariant: 'withLabel'}}>{STEPS.map((s, i) => <Step key={s} step={i} label={s} />)}</Stepper>}
        </StackItem>
        <Button label="문의하기" onClick={onAsk} width={phone ? '100%' : undefined} />
      </HStack>
    </Card>
  );
}

const toItem = m => ({kind: m.sender === 'customer' ? 'me' : m.sender === 'staff' ? 'staff' : m.sender === 'system' ? 'sys' : 'ai', text: m.text, name: m.sender_name});

function Chat({me, open, phone, draft, setDraft, onClose, onUnread, onChanged}) {
  const cid = me.customer_id;
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState(null);     // 연결된 담당자 이름
  const last = useRef(null), lastText = useRef(''), alive = useRef(true), opened = useRef(open), scroller = useRef(null), panel = useRef(null);
  opened.current = open;
  const add = useCallback((...x) => alive.current && setItems(a => [...a, ...x]), []);

  /* 담당자의 답과 상담 종료 안내는 몇 초마다 가져와 이어 붙인다 */
  const poll = useCallback(async () => {
    try {
      const r = await api(`/api/updates?customer_id=${cid}` + (last.current === null ? '' : `&after=${last.current}`));
      if (!alive.current) return;
      if (last.current !== null && r.messages.length) { add(...r.messages.map(toItem)); if (!opened.current) onUnread(); }
      last.current = r.last;
      setLive(r.live ? r.assignee || '' : null);
    } catch { /* 다음 차례에 다시 가져온다 */ }
  }, [cid]);
  useEffect(() => {
    alive.current = true; window.poll = poll;
    api(`/api/history?customer_id=${cid}`).then(rows => { if (rows.length && alive.current) setItems(a => [{kind: 'line', text: '지난 대화'}, ...rows.map(toItem), ...a]); }).catch(() => {}).then(poll);
    const t = setInterval(poll, 3000);
    return () => { alive.current = false; clearInterval(t); };
  }, [cid]);
  useEffect(() => { const el = scroller.current; if (el) el.scrollTop = el.scrollHeight; }, [items, busy, open]);
  useEffect(() => { if (open && !phone) panel.current?.querySelector('[contenteditable],textarea')?.focus(); }, [open]);
  useEffect(() => { if (!open) return; const f = e => e.key === 'Escape' && onClose(); window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, [open]);

  async function ask(url, body) {
    setBusy(true);
    try {
      const r = await post(url, body);
      if (r.kind === 'to_staff') { await poll(); return; }      // 담당자와 연결된 상태라 답은 poll 이 가져온다
      add({kind: 'ai', text: r.reply, ticket: r.ticket_id, ask: r.kind === 'confirm' ? 'confirm' : r.kind === 'choices' ? 'choices' : null, choices: r.choices});
      if (url.endsWith('confirm')) onChanged();
    } catch { add({kind: 'ai', text: '죄송합니다. 지금 응답을 드리지 못했습니다. 잠시 뒤 다시 시도해 주세요.'}); }
    finally { if (alive.current) setBusy(false); }
  }
  function send(text, shown) {
    if (busy || !text.trim()) return;
    lastText.current = text; add({kind: 'me', text: shown || text});
    ask('/api/chat', {session, customer_id: cid, text});
  }
  const settle = () => setItems(a => a.map(x => ({...x, ask: null})));
  const examples = DEMO?.examples?.[cid] || EX;
  if (!open) return null;

  return (
    <Card padding={0} elevation="high" role="dialog" aria-label="하루결 상담" ref={panel}
      style={{position: 'fixed', zIndex: 30, overflow: 'hidden', display: 'flex', flexDirection: 'column', ...(phone ? {inset: 0, borderRadius: 0, border: 0} : {insetInlineEnd: 'var(--spacing-5)', insetBlockEnd: 'var(--spacing-5)', width: 420, height: 'min(700px, calc(100dvh - 40px))'})}}>
      <Section padding={3} dividers={['bottom']}>
        <HStack gap={3} vAlign="center">
          <Mark size={36} />
          <StackItem size="fill"><VStack gap={0}>
            <Heading level={2} type="heading-3">하루결 상담</Heading>
            {live !== null ? <HStack gap={1.5} vAlign="center"><StatusDot variant="success" label="연결됨" /><Text type="supporting">담당자 {live}님과 연결됨</Text></HStack>
              : <Text type="supporting" color="secondary">AI가 먼저 답하고, 필요하면 담당자가 이어받습니다</Text>}
          </VStack></StackItem>
          <IconButton label="상담 닫기" variant="ghost" icon={<Icon icon="close" />} onClick={onClose} />
        </HStack>
      </Section>
      <StackItem size="fill" ref={scroller} style={{overflowY: 'auto', minHeight: 0, padding: 'var(--spacing-4)'}}>
        <ChatMessageList density="compact" align="top" gap={3}>
          <Bubble x={{kind: 'ai', text: `안녕하세요 ${me.name}님, 하루결입니다. 무엇을 도와드릴까요?`}} />
          {items.map((x, i) => (
            <VStack key={i} gap={2}>
              <Bubble x={x} />
              {x.ask === 'confirm' && <HStack gap={2} wrap="wrap">
                <Button label="네, 진행해 주세요" variant="primary" isDisabled={busy} onClick={() => { settle(); add({kind: 'me', text: '네, 진행해 주세요'}); ask('/api/confirm', {session, yes: true}); }} />
                <Button label="아니요" isDisabled={busy} onClick={() => { settle(); add({kind: 'me', text: '아니요'}); ask('/api/confirm', {session, yes: false}); }} />
              </HStack>}
              {x.ask === 'choices' && <VStack gap={2} hAlign="start">{x.choices.map(c =>
                <Button key={c.order_id} label={`${c.label} (${c.order_id})`} isDisabled={busy} onClick={() => { settle(); send(`${lastText.current} 주문번호 ${c.order_id}`, `${c.order_id} 주문이요`); }} />)}</VStack>}
            </VStack>
          ))}
          {busy && <HStack gap={2} vAlign="center" role="status"><Spinner size="sm" /><Text type="supporting" color="secondary">{live !== null ? '담당자에게 전달하는 중' : '확인하는 중 (10~20초)'}</Text></HStack>}
        </ChatMessageList>
      </StackItem>
      <Section padding={3} dividers={['top']}>
        <VStack gap={2}>
          {live === null && <HStack gap={1.5} wrap="wrap" aria-label="예시 문의">{examples.map(t => <Token key={t} label={t} isDisabled={busy} onClick={() => send(t)} />)}</HStack>}
          <ChatComposer value={draft} onChange={setDraft} density="compact" elevation="none" placeholder="문의를 입력하세요" isDisabled={busy} onSubmit={v => { setDraft(''); send(v); }} />
        </VStack>
      </Section>
    </Card>
  );
}

function Bubble({x}) {
  if (x.kind === 'line') return <ChatSystemMessage variant="divider">{x.text}</ChatSystemMessage>;
  if (x.kind === 'sys') return <ChatSystemMessage>{x.text}</ChatSystemMessage>;
  return (
    <ChatMessage sender={x.kind === 'me' ? 'user' : 'assistant'} name={x.kind === 'staff' ? `담당자 ${x.name || ''}` : undefined} metadata={x.ticket ? <Text type="supporting" color="secondary">접수번호 {x.ticket}</Text> : undefined}>
      <ChatMessageBubble style={x.kind === 'me' ? {background: 'var(--color-accent-muted)'} : undefined}><Prose>{x.text}</Prose></ChatMessageBubble>
    </ChatMessage>
  );
}
mount(harugyeolTheme, App);
