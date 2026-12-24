import {useState} from 'react';
import {VStack} from '@astryxdesign/core/VStack';
import {HStack} from '@astryxdesign/core/HStack';
import {Grid} from '@astryxdesign/core/Grid';
import {Card} from '@astryxdesign/core/Card';
import {Text} from '@astryxdesign/core/Text';
import {Heading} from '@astryxdesign/core/Heading';
import {Button} from '@astryxdesign/core/Button';
import {Link} from '@astryxdesign/core/Link';
import {Selector} from '@astryxdesign/core/Selector';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Table, pixel, proportional} from '@astryxdesign/core/Table';
import {Block, Note} from '../shared/ui.jsx';
import * as L from './logic.js';
import {Bar, BarList, WeeklyChart} from './charts.jsx';

const {pct, num} = L;
export function Filters({rows, filters, setFilters}) {
  const on = Object.keys(filters).length > 0;
  const all = {value: 'all', label: '전체'}, pick = (k, v) => setFilters({...filters, [k]: v === 'all' ? '' : v});
  return (
    <VStack gap={3}>
      <Grid columns={{minWidth: 140, max: 7}} gap={3}>
        <Selector label="가입 기간" size="sm" width="100%" value={filters.period || 'all'} onChange={v => pick('period', v)} options={[all, {value: '30', label: '최근 30일'}, {value: '60', label: '최근 60일'}]} />
        {Object.entries(L.DIMS).map(([d, label]) => <Selector key={d} label={label} size="sm" width="100%" value={filters[d] || 'all'} onChange={v => pick(d, v)} options={[all, ...L.valuesOf(d).map(v => ({value: v, label: L.nameOf(v)}))]} />)}
      </Grid>
      <HStack gap={3} vAlign="center" style={{minHeight: 32}}>
        <Text type="supporting" color="secondary" hasTabularNumbers>{on ? `전체 ${num(L.ROWS.length)}명 중 ${num(rows.length)}명 선택` : `전체 ${num(rows.length)}명`}</Text>
        {on && <Button size="sm" variant="ghost" label="필터 지우기" onClick={() => setFilters({})} />}
      </HStack>
    </VStack>
  );
}

function Kpi({label, value, base, target, filtered, href}) {
  const gap = value == null ? null : (value - target) * 100;
  return (
    <VStack gap={1}>
      <Link href={href}>{label}</Link>
      <Text size="3xl" weight="semibold" hasTabularNumbers>{pct(value)}</Text>
      <Note>{gap == null ? '계산할 유저가 없습니다' : `목표 ${(target * 100).toFixed(0)}%${gap < 0 ? `까지 ${(-gap).toFixed(1)}%p` : ' 달성'}`}{filtered && value != null && ` · 전체 ${pct(base)}`}</Note>
    </VStack>
  );
}

