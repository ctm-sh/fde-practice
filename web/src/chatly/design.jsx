import {useEffect, useState} from 'react';
import {VStack} from '@astryxdesign/core/VStack';
import {HStack} from '@astryxdesign/core/HStack';
import {Grid} from '@astryxdesign/core/Grid';
import {Divider} from '@astryxdesign/core/Divider';
import {Text} from '@astryxdesign/core/Text';
import {Heading} from '@astryxdesign/core/Heading';
import {Token} from '@astryxdesign/core/Token';
import {TextInput} from '@astryxdesign/core/TextInput';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Table, proportional} from '@astryxdesign/core/Table';
import {Block, Note, Prose} from '../shared/ui.jsx';
import * as L from './logic.js';
import {BarList} from './charts.jsx';
import {Filters} from './dashboard.jsx';

const {pct, num} = L;
const Head = ({title, children}) => <VStack gap={1} style={{maxWidth: '72ch'}}><Heading level={1}>{title}</Heading><Prose color="secondary">{children}</Prose></VStack>;
const Tokens = ({names, href}) => <HStack gap={1.5} rowGap={1.5} wrap="wrap">{names.map(n => <Token key={n} size="sm" label={n} href={href('events', n)} />)}</HStack>;

/* ------------------------------------------------------------ 원인 가설 */
const STATE = {seen: ['차이 있음', 'blue'], unclear: ['뚜렷한 차이 없음', 'gray'], few: ['표본 부족', 'yellow']};
const meaning = t => t.state === 'few' ? `그룹마다 ${L.MIN_N}명 이상이어야 비교합니다.`
  : t.state === 'seen' ? `D7이 최대 ${(t.gap * 100).toFixed(1)}%p 벌어집니다. 우연으로 보기 어려운 차이입니다.`
    : `D7 차이가 최대 ${(t.gap * 100).toFixed(1)}%p입니다. 이 정도는 우연히도 나올 수 있습니다.`;
export function Hypotheses({rows, filters, setFilters, href}) {
  return (
    <>
      <VStack gap={4}>
        <Head title="원인 가설">신규 유저가 7일 안에 떠나는 이유를 7가지로 세우고, 가설마다 유저를 나눠 D7 리텐션을 비교합니다. 차이가 있다고 해서 그것이 원인이라는 뜻은 아닙니다. 원인은 A/B 테스트로 확인해야 합니다.</Head>
        <Filters rows={rows} filters={filters} setFilters={setFilters} />
      </VStack>
      {L.HYPOTHESES.map(h => {
        const t = L.test(h, rows), [label, color] = STATE[t.state];
        return (
          <VStack key={h.id} gap={6} as="section">
            <Divider />
            <Grid columns={{minWidth: 300, max: 2}} gap={8} align="start">
              <VStack gap={3}>
                <HStack gap={3} vAlign="center" wrap="wrap"><Heading level={2}>{h.title}</Heading><Token label={label} color={color} /></HStack>
                <Text>{h.ask}</Text>
                <Prose>{meaning(t)}</Prose>
                {h.overlap && <Note>{h.overlap}</Note>}
                <Tokens names={h.events} href={href} />
              </VStack>
              <VStack gap={4}>
                <Note>D7 리텐션 · {h.baseText || '선택한 유저 전체'} {num(t.base)}명</Note>
                <BarList rows={t.groups.map(g => ({label: g.label, n: g.n, value: g.n < L.MIN_N ? 0 : g.d7, text: g.n < L.MIN_N ? '표본 부족' : pct(g.d7)}))} />
                <Text type="supporting">가설이 맞다면: {h.action}</Text>
              </VStack>
            </Grid>
          </VStack>
        );
      })}
      <Note>그룹 사이의 차이는 카이제곱 검정으로 봤고 기준은 p &lt; 0.05입니다. 7개를 한꺼번에 비교하므로 기준에 가까운 결과는 더 조심해서 읽어야 합니다.</Note>
    </>
  );
}

const jump = id => { if (id) requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({block: 'start'})); };

