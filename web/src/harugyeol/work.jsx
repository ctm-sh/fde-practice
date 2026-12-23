import {useState} from 'react';
import {Layout, LayoutContent, LayoutFooter, LayoutHeader, LayoutPanel} from '@astryxdesign/core/Layout';
import {HStack} from '@astryxdesign/core/HStack';
import {VStack} from '@astryxdesign/core/VStack';
import {StackItem} from '@astryxdesign/core/Stack';
import {List, ListItem} from '@astryxdesign/core/List';
import {TabList, Tab} from '@astryxdesign/core/TabList';
import {Text} from '@astryxdesign/core/Text';
import {Heading} from '@astryxdesign/core/Heading';
import {Token} from '@astryxdesign/core/Token';
import {Link} from '@astryxdesign/core/Link';
import {Button} from '@astryxdesign/core/Button';
import {Icon} from '@astryxdesign/core/Icon';
import {TextArea} from '@astryxdesign/core/TextArea';
import {Collapsible} from '@astryxdesign/core/Collapsible';
import {Divider} from '@astryxdesign/core/Divider';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {MetadataList, MetadataListItem} from '@astryxdesign/core/MetadataList';
import {useMediaQuery} from '@astryxdesign/core/hooks';
import {Note, Prose} from '../shared/ui.jsx';
import {post} from './common.jsx';
import {Facts, Late, Level, Loading, Todo, useAct, useApi, Wms} from './parts.jsx';

const KEPT = new Map();   // 쓰던 답장. 다른 건을 보고 와도 남아 있게 한다

export function Work({me, role, onChanged}) {
  const [scope, setScope] = useState('mine');
  const [sel, setSel] = useState(null);
  const [open, setOpen] = useState(false);
  const narrow = useMediaQuery('(max-width: 900px)');
  const wide = useMediaQuery('(min-width: 1320px)');
  const {data, error, reload} = useApi(`/api/console/work?me=${encodeURIComponent(me)}&scope=${scope}`, 10000);
  if (!data) return <Loading error={error} onRetry={reload} />;
  const h = data.find(x => x.handoff_id === sel) || (narrow && open ? null : data[0]);
  const late = data.filter(x => x.late).length;
  const done = async () => { setSel(null); setOpen(false); await reload(); onChanged(); };

  const list = (
    <Layout header={
      <LayoutHeader padding={3} paddingBlockEnd={0} hasDivider><VStack gap={2}>
        <VStack gap={0}><Heading level={1}>내 업무</Heading><Text type="supporting" color="secondary">급한 순서로 {data.length}건{late > 0 && <Text type="inherit" style={{color: 'var(--color-text-error)'}}>, 기한 지남 {late}건</Text>}</Text></VStack>
        <TabList value={scope} onChange={s => { setScope(s); setSel(null); }} size="sm" layout="fill"><Tab value="mine" label="나에게 배정" /><Tab value="role" label={`${role} 전체`} /></TabList>
      </VStack></LayoutHeader>
    } content={
      <LayoutContent padding={0} label="업무 목록">
        {data.length ? <List hasDividers edge="bleed">{data.map(x => (
          <ListItem key={x.handoff_id} align="start" isSelected={!narrow && h?.handoff_id === x.handoff_id} onClick={() => { setSel(x.handoff_id); setOpen(true); }}
            label={<HStack hAlign="between" gap={2}><Text weight="semibold" maxLines={1}>{x.type_title}</Text><Late late={x.late}>{x.time_left}</Late></HStack>}
            description={<VStack gap={1}><Text type="supporting" color="secondary" maxLines={1} hasTruncateTooltip={false}>{x.text}</Text><HStack gap={2} vAlign="center"><Level v={x.urgency} /><Text type="supporting" color="secondary" maxLines={1}>{x.kind_label}{scope === 'role' ? ` · ${x.assignee}` : ''}</Text></HStack></VStack>} />
        ))}</List> : <EmptyState title="처리할 업무 없음" description="AI가 넘긴 문의가 생기면 여기에 나타납니다." isCompact />}
      </LayoutContent>} />
  );
  const detail = h ? <Task key={h.handoff_id} h={h} me={me} wide={wide} onBack={narrow ? () => setOpen(false) : null} onDone={done} /> : <EmptyState title="처리할 업무 없음" description="왼쪽 위 탭에서 팀 전체 업무를 볼 수 있습니다." />;
  if (narrow) return open && h ? detail : list;
  return <Layout start={<LayoutPanel width={330} padding={0} hasDivider isScrollable={false} label="업무">{list}</LayoutPanel>} content={<LayoutContent padding={0} isScrollable={false}>{detail}</LayoutContent>} />;
}

