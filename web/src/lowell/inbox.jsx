import {useEffect, useState} from 'react';
import {Layout, LayoutContent, LayoutFooter, LayoutHeader, LayoutPanel} from '@astryxdesign/core/Layout';
import {HStack} from '@astryxdesign/core/HStack';
import {VStack} from '@astryxdesign/core/VStack';
import {StackItem} from '@astryxdesign/core/Stack';
import {List, ListItem} from '@astryxdesign/core/List';
import {TabList, Tab} from '@astryxdesign/core/TabList';
import {Text} from '@astryxdesign/core/Text';
import {Heading} from '@astryxdesign/core/Heading';
import {Token} from '@astryxdesign/core/Token';
import {StatusDot} from '@astryxdesign/core/StatusDot';
import {Button} from '@astryxdesign/core/Button';
import {Icon} from '@astryxdesign/core/Icon';
import {Kbd} from '@astryxdesign/core/Kbd';
import {Banner} from '@astryxdesign/core/Banner';
import {TextArea} from '@astryxdesign/core/TextArea';
import {Selector} from '@astryxdesign/core/Selector';
import {CheckboxInput} from '@astryxdesign/core/CheckboxInput';
import {CheckboxList, CheckboxListItem} from '@astryxdesign/core/CheckboxList';
import {Collapsible} from '@astryxdesign/core/Collapsible';
import {Dialog, DialogHeader} from '@astryxdesign/core/Dialog';
import {Divider} from '@astryxdesign/core/Divider';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {MetadataList, MetadataListItem} from '@astryxdesign/core/MetadataList';
import {Stepper, Step} from '@astryxdesign/core/Stepper';
import {useToast} from '@astryxdesign/core/Toast';
import {useMediaQuery} from '@astryxdesign/core/hooks';
import {Note, Prose} from '../shared/ui.jsx';
import * as L from './logic.js';

const DOT = {ok: 'success', acc: 'accent', warn: 'warning', crit: 'error'};
const FILTERS = [['mine', '내 차례'], ['auto', '자동'], ['done', '완료'], ['all', '전체']];
const typeNames = types => types.length ? types.map(t => L.TYPES[t].ko).join(' + ') : '유형 확인 필요';