/* ------------------------------------------------------------ 이벤트 사전 */
const DEDUPE = {
  Message_Send: '네트워크 문제로 다시 보낸 메시지는 최초 1회만 셉니다.',
  SignUp_Complete: '몇 초 안에 같은 유저가 다시 누른 가입은 하나로 합칩니다.',
  App_Open: '같은 유저가 30분 안에 다시 연 것은 재방문으로 세지 않습니다.',
};
export function Events({href, item}) {
  const [q, setQ] = useState('');
  useEffect(() => { setQ(''); jump(item); }, [item]);
  const s = q.trim().toLowerCase(), has = (...t) => t.some(x => x.toLowerCase().includes(s));
  const found = L.EVENTS.map(e => ({...e, shown: !s || has(e.name, e.step, e.purpose) ? e.props : e.props.filter(p => has(p.name, p.desc, p.use))})).filter(e => e.shown.length);
  return (
    <>
      <Head title="이벤트 사전">가입부터 재방문까지 기록하는 이벤트 {L.EVENTS.length}개입니다. 속성마다 어떤 분석에 쓰는지 함께 적었고, 쓸 곳을 적을 수 없는 속성은 넣지 않았습니다.</Head>
      <TextInput label="이벤트나 속성 찾기" value={q} onChange={setQ} hasClear startIcon="search" placeholder="예: Message_Send, 답장, device" width="min(100%, 420px)" />
      {!found.length && <EmptyState title="찾는 이벤트가 없습니다" description="다른 이름이나 한글 설명으로 찾아보세요." />}
      {found.map(e => {
        const used = L.METRICS.filter(m => m.events.includes(e.name));
        return (
          <VStack key={e.name} gap={4} as="section" id={e.name} style={{scrollMarginTop: 72}}>
            <VStack gap={1}>
              <Heading level={2}>{e.name}</Heading>
              <Text>{e.step} · {e.purpose}</Text>
              <Note>기록 위치: {e.screen}{DEDUPE[e.name] && `\n중복 처리: ${DEDUPE[e.name]}`}</Note>
            </VStack>
            <Table density="compact" data={e.shown} idKey="name" columns={[
              {key: 'name', header: '속성', width: proportional(1.2, {minWidth: 170}), renderCell: p => <Text weight="medium">{p.name}</Text>},
              {key: 'example', header: '예시값', width: proportional(1.2, {minWidth: 150}), renderCell: p => <Text color="secondary">{p.example}</Text>},
              {key: 'desc', header: '설명', width: proportional(1.4, {minWidth: 160})},
              {key: 'use', header: '쓰는 곳', width: proportional(2, {minWidth: 220})},
            ]} />
            <HStack gap={2} rowGap={1.5} vAlign="center" wrap="wrap"><Text type="supporting" color="secondary">이 이벤트를 쓰는 지표</Text>{used.map(m => <Token key={m.name} size="sm" label={m.name} href={href('metrics', m.name)} />)}</HStack>
          </VStack>
        );
      })}
      {!s && <Block title="이름 짓는 규칙">
        <Table density="compact" data={[
          {k: '형식', v: '대상을 앞에, 행동을 뒤에 둡니다. 같은 대상의 이벤트가 목록에서 나란히 묶입니다.', x: 'Message_Send'},
          {k: '표기', v: '이벤트는 단어 첫 글자를 대문자로, 속성은 모두 소문자로 쓰고 밑줄로 잇습니다.', x: 'ChatRoom_Join, room_id'},
          {k: '시제', v: '동사 원형을 씁니다.', x: 'Message_Send (Message_Sent 아님)'},
          {k: '폐기', v: '더 쓰지 않는 이벤트는 지우지 않고 _Old를 붙입니다.', x: '이름_Old'},
        ]} idKey="k" columns={[
          {key: 'k', header: '항목', width: proportional(0.6, {minWidth: 80}), renderCell: r => <Text weight="medium">{r.k}</Text>},
          {key: 'v', header: '규칙', width: proportional(3, {minWidth: 260})},
          {key: 'x', header: '예시', width: proportional(1.6, {minWidth: 190}), renderCell: r => <Text color="secondary">{r.x}</Text>},
        ]} />
      </Block>}
    </>
  );
}

/* ------------------------------------------------------------ 지표 사전 */
const CALC_STATE = {ok: ['계산됨', 'green'], window: ['측정 기간 다름', 'yellow'], log: ['이벤트 로그 필요', 'gray']};
export function Metrics({rows, filters, setFilters, href, item}) {
  useEffect(() => jump(item), [item]);
  const order = ['ok', 'window', 'log'], count = s => L.METRICS.filter(m => L.CALC[m.name].state === s).length;
  const list = [...L.METRICS].sort((a, b) => order.indexOf(L.CALC[a.name].state) - order.indexOf(L.CALC[b.name].state));
  return (
    <>
      <VStack gap={4}>
        <Head title="지표 사전">설계한 지표 {L.METRICS.length}개입니다. 지금 데이터로 {count('ok')}개를 계산하고, {count('window')}개는 측정 기간을 바꿔 계산했습니다. 나머지 {count('log')}개는 이벤트가 건별로 쌓여야 계산할 수 있습니다.</Head>
        <Filters rows={rows} filters={filters} setFilters={setFilters} />
      </VStack>
      <VStack gap={6}>
        {list.map(m => {
          const c = L.CALC[m.name], [label, color] = CALC_STATE[c.state], v = L.metricValue(m.name, rows);
          return (
            <VStack key={m.name} gap={5} as="section" id={m.name} style={{scrollMarginTop: 72}}>
              <Divider />
              <Grid columns={{minWidth: 300, max: 2}} gap={6} align="start">
                <VStack gap={2}>
                  <HStack gap={3} vAlign="center" wrap="wrap"><Heading level={2}>{m.name}</Heading><Token size="sm" label={label} color={color} /></HStack>
                  {v && <Text size="2xl" weight="semibold" hasTabularNumbers>{v}</Text>}
                  {c.why && <Note>{c.why}</Note>}
                </VStack>
                <VStack gap={3}>
                  <Prose>{m.purpose}</Prose>
                  <Prose type="supporting" color="secondary">{m.formula}</Prose>
                  <Tokens names={m.events} href={href} />
                </VStack>
              </Grid>
            </VStack>
          );
        })}
      </VStack>
    </>
  );
}
