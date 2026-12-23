import {useState} from 'react';
import {Grid} from '@astryxdesign/core/Grid';
import {HStack} from '@astryxdesign/core/HStack';
import {VStack} from '@astryxdesign/core/VStack';
import {StackItem} from '@astryxdesign/core/Stack';
import {Text} from '@astryxdesign/core/Text';
import {Link} from '@astryxdesign/core/Link';
import {Heading} from '@astryxdesign/core/Heading';
import {Button} from '@astryxdesign/core/Button';
import {Token} from '@astryxdesign/core/Token';
import {Tooltip} from '@astryxdesign/core/Tooltip';
import {Switch} from '@astryxdesign/core/Switch';
import {Selector} from '@astryxdesign/core/Selector';
import {TextInput} from '@astryxdesign/core/TextInput';
import {DateInput} from '@astryxdesign/core/DateInput';
import {Pagination} from '@astryxdesign/core/Pagination';
import {TabList, Tab} from '@astryxdesign/core/TabList';
import {List, ListItem} from '@astryxdesign/core/List';
import {Divider} from '@astryxdesign/core/Divider';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {MetadataList, MetadataListItem} from '@astryxdesign/core/MetadataList';
import {Collapsible} from '@astryxdesign/core/Collapsible';
import {Table, pixel, proportional} from '@astryxdesign/core/Table';
import {useMediaQuery} from '@astryxdesign/core/hooks';
import {BarRow, Block, Note, Prose, Stat} from '../shared/ui.jsx';
import {post} from './common.jsx';
import {Facts, Late, Level, Loading, Page, State, useAct, useApi} from './parts.jsx';

const pct = v => v == null ? '기록 없음' : Math.round(v * 100) + '%';
const COLS = {
  id: {key: 'issue_id', header: '접수번호', width: pixel(110), renderCell: r => <Link href={'#issue/' + r.issue_id}>{r.issue_id}</Link>},
  title: {key: 'title', header: '문의 내용', width: proportional(2.4, {minWidth: 220}), renderCell: r => <VStack gap={0}><Text maxLines={1}>{r.title}</Text><Text type="supporting" color="secondary">{r.type_title} · {r.customer_name}</Text></VStack>},
  at: {key: 'created_at', header: '접수', width: pixel(140), renderCell: r => <Text type="supporting" hasTabularNumbers>{r.created_at}</Text>},
  who: {key: 'assignee', header: '담당자', width: pixel(90)},
  status: {key: 'status', header: '상태', width: pixel(100), renderCell: r => <State v={r.status} />},
  level: {key: 'priority', header: '우선순위', width: pixel(90), renderCell: r => <Level v={r.priority} />},
  age: {key: 'elapsed', header: '경과', width: pixel(80), renderCell: r => <Text type="supporting">{r.elapsed}</Text>},
};
/* 좁은 화면에서는 표 대신 목록으로 보여 준다 */
function Issues_({rows}) {
  const narrow = useMediaQuery('(max-width: 800px)');
  if (!rows.length) return <EmptyState title="조건에 맞는 문의 없음" description="검색어나 조건을 줄여 보세요." isCompact />;
  if (narrow) return <List hasDividers>{rows.map(r => <ListItem key={r.issue_id} align="start" href={'#issue/' + r.issue_id}
    label={<Text weight="medium" maxLines={1}>{r.title}</Text>} description={<VStack gap={1}><Text type="supporting" color="secondary">{r.type_title} · {r.customer_name} · {r.created_at.slice(5)}</Text><HStack gap={3}><State v={r.status} /><Level v={r.priority} /><Text type="supporting" color="secondary">{r.assignee}</Text></HStack></VStack>} />)}</List>;
  return <Table data={rows} idKey="issue_id" hasHover columns={Object.values(COLS)} />;
}

