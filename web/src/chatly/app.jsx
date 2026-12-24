import {useEffect, useMemo, useState} from 'react';
import {AppShell} from '@astryxdesign/core/AppShell';
import {SideNav, SideNavHeading, SideNavItem, SideNavSection} from '@astryxdesign/core/SideNav';
import {VStack} from '@astryxdesign/core/VStack';
import {Text} from '@astryxdesign/core/Text';
import {ChartBarIcon, LightBulbIcon, BoltIcon, CalculatorIcon} from '@heroicons/react/24/outline';
import {chatlyTheme} from '../themes/chatly/chatly.js';
import '../themes/chatly/chatly.css';
import {mount, Note} from '../shared/ui.jsx';
import {DIMS, valuesOf, filterRows, dateOf, DAYS, ROWS, num} from './logic.js';
import {Dashboard} from './dashboard.jsx';
import {Hypotheses, Events, Metrics} from './design.jsx';

const VIEWS = {dashboard: ['대시보드', ChartBarIcon, Dashboard], hypotheses: ['원인 가설', LightBulbIcon, Hypotheses], events: ['이벤트 사전', BoltIcon, Events], metrics: ['지표 사전', CalculatorIcon, Metrics]};

/* 주소에 화면과 필터를 함께 남겨 링크로 공유할 수 있게 한다: #dashboard?device=phone */
function parse() {
  const [path, query = ''] = location.hash.slice(1).split('?'), [view, item] = path.split('/'), q = new URLSearchParams(query), filters = {};
  if (['30', '60'].includes(q.get('period'))) filters.period = q.get('period');
  for (const d in DIMS) if (valuesOf(d).includes(q.get(d))) filters[d] = q.get(d);
  return {view: VIEWS[view] ? view : 'dashboard', item: item ? decodeURIComponent(item) : null, filters};
}
const link = (view, filters = {}, item) => { const q = new URLSearchParams(filters).toString(); return `#${view}${item ? '/' + encodeURIComponent(item) : ''}${q ? '?' + q : ''}`; };

function App() {
  const [route, setRoute] = useState(parse);
  useEffect(() => { const f = () => setRoute(parse()); window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); }, []);
  const {view, item, filters} = route, View = VIEWS[view][2];
  useEffect(() => { document.title = `${VIEWS[view][0]} · Chatly Analytics`; window.scrollTo(0, 0); }, [view]);
  const rows = useMemo(() => filterRows(filters), [JSON.stringify(filters)]);
  const setFilters = next => { const clean = Object.fromEntries(Object.entries(next).filter(([, v]) => v)); history.replaceState(null, '', link(view, clean, item)); setRoute(parse()); };
  const href = (v, i) => link(v, filters, i);
  return (
    <AppShell variant="section" sideNav={
      <SideNav header={<SideNavHeading heading="Chatly Analytics" subheading="신규 유저 리텐션" />}
        footer={<VStack gap={1} padding={2}><Text type="supporting" weight="semibold">데모 데이터</Text><Note>가상 유저 {num(ROWS.length)}명, {dateOf(0)}부터 {dateOf(DAYS - 1)}까지 가입. 실제 서비스의 수치가 아닙니다.</Note></VStack>}>
        <SideNavSection title="분석">{['dashboard', 'hypotheses'].map(v => <SideNavItem key={v} label={VIEWS[v][0]} icon={VIEWS[v][1]} href={href(v)} isSelected={view === v} />)}</SideNavSection>
        <SideNavSection title="설계">{['events', 'metrics'].map(v => <SideNavItem key={v} label={VIEWS[v][0]} icon={VIEWS[v][1]} href={href(v)} isSelected={view === v} />)}</SideNavSection>
      </SideNav>
    }>
      <VStack gap={8} style={{maxWidth: 1200, marginInline: 'auto', paddingInline: 'var(--spacing-5)', paddingBlock: 'var(--spacing-6)'}}>
        <View rows={rows} filters={filters} setFilters={setFilters} href={href} item={item} />
      </VStack>
    </AppShell>
  );
}
mount(chatlyTheme, App);