export function Inbox() {
  const {state} = L;
  const narrow = useMediaQuery('(max-width: 900px)');
  const wide = useMediaQuery('(min-width: 1320px)');
  const [open, setOpen] = useState(false);      // 좁은 화면에서 상세를 열었는지
  const [adding, setAdding] = useState(false);
  const all = L.allInquiries();
  const items = L.queueItems();
  const inq = all.find(i => i.id === state.selected) || items[0];
  const pick = id => { state.selected = id; setOpen(true); L.bump(); };
  const counts = {mine: all.filter(L.isMine).length, auto: all.filter(i => L.turnOf(i).label === '자동 발송 가능').length, done: all.filter(i => state.handled[i.id]).length, all: all.length};

  const queue = (
    <Layout header={
      <LayoutHeader padding={3} paddingBlockEnd={0} hasDivider>
        <VStack gap={2}>
          <HStack hAlign="between" vAlign="center">
            <Heading level={1}>문의 처리</Heading>
            <Button label="새 문의" size="sm" onClick={() => setAdding(true)} />
          </HStack>
          <TabList value={state.filter} onChange={f => { state.filter = f; state.selected = null; setOpen(false); L.bump(); }} size="sm" layout="fill">
            {FILTERS.map(([k, l]) => <Tab key={k} value={k} label={`${l} ${counts[k]}`} />)}
          </TabList>
        </VStack>
      </LayoutHeader>
    } content={
      <LayoutContent padding={0} label="문의 목록">
        {items.length ? (
          <List hasDividers edge="bleed">
            {items.map(i => {
              const t = L.turnOf(i);
              return (
                <ListItem key={i.id} align="start" isSelected={inq && i.id === inq.id && !(narrow && !open)} onClick={() => pick(i.id)}
                  label={<HStack hAlign="between" gap={2}><Text weight="semibold" maxLines={1}>{typeNames(L.prepare(i).cls.types)}</Text><Text type="supporting" color="secondary" hasTabularNumbers style={{flexShrink: 0}}>{i.at}</Text></HStack>}
                  description={
                    <VStack gap={1}>
                      <Text type="supporting" color="secondary" maxLines={1} hasTruncateTooltip={false}>{i.ko || i.text}</Text>
                      <HStack gap={1.5} vAlign="center"><StatusDot variant={DOT[t.cls]} label={t.label} /><Text type="supporting">{t.label}</Text><Text type="supporting" color="secondary" lang="ja" maxLines={1}>{L.customerOf(i)} · {i.channel}</Text></HStack>
                    </VStack>
                  } />
              );
            })}
          </List>
        ) : <EmptyState title={state.filter === 'mine' ? '지금 처리할 문의 없음' : '해당하는 문의 없음'} description={state.role === 'manager' ? '매니저는 전체 탭에서 현황을 볼 수 있습니다.' : '전체 탭에서 다른 문의를 볼 수 있습니다.'} isCompact />}
      </LayoutContent>
    } />
  );
  const detail = inq ? <Work key={inq.id} inq={inq} wide={wide} onBack={narrow ? () => setOpen(false) : null} onPick={pick} />
    : <EmptyState title="문의를 고르세요" description="왼쪽 목록에서 문의를 누르면 원문과 초안이 열립니다." />;

  return (
    <>
      {narrow ? (open && inq ? detail : queue) : <Layout start={<LayoutPanel width={360} padding={0} hasDivider isScrollable={false} label="대기열">{queue}</LayoutPanel>} content={<LayoutContent padding={0} isScrollable={false}>{detail}</LayoutContent>} />}
      <NewInquiry isOpen={adding} onClose={() => setAdding(false)} />
    </>
  );
}