/* ---------------------------------------------------------------- 현황 */
export function Dashboard() {
  const {data: d, error, reload} = useApi('/api/console/dashboard');
  if (!d) return <Loading error={error} onRetry={reload} />;
  const k = d.kpi, m = d.metrics, diff = k.today - k.yesterday, sec = m.first_response_sec;
  const top = Math.max(...d.by_type.map(t => t.n), 1);
  return (
    <Page title="현황">
      <HStack gap={10} rowGap={6} vAlign="end" wrap="wrap">
      <VStack gap={1}>
        <Text weight="medium">기한 지난 문의</Text>
        <Text size="4xl" weight="semibold" hasTabularNumbers style={{fontSize: 'calc(var(--font-size-4xl) * 1.5)', lineHeight: 1.1, color: k.late ? 'var(--color-text-error)' : undefined}}>{k.late}건</Text>
        <Note>진행 중 {k.open}건 가운데</Note>
      </VStack>
      <StackItem size="fill" style={{minWidth: 280}}><Grid columns={{minWidth: 130, max: 4}} gap={6}>
        <Stat size="lg" label="AI가 끝낸 문의" value={`${k.ai_solved}건`} note={`전체 ${k.total}건`} />
        <Stat size="lg" label="오늘 접수" value={`${k.today}건`} note={`어제보다 ${diff >= 0 ? diff + '건 많음' : -diff + '건 적음'}`} />
        <Stat size="lg" label="첫 응답 평균" value={sec >= 60 ? `${Math.round(sec / 60)}분` : `${sec}초`} note="담당자 응답 포함" />
        <Stat size="lg" label="기한 안에 처리" value={pct(m.on_time)} note={`재문의 ${pct(m.reinquiry)}, 초안 수정 ${pct(m.edit_rate)}`} />
      </Grid></StackItem>
      </HStack>
      <Grid columns={{minWidth: 320, max: 2}} gap={8}>
        <Block title="먼저 처리할 문의" end={<Link href="#work">내 업무로</Link>}>
          {d.urgent.length ? <List hasDividers edge="bleed">{d.urgent.map(u => <ListItem key={u.issue_id} href={'#issue/' + u.issue_id} align="start"
            label={<HStack hAlign="between" gap={2}><Text weight="medium" maxLines={1}>{u.title}</Text><Late late={u.late}>{u.time_left}</Late></HStack>}
            description={<HStack gap={3}><Level v={u.priority} /><Text type="supporting" color="secondary">{u.type_title} · {u.assignee}</Text></HStack>} />)}</List> : <EmptyState title="진행 중인 문의 없음" isCompact />}
        </Block>
        <Block title="최근 7일 접수"><Daily days={d.daily} /></Block>
      </Grid>
      <Grid columns={{minWidth: 320, max: 2}} gap={8}>
        <Block title="유형별 접수"><VStack gap={2}>{d.by_type.map(t => <BarRow key={t.type} label={t.title} value={t.n} max={top} text={`${t.n}건 · ${Math.round(t.n / k.total * 100)}%`} labelWidth={132} />)}</VStack></Block>
        <Block title="AI가 끝낸 비율"><VStack gap={2}>{d.ai_by_type.map(t => <BarRow key={t.type} label={t.title} value={t.ai} max={t.n} text={`${Math.round(t.ai / t.n * 100)}% · ${t.ai}/${t.n}건`} labelWidth={132} textWidth={112} />)}</VStack><Note>AI 초안을 사람이 승인한 건은 사람 처리로 셉니다.</Note></Block>
      </Grid>
      <Block title="담당자별 업무">
        <Table data={d.staff} idKey="name" columns={[
          {key: 'name', header: '담당자', width: proportional(1.2, {minWidth: 130}), renderCell: s => <Text weight="medium">{s.name} <Text type="supporting" color="secondary">{s.role}</Text></Text>},
          {key: '대기', header: '대기', width: pixel(80)}, {key: '처리중', header: '처리중', width: pixel(80)}, {key: '처리완료', header: '완료', width: pixel(80)},
          {key: 'oldest', header: '가장 오래된 건', width: proportional(1, {minWidth: 120})}]} />
      </Block>
      <Block title="최근 문의" end={<Link href="#issues">전체 보기</Link>}><Issues_ rows={d.recent} /></Block>
    </Page>
  );
}
function Daily({days}) {
  const top = Math.max(...days.map(d => d.n), 1);
  return (
    <HStack gap={2} vAlign="end" role="img" aria-label={'최근 7일 접수: ' + days.map(d => `${d.date} ${d.n}건`).join(', ')}>
      {days.map((d, i) => (
        <StackItem key={d.date} size="fill"><Tooltip content={`${d.date} ${d.n}건`}><VStack gap={1} hAlign="center" vAlign="end" style={{height: 220}}>
          <Text type="supporting" weight="semibold" hasTabularNumbers>{d.n}</Text>
          <VStack style={{width: '100%', maxWidth: 40, height: Math.max(2, d.n / top * 170), background: i === days.length - 1 ? 'var(--color-accent)' : 'var(--color-border-emphasized)', borderRadius: '4px 4px 0 0'}} />
          <Text type="supporting" color="secondary" hasTabularNumbers>{d.date.slice(5).replace('-', '/')}</Text>
        </VStack></Tooltip></StackItem>
      ))}
    </HStack>
  );
}