export function Dashboard({rows, filters, setFilters, href}) {
  const [dim, setDim] = useState('install_source');
  const filtered = rows.length !== L.ROWS.length, F = L.funnel(rows), A = L.funnel(L.ROWS), weeks = L.weekly(rows);
  const worst = F.slice(1).filter(s => s.ofPrev != null).reduce((a, b) => (a && a.ofPrev <= b.ofPrev ? a : b), null);
  const groups = L.breakdown(rows, dim), segs = L.segments(rows);
  const inCommunity = ['join_method', 'community_category'].includes(dim);
  const part = (a, b) => L.share(rows.filter(r => r.day >= a && r.day < b), 'active_d7'), early = part(0, 28), late = part(L.DAYS - 28, L.DAYS);
  const csv = () => {
    const head = [L.DIMS[dim], '유저 수', '커뮤니티 가입', '채팅방 참여', '메시지 전송', '답장 수신', 'D7 리텐션'], p = v => v == null ? '' : (v * 100).toFixed(1);
    const text = '\ufeff' + [head, ...groups.map(g => g.small ? [g.name, g.n, '', '', '', '', ''] : [g.name, g.n, p(g.join), p(g.room), p(g.message), p(g.reply), p(g.d7)])].map(r => r.join(',')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], {type: 'text/csv'})); a.download = `chatly_${dim}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };
  const cell = k => g => g.small ? <Text color="secondary">-</Text> : <Text hasTabularNumbers>{pct(g[k])}</Text>;
  return (
    <>
      <VStack gap={4}>
        <Heading level={1}>대시보드</Heading>
        <Filters rows={rows} filters={filters} setFilters={setFilters} />
      </VStack>
      {!rows.length ? <EmptyState title="조건에 맞는 유저가 없습니다" description="필터를 줄여 보세요." actions={<Button label="필터 지우기" onClick={() => setFilters({})} />} /> : <>
        <Grid columns={{minWidth: 150, max: 4}} gap={6}>
          <Kpi label="7일 리텐션율" value={F[0].d7} base={A[0].d7} target={0.5} filtered={filtered} href={href('metrics', '7일 리텐션율')} />
          <Kpi label="커뮤니티 가입 전환율" value={F[1].ofPrev} base={A[1].ofPrev} target={0.85} filtered={filtered} href={href('metrics', '커뮤니티 가입 전환율')} />
          <Kpi label="메시지 전송률" value={F[3].ofPrev} base={A[3].ofPrev} target={0.65} filtered={filtered} href={href('metrics', '메시지 전송률')} />
          <Kpi label="첫 답장 도달율" value={F[4].ofPrev} base={A[4].ofPrev} target={0.75} filtered={filtered} href={href('metrics', '첫 답장 도달율')} />
        </Grid>

        <Block title="가입부터 답장까지" note={worst && `${F[F.indexOf(worst) - 1].label}에서 ${worst.label}로 넘어갈 때 가장 많이 멈춥니다. ${num(worst.lost)}명이 다음 단계로 가지 않았습니다.`}>
          <Table data={F} idKey="label" columns={[
            {key: 'label', header: '단계', width: proportional(1.2, {minWidth: 170}), renderCell: s => <VStack gap={0}><Text weight="medium">{s.label}</Text><Link href={href('events', s.event)} type="supporting">{s.event}</Link></VStack>},
            {key: 'bar', header: '도달한 유저', width: proportional(2.4, {minWidth: 200}), renderCell: s => <VStack gap={1}><Text hasTabularNumbers>{num(s.n)}명 <Text color="secondary" type="supporting">{pct(s.ofAll)}</Text></Text><Bar value={s.ofAll} height={12} /></VStack>},
            {key: 'ofPrev', header: '앞 단계에서 넘어온 비율', align: 'end', width: proportional(1, {minWidth: 130}), renderCell: s => <Text hasTabularNumbers weight={s === worst ? 'bold' : 'normal'}>{s.ofPrev == null ? '-' : pct(s.ofPrev)}</Text>},
            {key: 'd7', header: '도달한 유저의 D7', align: 'end', width: proportional(1, {minWidth: 120}), renderCell: s => <Text hasTabularNumbers>{pct(s.d7)}</Text>},
          ]} />
          <Note>단계가 깊을수록 D7이 높지만, 원래 활발한 유저가 더 깊이 들어갔을 수도 있습니다.</Note>
        </Block>

        <Grid columns={{minWidth: 320, max: 2}} gap={8} align="start">
          <Block title="가입 주별 리텐션" note={filters.period || early == null || late == null ? '가입한 주를 기준으로 묶었습니다. 20명보다 적은 주는 비워 둡니다.' : `D7은 처음 4주 ${pct(early)}, 최근 4주 ${pct(late)}입니다. 20명보다 적은 주는 비워 둡니다.`}>
            <WeeklyChart data={weeks.filter(w => !filters.period || w.to >= L.DAYS - Number(filters.period))} />
          </Block>
          <Block title="7일 동안 보낸 메시지와 D7" note={`${L.MIN_N}명보다 적은 구간은 비율을 표시하지 않습니다.`}>
            <BarList rows={L.byMessages(rows).map(b => ({label: b.label, n: b.n, value: b.d7, text: b.d7 == null ? '표본 부족' : pct(b.d7)}))} />
          </Block>
        </Grid>

        <Block title="그룹별 비교" note="각 칸은 앞 단계에서 넘어온 비율입니다." end={
          <HStack gap={2} vAlign="end">
            <Selector label="나누는 기준" isLabelHidden size="sm" width={150} value={dim} onChange={setDim} options={Object.entries(L.DIMS).map(([value, label]) => ({value, label}))} />
            <Button size="sm" label="CSV 내려받기" onClick={csv} isDisabled={!groups.length} />
          </HStack>}>
          <Table data={groups} idKey="id" columns={[
            {key: 'name', header: L.DIMS[dim], width: proportional(1.2, {minWidth: 120}), renderCell: g => <Text weight="medium">{g.name}</Text>},
            {key: 'n', header: '유저 수', align: 'end', width: pixel(96), renderCell: g => <Text hasTabularNumbers>{num(g.n)}</Text>},
            ...[...(inCommunity ? [] : [['join', '커뮤니티 가입']]), ['room', '채팅방 참여'], ['message', '메시지 전송'], ['reply', '답장 수신']].map(([key, header]) => ({key, header, align: 'end', width: proportional(1, {minWidth: 104}), renderCell: cell(key)})),
            {key: 'd7', header: 'D7 리텐션', width: proportional(1.6, {minWidth: 170}), renderCell: g => g.small ? <Text type="supporting" color="secondary">{L.MIN_N}명 미만이라 표시 안 함</Text> : <HStack gap={3} vAlign="center"><Text hasTabularNumbers weight="semibold" style={{width: 52, flexShrink: 0}}>{pct(g.d7)}</Text><Bar value={g.d7} /></HStack>},
          ]} />
          {inCommunity && <Note>커뮤니티에 가입한 유저 안에서만 나눈 결과입니다.</Note>}
        </Block>

        <Block title="지금 어떤 상태인가" note="가입 7일차에 남긴 행동으로 나눈 유저 유형입니다.">
          <BarList max={Math.max(...segs.map(s => s.n / rows.length))} rows={segs.map(s => ({label: s.label, n: s.n, value: s.n / rows.length, text: pct(s.n / rows.length)}))} />
        </Block>
      </>}
    </>
  );
}
