import {useState} from 'react';
import {Layout, LayoutContent} from '@astryxdesign/core/Layout';
import {Grid} from '@astryxdesign/core/Grid';
import {HStack} from '@astryxdesign/core/HStack';
import {VStack} from '@astryxdesign/core/VStack';
import {StackItem} from '@astryxdesign/core/Stack';
import {Heading} from '@astryxdesign/core/Heading';
import {Text} from '@astryxdesign/core/Text';
import {Button} from '@astryxdesign/core/Button';
import {Banner} from '@astryxdesign/core/Banner';
import {Card} from '@astryxdesign/core/Card';
import {Token} from '@astryxdesign/core/Token';
import {StatusDot} from '@astryxdesign/core/StatusDot';
import {ProgressBar} from '@astryxdesign/core/ProgressBar';
import {NumberInput} from '@astryxdesign/core/NumberInput';
import {Collapsible} from '@astryxdesign/core/Collapsible';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Dialog, DialogHeader} from '@astryxdesign/core/Dialog';
import {TabList, Tab} from '@astryxdesign/core/TabList';
import {Table, pixel, proportional} from '@astryxdesign/core/Table';
import {useToast} from '@astryxdesign/core/Toast';
import {Block, Note, Prose, Stat} from '../shared/ui.jsx';
import * as L from './logic.js';

const Page = ({title, note, end, children}) => (
  <Layout contentWidth={1080} content={
    <LayoutContent padding={6}>
      <VStack gap={8}>
        <HStack hAlign="between" vAlign="end" gap={4} wrap="wrap">
          <VStack gap={1}><Heading level={1}>{title}</Heading><Note style={{maxWidth: '64ch'}}>{note}</Note></VStack>{end}
        </HStack>
        {children}
      </VStack>
    </LayoutContent>
  } />
);
const names = ts => ts.length ? ts.map(t => L.TYPES[t].ko).join(' + ') : '미분류';

const Diff = ({from, to}) => (
  <Text as="p" display="block" lang="ja" style={{whiteSpace: 'pre-wrap'}}>
    {L.diffChars(from, to).map((x, i) => x.t === 'eq' ? x.s : x.t === 'ins'
      ? <Text key={i} type="inherit" as="span" style={{background: 'var(--color-success-muted)', color: 'var(--color-on-success-muted)'}}>{x.s}</Text>
      : <Text key={i} type="inherit" as="span" hasStrikethrough style={{background: 'var(--color-error-muted)', color: 'var(--color-on-error-muted)'}}>{x.s}</Text>)}
  </Text>
);