function Work({inq, wide, onBack, onPick}) {
  const {state} = L;
  const toast = useToast();
  const [infoError, setInfoError] = useState(false);
  const [aiText, setAiText] = useState('');
  const D = L.prepare(inq);
  const handled = state.handled[inq.id];
  const checks = L.runChecks(D.current, D.facts, D.cls.types);
  const t = L.turnOf(inq);
  const r = t.r || L.routeOf(inq, D, checks);
  const fails = checks.filter(c => c.level === 'fail'), fixes = checks.filter(c => c.level === 'fix'), oks = checks.filter(c => c.level === 'ok');
  const step = handled ? r.steps.length : r.key === 'unclear' ? 0 : r.key === 'full' && state.confirmed[inq.id] ? 3 : r.key === 'human' ? 1 : 2;
  const next = L.queueItems().find(i => i.id !== inq.id && !state.handled[i.id]);
  const act = actionFor(inq, r, t, fails);
  const run = () => {
    if (act.confirm) { state.confirmed[inq.id] = true; L.persist(); toast({body: '확인했습니다. 사토 님 검수 차례로 넘어갔습니다'}); }
    else { L.finish(inq, act.by, infoError); toast({body: act.by === '자동' ? '자동 발송했습니다 (시뮬레이션)' : '발송하고 기록을 남겼습니다 (시뮬레이션)'}); }
    L.bump();
  };
  useEffect(() => {
    const f = e => {
      if (!(e.ctrlKey || e.metaKey) || e.key !== 'Enter' || e.repeat) return;
      if (handled ? next : act.label && act.mine && !act.disabled) { e.preventDefault(); handled ? onPick(next.id) : run(); }
    };
    window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f);
  });
  const ai = async () => { setAiText('준비하는 중'); toast({body: await L.aiDraft(inq, setAiText)}); setAiText(''); };
  const aiButton = state.ai && !handled && <Button label="Claude로 다시 쓰기" size="sm" variant="ghost" isLoading={!!aiText} onClick={ai} />;

  const evidence = <Evidence D={D} r={r} />;
  return (
    <Layout
      header={
        <LayoutHeader hasDivider padding={4}>
          <VStack gap={3}>
            <HStack gap={2} vAlign="center" wrap="wrap">
              {onBack && <Button label="목록" size="sm" variant="ghost" icon={<Icon icon="chevronLeft" />} onClick={onBack} />}
              <Heading level={2} lang="ja">{L.customerOf(inq)} 様</Heading>
              <StackItem size="fill"><Text color="secondary">{inq.channel} · {inq.at} · {inq.order === L.NO_ORDER ? '상품 문의' : inq.order}</Text></StackItem>
              <HStack gap={1.5} vAlign="center"><StatusDot variant={DOT[t.cls]} label={t.label} /><Text weight="semibold">{t.label}</Text></HStack>
            </HStack>
            <Stepper activeStep={step} density="compact" label="처리 단계" horizontalOptions={{minimumStepWidth: 84, collapsedVariant: 'withLabel'}}>
              {r.steps.map((s, i) => <Step key={s} step={i} label={s} />)}
            </Stepper>
          </VStack>
        </LayoutHeader>
      }
      content={
        <LayoutContent padding={4} label="문의 내용과 답장">
          <VStack gap={5} style={{maxWidth: 760, marginInline: 'auto'}}>
            <VStack gap={1.5} as="section">
              <Text type="supporting" color="secondary">고객 문의</Text>
              <Prose lang="ja" size="lg">{inq.text}</Prose>
              <Note>{D.ko || '번역은 Claude가 연결되면 함께 보입니다.'}</Note>
            </VStack>
            <Classify inq={inq} D={D} canEdit={!handled && state.role !== 'manager'} />
            {D.current || handled ? (
              <VStack gap={2} as="section">
                <HStack hAlign="between" vAlign="center" wrap="wrap" gap={2}>
                  <HStack gap={2} vAlign="center"><Heading level={3}>답장 초안</Heading><Text type="supporting" color="secondary">{D.source}</Text></HStack>
                  <HStack gap={1}>{aiButton}{!handled && D.current !== D.ai && <Button label="처음 초안으로 되돌리기" size="sm" variant="ghost" onClick={() => { D.current = D.ai; L.bump(); }} />}</HStack>
                </HStack>
                <TextArea label="답장 초안" isLabelHidden rows={15} width="100%" value={D.current} isReadOnly={!!handled} hasSpellCheck={false} lang="ja" onChange={v => { D.current = v; L.bump(); }} />
                {fails.length ? (
                  <Banner status="error" title={`고쳐야 보낼 수 있는 항목 ${fails.length}개`} description={<VStack as="ul" gap={0.5}>{fails.map(c => <Text as="div" key={c.label}>{c.cat}: {c.label}</Text>)}</VStack>} />
                ) : fixes.length ? (
                  <Banner status="warning" title={`표현을 다듬으면 좋은 곳 ${fixes.length}개`} description={<VStack gap={0.5}>{fixes.map(c => <Text as="div" key={c.label}>{c.label}</Text>)}</VStack>} />
                ) : null}
                <Collapsible defaultIsOpen={false} trigger={fails.length || fixes.length ? <Text type="supporting">통과한 검사 {oks.length}개</Text> : <HStack gap={1.5} vAlign="center"><StatusDot variant="success" label="통과" /><Text type="supporting">검사 {oks.length}개 모두 통과</Text></HStack>}>
                  <VStack gap={0.5}>{oks.map(c => <Note key={c.label}>{c.cat}: {c.label}</Note>)}</VStack>
                </Collapsible>
              </VStack>
            ) : <Banner status="info" title="유형을 고르면 초안을 만듭니다" description="무엇을 원하는 문의인지 확실하지 않아 초안을 만들지 않았습니다." endContent={aiButton} />}
            {aiText && <Note role="status">{aiText}</Note>}
            {!wide && <><Divider />{evidence}</>}
          </VStack>
        </LayoutContent>
      }
      end={wide ? <LayoutPanel width={320} hasDivider padding={4} label="근거">{evidence}</LayoutPanel> : undefined}
      footer={
        <LayoutFooter hasDivider padding={3}>
          <HStack gap={3} vAlign="center" wrap="wrap">
            <StackItem size="fill" style={{minWidth: 220}}>
              <VStack gap={0.5}>
                <Text weight="semibold">{handled ? `발송 완료 · ${handled.by === '자동' ? '자동 발송' : handled.by + ' 님'}` : act.title}</Text>
                <Note>{handled ? (handled.edited ? '초안에서 고친 내용이 기록됐습니다.' : '초안을 그대로 보냈습니다.') + (handled.infoError ? ' 정보 오류로 표시돼 연속 무오류 기록이 0이 됐습니다.' : '') : act.note}</Note>
              </VStack>
            </StackItem>
            {!handled && act.mine && act.askError && <CheckboxInput label="초안에 정보 오류가 있었음" value={infoError} onChange={setInfoError} />}
            {handled ? next && <Button label="다음 문의" variant="primary" endContent={<Kbd keys="ctrl+enter" />} onClick={() => onPick(next.id)} />
              : act.label && (act.mine
                ? <Button label={act.label} variant="primary" isDisabled={act.disabled} onClick={run} tooltip="Ctrl+Enter" />
                : <Button label={`${act.who} 님으로 바꾸기`} onClick={() => { state.role = t.who; L.persist(); L.bump(); }} />)}
          </HStack>
        </LayoutFooter>
      }
    />
  );
}