function Task({h, me, wide, onBack, onDone}) {
  const act = useAct();
  const [text, setText] = useState(KEPT.get(h.handoff_id) ?? h.draft ?? '');
  const write = v => { KEPT.set(h.handoff_id, v); setText(v); };
  const resolve = async (body, msg) => { if (await act(() => post(`/api/console/work/${h.handoff_id}/resolve`, {me, ...body}), msg)) { KEPT.delete(h.handoff_id); onDone(); } };
  const side = (
    <VStack gap={5}>
      <VStack gap={2} as="section"><Heading level={3}>AI가 확인한 사실</Heading><Facts facts={h.facts} /></VStack>
      <Divider />
      <VStack gap={2} as="section">
        <Heading level={3}>접수 정보</Heading>
        <MetadataList label={{position: 'top'}}>
          <MetadataListItem label="접수번호"><Link href={'#issue/' + h.ticket_id}>{h.ticket_id}</Link></MetadataListItem>
          <MetadataListItem label="접수">{h.asked_at.slice(0, 16)} · {h.channel}</MetadataListItem>
          <MetadataListItem label="처리 기한">{h.due_at.slice(0, 16)}</MetadataListItem>
          <MetadataListItem label="담당">{h.assignee} ({h.to_role})</MetadataListItem>
          <MetadataListItem label="적용된 규칙">{h.rule_id}</MetadataListItem>
        </MetadataList>
        <Collapsible defaultIsOpen={false} trigger={<Text type="supporting">조회 기록 {h.lookups.length}건</Text>}>
          <VStack gap={1}>{h.lookups.map((l, i) => <Note key={i} style={{overflowWrap: 'anywhere'}}>{l.called_at.slice(5, 16)} {l.called_by} · {l.api_name} · {l.ok ? '성공' : '실패'}</Note>)}</VStack>
        </Collapsible>
      </VStack>
    </VStack>
  );
  return (
    <Layout
      header={<LayoutHeader hasDivider padding={4}><VStack gap={1}>
        <HStack gap={2} vAlign="center" wrap="wrap">
          {onBack && <Button label="목록" size="sm" variant="ghost" icon={<Icon icon="chevronLeft" />} onClick={onBack} />}
          <Heading level={2}>{h.type_title}</Heading>
          <StackItem size="fill"><Text color="secondary">{h.customer_name || h.customer_id} 님</Text></StackItem>
          <Button label="고객과 채팅" size="sm" href={'#chat/' + h.customer_id} />
        </HStack>
        <HStack gap={3} rowGap={1} vAlign="center" wrap="wrap"><Level v={h.urgency} /><Late late={h.late}>{h.late ? '처리 기한 ' : ''}{h.time_left}</Late><Text type="supporting" color="secondary">{h.urgency_reason}</Text></HStack>
      </VStack></LayoutHeader>}
      content={<LayoutContent padding={4} label="업무 내용"><VStack gap={5} style={{maxWidth: 760, marginInline: 'auto'}}>
        <VStack gap={1} as="section"><Text type="supporting" color="secondary">고객 문의</Text><Prose size="lg">{h.text}</Prose></VStack>
        <Todo todo={h.todo} why={h.why} extra={h.kind === '검사 실패' && h.finding_text.length > 0 && `검사에 걸린 곳: ${h.finding_text.join(', ')}`} />
        {h.wms_tool && <Wms key={h.order} me={me} order={h.order} requestId={h.request_id} type={h.inquiry_type} address={h.facts.new_address} onFill={write} />}
        <VStack gap={2} as="section">
          <HStack gap={2} vAlign="center"><Heading level={3}>답장</Heading><Token size="sm" label={h.kind_label} color={h.draft ? 'teal' : 'default'} /></HStack>
          {h.told_customer && <Collapsible defaultIsOpen={false} trigger={<Text type="supporting">고객이 이미 받은 안내 보기</Text>}><Prose type="supporting">{h.told_customer}</Prose></Collapsible>}
          <TextArea label="답장" isLabelHidden rows={h.draft ? 12 : 7} width="100%" value={text} onChange={write} hasSpellCheck={false} placeholder="고객에게 보낼 답" />
          {h.draft && text !== h.draft && <HStack><Button size="sm" variant="ghost" label="AI 초안으로 되돌리기" onClick={() => write(h.draft)} /></HStack>}
        </VStack>
        {!wide && <><Divider />{side}</>}
      </VStack></LayoutContent>}
      end={wide ? <LayoutPanel width={300} hasDivider padding={4} label="근거">{side}</LayoutPanel> : undefined}
      footer={<LayoutFooter hasDivider padding={3}><HStack gap={2} vAlign="center" wrap="wrap">
        <StackItem size="fill" style={{minWidth: 180}}><Note>보내면 고객 채팅창에 바로 보입니다.</Note></StackItem>
        <Button variant="ghost" label={h.kind === '알림' ? '확인 완료' : '답장 없이 닫기'} onClick={() => resolve({close_only: true}, '업무를 닫았습니다')} />
        <Button variant="primary" label={h.draft ? '승인하고 보내기' : '답장 보내기'} isDisabled={!text.trim()} onClick={() => resolve({text}, '답장을 보냈습니다')} />
      </HStack></LayoutFooter>}
    />
  );
}