/* ---------------------------------------------------------------- 전체 문의 */
const EMPTY = {q: '', status: '', assignee: '', priority: '', type: '', date_from: '', date_to: '', page: 1};
let kept = EMPTY;
export function Issues({staff}) {
  const [f, setF] = useState(kept);
  const [q, setQ] = useState(kept.q);
  const change = x => { kept = {...f, page: 1, ...x}; setF(kept); };
  const qs = new URLSearchParams(f).toString();
  const {data: d, error, reload} = useApi('/api/console/issues?' + qs);
  const narrow = useMediaQuery('(max-width: 800px)');
  const pick = (k, label, options) => <Selector label={label} isLabelHidden width={narrow ? 'calc(50% - 4px)' : 150} value={f[k] || 'all'} onChange={v => change({[k]: v === 'all' ? '' : v})} options={[{value: 'all', label: `${label} 전체`}, ...options]} />;
  if (!d) return <Loading error={error} onRetry={reload} />;
  const active = Object.entries(f).some(([k, v]) => k !== 'page' && v);
  return (
    <Page title="전체 문의" note={`${d.total.toLocaleString()}건`} end={<Button label="CSV로 내려받기" href={'/api/console/issues.csv?' + qs} />}>
      <VStack gap={4}>
        <HStack gap={2} wrap="wrap" vAlign="center">
          <TextInput label="검색" isLabelHidden type="search" startIcon="search" hasClear placeholder="문의 내용, 고객 이름, 접수번호" value={q} onChange={v => { setQ(v); if (!v) change({q: ''}); }} onEnter={() => change({q})} width={narrow ? '100%' : 300} />
          <Button label="검색" onClick={() => change({q})} />
          {pick('status', '상태', ['대기', '처리중', '처리완료'])}
          {pick('assignee', '담당자', ['AI', ...staff.map(s => s.name)])}
          {pick('priority', '우선순위', ['긴급', '높음', '보통'])}
          {pick('type', '유형', d.types)}
          <DateInput label="접수 시작일" isLabelHidden placeholder="시작일" hasClear width={narrow ? 'calc(50% - 4px)' : 170} format="system_date" value={f.date_from || undefined} onChange={v => change({date_from: v || ''})} />
          <DateInput label="접수 종료일" isLabelHidden placeholder="종료일" hasClear width={narrow ? 'calc(50% - 4px)' : 170} format="system_date" value={f.date_to || undefined} onChange={v => change({date_to: v || ''})} />
          {active && <Button variant="ghost" label="조건 지우기" onClick={() => { setQ(''); change(EMPTY); }} />}
        </HStack>
        <Issues_ rows={d.rows} />
        {d.total > d.size && <HStack hAlign="center"><Pagination label="문의 목록 페이지" page={f.page} totalItems={d.total} pageSize={d.size} onChange={page => change({page})} /></HStack>}
      </VStack>
    </Page>
  );
}