/* 지금 누를 버튼 하나를 정한다 */
function actionFor(inq, r, t, fails) {
  const {state} = L;
  const mine = t.who === 'any' || t.who === state.role;
  const who = t.who === 'sato' ? '사토 유키' : '김도윤';
  let a;
  if (r.key === 'unclear') a = {title: '유형 선택 필요', note: '유형을 고르면 초안과 처리 순서가 정해집니다.'};
  else if (r.key === 'auto') a = {label: '자동 발송', by: '자동', title: '자동 발송 대상', note: `보낸 뒤 ${state.cfg.sampleRate}%는 표본으로 다시 확인합니다.`};
  else if (r.key === 'human') a = {label: '작성 완료하고 보내기', by: '사토', askError: true, title: '사토 님 직접 작성', note: '초안은 자료를 모아 둔 참고본입니다.'};
  else if (r.key === 'doyun') a = {label: '확인하고 보내기', by: '도윤', disabled: !!fails.length, title: '사실 확인 후 발송', note: '번호, 날짜, 정책이 근거와 맞는지 보세요.'};
  else if (!state.confirmed[inq.id]) a = {label: '사실 확인 완료', confirm: true, title: '사실 확인 후 사토 님 검수', note: '번호, 날짜, 정책을 보세요. 일본어 표현은 사토 님이 봅니다.'};
  else a = {label: '승인하고 보내기', by: '사토', askError: true, title: '일본어 검수 후 발송', note: '고친 부분은 자동으로 기록됩니다.'};
  if (!mine && a.label) a.note = `지금은 ${who} 님 차례입니다.`;
  return {...a, mine, who};
}

function Classify({inq, D, canEdit}) {
  const c = D.cls, unclear = c.status === 'unclear';
  const [open, setOpen] = useState(unclear);
  const [types, setTypes] = useState(c.types);
  const toast = useToast();
  const apply = () => { L.setClass(inq, types, '사람'); setOpen(false); toast({body: '유형을 바꾸고 초안을 다시 만들었습니다'}); L.bump(); };
  return (
    <VStack gap={2} as="section">
      <HStack gap={2} vAlign="center" wrap="wrap">
        <Heading level={3}>문의 유형</Heading>
        {c.types.length ? c.types.map(t => <Token key={t} label={L.TYPES[t].ko + (c.conf[t] != null ? ` ${Math.round(c.conf[t] * 100)}%` : '')} color="blue" />) : <Token label="확인 필요" color="red" />}
        {c.status !== 'ok' && !unclear && <Token label={L.CLS_STATUS[c.status].ko} color="orange" />}
        {canEdit && <Button label={open ? '닫기' : '고치기'} size="sm" variant="ghost" onClick={() => { setTypes(c.types); setOpen(!open); }} />}
      </HStack>
      {c.types.length > 1 && <Note>요청이 {c.types.length}개입니다. 답장 한 통에서 순서대로 답합니다.</Note>}
      {c.ai && <Note>규칙 분류: {typeNames(c.rule)} · Claude 분류: {typeNames(c.ai)}</Note>}
      {open && canEdit && (
        <VStack gap={3}>
          <CheckboxList label="해당하는 유형을 모두 고르세요" value={types} onChange={setTypes} density="compact">
            {Object.entries(L.TYPES).map(([k, v]) => <CheckboxListItem key={k} value={k} label={v.ko} description={v.group} />)}
          </CheckboxList>
          <HStack><Button label="이 유형으로 초안 만들기" variant={unclear ? 'primary' : 'secondary'} isDisabled={!types.length} onClick={apply} /></HStack>
        </VStack>
      )}
    </VStack>
  );
}