/* ---------------------------------------------------------------- 매뉴얼 */
export function Manual() {
  const {state} = L;
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const P = L.pendingDoc(), pv = state.policyView;
  const section = L.manualOf(state.manSel) || L.MANUAL[0];
  const after = P && pv && L.buildBodies({...JSON.parse(JSON.stringify(L.POLICY)), ...pv.patch});
  const changed = after ? L.MANUAL.filter(m => after[m.id] !== m.body) : [];
  const propose = v => { state.policyView = v; L.bump(); };
  const byAi = async () => { setBusy(true); try { propose(await L.proposePolicyAi(P)); } catch (e) { toast({body: `수정안을 만들지 못했습니다 (${e?.code || '오류'})`, type: 'error'}); } setBusy(false); };

  return (
    <Page title="매뉴얼" note="답장 초안은 이 매뉴얼에 있는 내용만 근거로 씁니다.">
      {P ? (
        <Banner status="warning" title="새 정책 도착" description={`${P.title} · ${P.date} ${P.by}`}
          endContent={!pv && <HStack gap={2}>{state.ai && <Button size="sm" label="Claude로 수정안 만들기" isLoading={busy} onClick={byAi} />}<Button size="sm" variant="primary" label="수정안 보기" onClick={() => propose({patch: P.patch, summary: P.summary, source: '규칙 기반 수정안'})} /></HStack>} />
      ) : <Banner status="success" title="최신 정책까지 반영됨" />}
      {P && pv && (
        <Card padding={5}>
          <VStack gap={5}>
            <VStack gap={1}><Heading level={2}>수정안 확인</Heading><Note>{pv.source} · {P.body}</Note></VStack>
            {Object.keys(pv.patch).map(k => (
              <VStack key={k} gap={0.5}>
                <Text weight="semibold">{L.POLICY_LABEL[k] || k}</Text>
                <Text hasTabularNumbers>{L.policyValueText(k, L.POLICY[k])} → <Text weight="semibold">{L.policyValueText(k, pv.patch[k])}</Text></Text>
              </VStack>
            ))}
            {changed.map(m => <VStack key={m.id} gap={1}><Text type="supporting" color="secondary">함께 바뀌는 매뉴얼: {m.ko}</Text><Diff from={m.body} to={after[m.id]} /></VStack>)}
            <HStack gap={2} hAlign="end" vAlign="center" wrap="wrap">
              {state.role !== 'doyun' && <StackItem size="fill"><Note>반영은 문서 담당자인 김도윤 님만 할 수 있습니다.</Note></StackItem>}
              <Button label="나중에" variant="ghost" onClick={() => propose(null)} />
              <Button label="확인하고 반영" variant="primary" isDisabled={state.role !== 'doyun'} onClick={() => { L.applyPolicy(P, pv.patch); L.bump(); toast({body: '정책 표와 매뉴얼에 반영했습니다'}); }} />
            </HStack>
          </VStack>
        </Card>
      )}
      <Block title="매뉴얼 내용">
        <TabList value={section.id} onChange={id => { state.manSel = id; L.bump(); }} hasDivider>
          {L.MANUAL.map(m => <Tab key={m.id} value={m.id} label={m.ko.replace(/ \(.*/, '')} />)}
        </TabList>
        <VStack gap={2} style={{maxWidth: '72ch'}}>
          <Heading level={3} lang="ja">{section.jp}</Heading>
          <Prose lang="ja">{section.body}</Prose>
          <Note>{section.updated} 수정 · 담당 {section.owner}</Note>
        </VStack>
      </Block>
      <Block title="정책 숫자" note="매뉴얼 문장, 기한 계산, 초안 근거가 모두 이 표의 값을 씁니다.">
        <Table data={Object.keys(L.POLICY).map(k => ({k}))} idKey="k" columns={[
          {key: 'k', header: '항목', width: proportional(1, {minWidth: 160}), renderCell: r => <Text weight="medium">{L.POLICY_LABEL[r.k] || r.k}</Text>},
          {key: 'v', header: '값', width: proportional(1.4, {minWidth: 200}), renderCell: r => L.policyValueText(r.k, L.POLICY[r.k])},
          {key: 'u', header: '쓰는 매뉴얼', width: proportional(1, {minWidth: 160}), renderCell: r => <Text color="secondary">{L.MANUAL.filter(m => m.policy.includes(r.k)).map(m => m.ko).join(', ') || '-'}</Text>},
        ]} />
      </Block>
    </Page>
  );
}

/* ---------------------------------------------------------------- 검수 기준 */
const STAGE = {1: ['전부 검수', 'default'], 2: ['표본 검수', 'blue'], 3: ['자동 발송', 'green']};
export function Quality() {
  const {state} = L, c = state.cfg;
  const [log, setLog] = useState(null);
  const rows = Object.keys(L.QUALITY_SEED).map(k => ({k, ...L.qualityOf(k)})).sort((a, b) => b.stage - a.stage || b.streak - a.streak);
  const cnt = s => rows.filter(r => r.stage === s).length + '개 유형';
  const set = (k, v) => { if (Number.isFinite(v) && v >= 0) { c[k] = k === 'weeks' ? Math.min(2, Math.max(1, Math.round(v))) : v; L.persist(); L.bump(); } };
  const inqOf = id => L.allInquiries().find(i => i.id === id);
  const Rate = ({v}) => <Text hasTabularNumbers color="inherit" style={v > c.editRate ? {color: 'var(--color-text-error)'} : undefined}>{v.toFixed(1)}%</Text>;
  return (
    <Page title="검수 기준" note="지난 기록은 가상 데이터이고, 이 콘솔에서 보낸 건이 더해집니다.">
      <Grid columns={{minWidth: 200, max: 3}} gap={6}>
        <Stat label="자동 발송" value={cnt(3)} note={`보낸 뒤 ${c.sampleRate}%만 확인`} />
        <Stat label="표본 검수" value={cnt(2)} note="일부만 사토 님이 확인" />
        <Stat label="전부 검수" value={cnt(1)} note="모두 사토 님이 확인" />
      </Grid>
      <Block title="유형별 진행 상황">
        <Table data={rows} idKey="k" columns={[
          {key: 'k', header: '유형', width: proportional(1.1, {minWidth: 130}), renderCell: r => <VStack gap={0}><Text weight="medium">{L.TYPES[r.k].ko}</Text>{L.TYPES[r.k].sensitive && <Text type="supporting" color="secondary">민감 · 자동 발송 제외</Text>}</VStack>},
          {key: 'stage', header: '지금 단계', width: pixel(120), renderCell: r => <Token label={STAGE[r.stage][0]} color={STAGE[r.stage][1]} />},
          {key: 'streak', header: `연속 무오류 (목표 ${c.n}건)`, width: proportional(1.3, {minWidth: 170}), renderCell: r => <ProgressBar label={`${r.streak}건`} value={Math.min(r.streak, c.n)} max={c.n} variant={r.streak >= c.n ? 'success' : 'accent'} />},
          {key: 'rate', header: '수정률 지난주 → 이번 주', width: proportional(1, {minWidth: 150}), renderCell: r => <Text><Rate v={r.rates[0]} /> → <Rate v={r.rates[1]} /></Text>},
          {key: 'next', header: '다음 단계까지', width: proportional(1.6, {minWidth: 200}), renderCell: r => <Text type="supporting" color="secondary">{r.next}</Text>},
        ]} />
        <Note>관세·소비세와 불량·오배송은 사람이 전담해서 표에 없습니다.</Note>
      </Block>
      <Block title="단계를 올리는 기준">
        <Grid columns={{minWidth: 200, max: 4}} gap={4}>
          <NumberInput label="연속 무오류 (건)" value={c.n} onChange={v => set('n', v)} width="100%" />
          <NumberInput label="수정률 상한 (%)" value={c.editRate} onChange={v => set('editRate', v)} width="100%" />
          <NumberInput label="유지 기간 (주, 최대 2)" value={c.weeks} onChange={v => set('weeks', v)} width="100%" />
          <NumberInput label="자동 발송 후 표본 (%)" value={c.sampleRate} onChange={v => set('sampleRate', v)} width="100%" />
        </Grid>
      </Block>
      <Block title="보낸 답장 기록">
        <Table data={state.logs.slice(0, 20).map((l, i) => ({...l, i}))} idKey="i" emptyState={<EmptyState isCompact title="기록 없음" description="문의 처리에서 답장을 보내면 여기에 쌓입니다." />} columns={[
          {key: 'at', header: '시각', width: proportional(1, {minWidth: 160})},
          {key: 'id', header: '고객과 유형', width: proportional(1.4, {minWidth: 180}), renderCell: l => <VStack gap={0}><Text lang="ja">{inqOf(l.id) ? L.customerOf(inqOf(l.id)) : l.id}</Text><Text type="supporting" color="secondary">{names(l.types || [l.type])}</Text></VStack>},
          {key: 'by', header: '보낸 사람', width: pixel(100)},
          {key: 'edited', header: '초안 대비', width: proportional(1, {minWidth: 150}), renderCell: l => l.edited ? <Button size="sm" variant="ghost" label={l.rewritten ? '다시 씀 · 비교 보기' : '고침 · 비교 보기'} onClick={() => setLog(l)} /> : '그대로 보냄'},
          {key: 'infoError', header: '정보 오류', width: pixel(100), renderCell: l => l.infoError ? <HStack gap={1.5} vAlign="center"><StatusDot variant="error" label="있음" /><Text>있음</Text></HStack> : '없음'},
        ]} />
      </Block>
      <Block title="사람이 고친 유형">
        <Table data={state.clsLogs.slice(0, 20).map((l, i) => ({...l, i}))} idKey="i" emptyState={<EmptyState isCompact title="고친 유형 없음" description="문의 처리에서 유형을 고치면 평가 사례 후보로 쌓입니다." />} columns={[
          {key: 'at', header: '시각', width: proportional(1, {minWidth: 160})},
          {key: 'id', header: '문의', width: proportional(2, {minWidth: 220}), renderCell: l => <Text lang="ja">{inqOf(l.id)?.text || l.id}</Text>},
          {key: 'c', header: '바뀐 유형', width: proportional(1.5, {minWidth: 180}), renderCell: l => `${names(l.before)} → ${names(l.after)}`},
          {key: 'by', header: '고친 사람', width: pixel(110)},
        ]} />
      </Block>
      <Dialog isOpen={!!log} onOpenChange={o => !o && setLog(null)} width={680} padding={4}>
        {log && <VStack gap={3}><DialogHeader title="초안과 보낸 답장 비교" subtitle="초록은 더한 부분, 빨강은 지운 부분입니다." onOpenChange={() => setLog(null)} /><Diff from={log.ai} to={log.final} /></VStack>}
      </Dialog>
    </Page>
  );
}

/* ---------------------------------------------------------------- 평가셋 */
export function EvalSet() {
  const {state} = L;
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(null);
  if (!state.evalRows) state.evalRows = L.evalTemplate();
  const R = state.evalRows, drafted = R.filter(r => !r.skipped);
  const bad = r => (r.clsOk ? 0 : 1) + r.infoFail.length + r.fmtFail.length;
  const ai = async () => { setBusy(true); try { state.evalRows = await L.evalAi(); L.bump(); } catch (e) { toast({body: `실행하지 못했습니다 (${e?.code || '오류'}). 이전 결과를 그대로 보여 줍니다`, type: 'error'}); } setBusy(false); };
  const Mark = ({ok, list}) => <VStack gap={0}><HStack gap={1.5} vAlign="center"><StatusDot variant={ok ? 'success' : 'error'} label={ok ? '통과' : '실패'} /><Text>{ok ? '통과' : '실패'}</Text></HStack>{!ok && <Note>{list.join(' / ')}</Note>}</VStack>;
  return (
    <Page title="평가셋" note={`문의 ${R.length}건으로 분류와 초안을 검사합니다. 정보 오류가 0건이어야 통과입니다.`}
      end={<HStack gap={2}>{state.ai && <Button label="Claude로 실행" isLoading={busy} onClick={ai} />}<Button label="다시 실행" variant="primary" onClick={() => { state.evalRows = L.evalTemplate(); L.bump(); toast({body: `${R.length}건을 다시 검사했습니다`}); }} /></HStack>}>
      <Grid columns={{minWidth: 180, max: 4}} gap={6}>
        <Stat label="분류" value={`${R.filter(r => r.clsOk).length} / ${R.length}`} note="규칙 분류 기준" />
        <Stat label="정보와 요청" value={`${drafted.filter(r => !r.infoFail.length).length} / ${drafted.length}`} note="틀린 값이나 빠진 답이 없는지" />
        <Stat label="형식" value={`${drafted.filter(r => !r.fmtFail.length).length} / ${drafted.length}`} note="호칭, 날짜, 금액 표기" />
        <Stat label="표현 보완" value={`${drafted.filter(r => r.fix.length).length}건`} note="실패가 아니라 사람이 확인" />
      </Grid>
      <Table data={R.map(r => ({...r, id: r.c.id})).sort((a, b) => bad(b) - bad(a))} idKey="id" columns={[
        {key: 'id', header: '번호', width: pixel(70)},
        {key: 'text', header: '문의', width: proportional(2, {minWidth: 240}), renderCell: r => <VStack gap={0}><Text lang="ja">{r.c.text}</Text><Text type="supporting" color="secondary">{names(L.caseTypes(r.c))}{L.caseStatus(r.c) !== 'ok' ? ` · ${L.CLS_STATUS[L.caseStatus(r.c)].ko}` : ''}</Text></VStack>},
        {key: 'cls', header: '분류', width: pixel(100), renderCell: r => <Mark ok={r.clsOk} list={[names(r.rule)]} />},
        {key: 'info', header: '정보와 요청', width: proportional(1, {minWidth: 120}), renderCell: r => r.skipped ? <Note>사람에게 보냄 (정답)</Note> : <Mark ok={!r.infoFail.length} list={r.infoFail} />},
        {key: 'fmt', header: '형식', width: pixel(100), renderCell: r => r.skipped ? '-' : <Mark ok={!r.fmtFail.length} list={r.fmtFail} />},
        {key: 'draft', header: '초안', width: pixel(96), renderCell: r => r.skipped ? '-' : <Button size="sm" variant="ghost" label="보기" onClick={() => setOpen(r)} />},
      ]} />
      <Dialog isOpen={!!open} onOpenChange={o => !o && setOpen(null)} width={640} padding={4}>
        {open && <VStack gap={3}><DialogHeader title={`${open.c.id} 초안`} subtitle={open.source} onOpenChange={() => setOpen(null)} /><Prose lang="ja">{open.text}</Prose>{open.fix.length > 0 && <Banner status="warning" title="표현 보완" description={open.fix.join(' / ')} />}</VStack>}
      </Dialog>
    </Page>
  );
}