const SENDER = {customer: '고객', ai: 'AI', system: '안내'};
export function Issue({arg: id, me, staff}) {
  const {data: d, error, reload} = useApi('/api/console/issues/' + id);
  const act = useAct();
  const [tab, setTab] = useState('talk');
  const [to, setTo] = useState(null);
  if (!d) return <Loading error={error} onRetry={reload} />;
  const i = d.issue, owner = to ?? (staff.some(s => s.name === i.assignee) ? i.assignee : null);
  return (
    <Page title={i.type_title || '문의'} note={`${i.issue_id} · ${i.customer_name} (${i.customer_id})`} end={<HStack gap={2}><Button variant="ghost" label="목록" href="#issues" /><Button label="고객과 채팅" href={'#chat/' + i.customer_id} /></HStack>}>
      <Grid columns={{minWidth: 300, max: 2}} gap={8}>
        <VStack gap={5}>
          <VStack gap={1}><Text type="supporting" color="secondary">고객 문의</Text><Prose size="lg">{i.title}</Prose></VStack>
          {d.requests.map(r => (
            <VStack key={r.request_id} gap={3} as="section">
              <HStack gap={2} vAlign="center" wrap="wrap"><Heading level={2}>AI 판단</Heading><Token size="sm" label={r.inquiry_type} color="teal" /><Token size="sm" label={r.route} /></HStack>
              <Prose>{r.why}</Prose>
              {r.todo && <Prose><Text weight="semibold">사람이 할 일</Text> {r.todo}</Prose>}
              <Collapsible defaultIsOpen={false} trigger={<Text type="supporting">확인한 사실과 규칙 ({r.rule_id})</Text>}><Facts facts={r.facts} /></Collapsible>
            </VStack>
          ))}
        </VStack>
        <VStack gap={4}>
          <MetadataList>
            <MetadataListItem label="상태"><State v={i.status} /></MetadataListItem>
            <MetadataListItem label="우선순위"><Level v={i.priority} /></MetadataListItem>
            <MetadataListItem label="유형">{i.types.join(', ')}</MetadataListItem>
            <MetadataListItem label="접수">{i.created_at} · {i.channel}</MetadataListItem>
            <MetadataListItem label="경과">{i.elapsed}</MetadataListItem>
            <MetadataListItem label="담당자">{i.assignee}</MetadataListItem>
          </MetadataList>
          {i.status !== '처리완료' && <HStack gap={2} vAlign="end"><Selector label="담당자 바꾸기" placeholder="담당자 선택" value={owner} onChange={setTo} width={200} options={staff.map(s => ({value: s.name, label: `${s.name} (${s.role})`}))} />
            <Button label="변경" isDisabled={!owner || owner === i.assignee} onClick={async () => { if (await act(() => post(`/api/console/issues/${id}/assign`, {assignee: owner, me}), `${owner} 님에게 넘겼습니다`)) { setTo(null); reload(); } }} /></HStack>}
        </VStack>
      </Grid>
      <VStack gap={4}>
        <TabList value={tab} onChange={setTab} hasDivider><Tab value="talk" label={`대화 ${d.messages.length}`} /><Tab value="log" label={`처리 이력 ${d.history.length}`} /></TabList>
        <VStack gap={4} style={{maxWidth: 760}}>
          {tab === 'talk' ? d.messages.map(m => <VStack key={m.msg_id} gap={0.5}><HStack gap={2} vAlign="center"><Text weight="semibold">{SENDER[m.sender] || m.sender_name}</Text><Text type="supporting" color="secondary" hasTabularNumbers>{m.at.slice(5, 16)}</Text></HStack><Prose>{m.text}</Prose></VStack>)
            : d.history.map((e, n) => <VStack key={n} gap={0.5}><HStack gap={2} vAlign="center"><Text weight="semibold">{e.kind}</Text><Text type="supporting" color="secondary" hasTabularNumbers>{e.at.slice(0, 16)} · {e.who}</Text></HStack><Prose>{e.text}</Prose></VStack>)}
        </VStack>
      </VStack>
    </Page>
  );
}

/* ---------------------------------------------------------------- 넘긴 문의 검토 */
const OPTS = ['미검토', '매뉴얼 추가', '템플릿 추가', '규칙 추가', '그대로 사람이 처리'];
export function Review({me}) {
  const {data: d, error, reload} = useApi('/api/console/gaps');
  const [tab, setTab] = useState('todo');
  if (!d) return <Loading error={error} onRetry={reload} />;
  const stats = Object.entries(d.by_reason).sort((a, b) => b[1] - a[1]);
  const todo = d.rows.filter(g => g.review_status === '미검토'), done = d.rows.filter(g => g.review_status !== '미검토');
  const rows = tab === 'todo' ? todo : done;
  return (
    <Page title="넘긴 문의 검토" note="같은 이유가 반복되면 매뉴얼, 템플릿, 규칙에 추가할지 정합니다. 검토 담당은 윤서경 팀장입니다.">
      <Block title="넘긴 이유">
        {stats.length ? <VStack gap={2} style={{maxWidth: 640}}>{stats.map(([k, v]) => <BarRow key={k} label={k} value={v} max={stats[0][1]} text={`${v}건`} />)}</VStack> : <Note>검토할 문의가 없습니다.</Note>}
      </Block>
      <VStack gap={4}>
        <TabList value={tab} onChange={setTab} hasDivider><Tab value="todo" label={`검토할 문의 ${todo.length}`} /><Tab value="done" label={`검토 완료 ${done.length}`} /></TabList>
        {rows.length ? <VStack gap={5}>{rows.map((g, i) => <VStack key={g.gap_id} gap={5}>{i > 0 && <Divider />}<Gap g={g} me={me} onSaved={reload} /></VStack>)}</VStack> : <EmptyState title={tab === 'todo' ? '검토할 문의 없음' : '검토한 문의 없음'} isCompact />}
      </VStack>
    </Page>
  );
}
function Gap({g, me, onSaved}) {
  const [status, setStatus] = useState(g.review_status);
  const [note, setNote] = useState(g.review_note || '');
  const act = useAct();
  const narrow = useMediaQuery('(max-width: 800px)');
  const same = status === g.review_status && note === (g.review_note || '');
  return (
    <HStack gap={6} rowGap={3} wrap="wrap" vAlign="start">
      <StackItem size="fill" style={{minWidth: 260}}><VStack gap={1}>
        <HStack gap={2} vAlign="center" wrap="wrap"><Token size="sm" label={g.reason_code} /><Text type="supporting" color="secondary" hasTabularNumbers>{g.inquiry_type} · {g.created_at.slice(5, 16)} · <Link href={'#issue/' + g.ticket_id} type="inherit">{g.ticket_id}</Link></Text></HStack>
        <Prose weight="medium">{g.customer_text}</Prose>
        <Note>{g.human_resolution ? `담당자 답변: ${g.human_resolution}` : '아직 답변 전입니다.'}</Note>
      </VStack></StackItem>
      <VStack gap={2} style={{width: narrow ? '100%' : 340}}>
        <Selector label="검토 결과" isLabelHidden options={OPTS} value={status} onChange={setStatus} width="100%" />
        <HStack gap={2}><StackItem size="fill"><TextInput label="메모" isLabelHidden placeholder="메모 (선택)" value={note} onChange={setNote} width="100%" /></StackItem>
          <Button label="저장" isDisabled={same} onClick={async () => { if (await act(() => post(`/api/console/gaps/${g.gap_id}`, {me, status, note}), '검토 결과를 저장했습니다')) onSaved(); }} /></HStack>
      </VStack>
    </HStack>
  );
}