const WAY = {auto: '자동 발송', doyun: '도윤 확인', full: '도윤 확인 후 사토 검수', human: '사람 전담'};
function Evidence({D, r}) {
  return (
    <VStack gap={5}>
      <VStack gap={2} as="section">
        <Heading level={3}>조회한 사실</Heading>
        <Note>초안에는 여기와 매뉴얼에 있는 값만 쓸 수 있습니다.</Note>
        <MetadataList label={{position: 'top'}}>
          {D.facts.rows.map(([k, v]) => <MetadataListItem key={k} label={k}><Text lang="ja" style={{overflowWrap: 'anywhere'}}>{v}</Text></MetadataListItem>)}
        </MetadataList>
      </VStack>
      <Divider />
      <VStack gap={2} as="section">
        <Heading level={3}>이 순서로 처리하는 이유</Heading>
        <Prose>{r.why}</Prose>
        {r.per && r.per.length > 1 && r.per.map(p => <Note key={p.type}>{L.TYPES[p.type].ko}: {WAY[p.key]}</Note>)}
      </VStack>
    </VStack>
  );
}

function NewInquiry({isOpen, onClose}) {
  const {state} = L;
  const toast = useToast();
  const [text, setText] = useState('');
  const [order, setOrder] = useState('JP-10440');
  const [channel, setChannel] = useState('이메일');
  const add = async () => {
    const inq = {id: 'Q-NEW-' + String(state.extraInq.length + 1).padStart(2, '0'), channel, at: '방금', order, text: text.trim(), ko: ''};
    if (order === L.NO_ORDER) inq.product = 'LW-2411-KN03';
    state.extraInq.push(inq); L.persist();
    Object.assign(state, {selected: inq.id, filter: 'all'}); setText(''); onClose(); L.prepare(inq); L.bump();
    toast({body: '대기열에 추가했습니다'});
    if (state.ai) toast({body: await L.aiDraft(inq, () => {})});
  };
  return (
    <Dialog isOpen={isOpen} onOpenChange={o => !o && onClose()} purpose="form" width={520} padding={4}>
      <VStack gap={4}>
        <DialogHeader title="새 문의 넣어 보기" subtitle="일본어 문의를 넣으면 분류와 초안을 만듭니다." onOpenChange={onClose} />
        <TextArea label="문의 원문 (일본어)" rows={4} width="100%" value={text} onChange={setText} placeholder="例：注文した商品がまだ届きません。いつ届きますか？" />
        <HStack gap={3}>
          <Selector label="주문번호" options={[L.NO_ORDER, ...Object.keys(L.ORDERS)]} value={order} onChange={setOrder} width="100%" />
          <Selector label="채널" options={['이메일', 'LINE', '라쿠텐']} value={channel} onChange={setChannel} width="100%" />
        </HStack>
        <HStack hAlign="end" gap={2}><Button label="취소" variant="ghost" onClick={onClose} /><Button label="대기열에 추가" variant="primary" isDisabled={!text.trim()} onClick={add} /></HStack>
      </VStack>
    </Dialog>
  );
}