/* ---------------------------------------------------------------- 설정 */
export function Settings() {
  const {data: d, error, reload} = useApi('/api/console/settings');
  const [tab, setTab] = useState('switch');
  const [version, setVersion] = useState(0);
  const act = useAct();
  if (!d) return <Loading error={error} onRetry={reload} />;
  const set = async (key, on) => { if (await act(() => post('/api/console/settings', {key, value: on ? 'on' : 'off'}), '다음 문의부터 적용됩니다')) { await reload(); setVersion(version + 1); } };
  const doc = (rows, id, title, sub, body) => <VStack gap={5} style={{maxWidth: '76ch'}}>{rows.map(r => <VStack key={r[id]} gap={0.5}><HStack gap={2} vAlign="center" wrap="wrap"><Text weight="semibold">{title(r)}</Text><Text type="supporting" color="secondary">{sub(r)}</Text></HStack><Prose>{r[body]}</Prose></VStack>)}</VStack>;
  return (
    <Page title="설정">
      <VStack gap={6}>
        <TabList value={tab} onChange={setTab} hasDivider><Tab value="switch" label="운영 방침" /><Tab value="urgency" label="긴급도 규칙" /><Tab value="manual" label={`매뉴얼 ${d.manual.length}`} /><Tab value="template" label={`답변 템플릿 ${d.templates.length}`} /></TabList>
        {tab === 'switch' && <VStack gap={5} style={{maxWidth: 640}}>
          <Note>바꾼 설정은 다음 문의부터 적용됩니다.</Note>
          {d.settings.map(s => s.key === 'marketplace_mode'
            ? <VStack key={s.key} gap={0.5}><Text weight="medium">오픈마켓 주문 처리</Text><Note>지금은 안내만 합니다. 연동은 2차 범위라 아직 고를 수 없습니다.</Note></VStack>
            : <Switch key={s.key} label={s.note.replace(/할지$/, '하기')} value={s.value === 'on'} onChange={v => set(s.key, v)} labelSpacing="spread" labelPosition="start" width="100%" />)}
        </VStack>}
        {tab === 'urgency' && <><Table data={d.urgency} idKey="rule_id" columns={[
          {key: 'level', header: '등급', width: pixel(90), renderCell: u => <Level v={u.level} />},
          {key: 'condition', header: '조건', width: proportional(1, {minWidth: 240})},
          {key: 'target_minutes', header: '목표 시간', width: pixel(110), renderCell: u => u.target_minutes >= 60 ? `${u.target_minutes / 60}시간` : `${u.target_minutes}분`}]} />
          <Note>규칙에 없는 급한 사정(안전 문제, 기한이 있는 사정)은 1차 범위에서 잡지 못합니다.</Note></>}
        {tab === 'manual' && doc(d.manual, 'section_id', r => r.title, r => `${r.doc_kind} · ${r.section_id}`, 'body')}
        {tab === 'template' && doc(d.templates, 'template_id', r => `${r.inquiry_type}, ${r.situation}`, r => `${r.template_id} · ${r.version}판`, 'body')}
      </VStack>
    </Page>
  );
}
