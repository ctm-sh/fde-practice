import {useCallback, useEffect, useState} from 'react';
import {AppShell} from '@astryxdesign/core/AppShell';
import {SideNav, SideNavHeading, SideNavItem, SideNavSection} from '@astryxdesign/core/SideNav';
import {Badge} from '@astryxdesign/core/Badge';
import {Selector} from '@astryxdesign/core/Selector';
import {VStack} from '@astryxdesign/core/VStack';
import {Text} from '@astryxdesign/core/Text';
import {BriefcaseIcon, ChatBubbleLeftRightIcon, QueueListIcon, ChartBarIcon, MagnifyingGlassCircleIcon, Cog6ToothIcon, BuildingStorefrontIcon, MapIcon, HomeIcon} from '@heroicons/react/24/outline';
import {harugyeolTheme} from '../themes/harugyeol/harugyeol.js';
import '../themes/harugyeol/harugyeol.css';
import {mount, Note, useHash} from '../shared/ui.jsx';
import {api, DEMO, LINKS, Mark, useDemoToast} from './common.jsx';
import {Loading} from './parts.jsx';
import {Work} from './work.jsx';
import {Chats} from './chats.jsx';
import {Dashboard, Issue, Issues, Review, Settings} from './manage.jsx';

const VIEWS = {work: Work, chat: Chats, issues: Issues, issue: Issue, dashboard: Dashboard, review: Review, settings: Settings};

function App() {
  useDemoToast();
  const [hash, arg] = useHash('work').split('/');
  const view = VIEWS[hash] ? hash : 'work', View = VIEWS[view];
  const [me, setMe] = useState(() => localStorage.getItem('me') || '배민지');
  const [staff, setStaff] = useState(null);
  const [error, setError] = useState('');
  const [count, setCount] = useState({chat: 0, work: 0});
  const [version, setVersion] = useState(0);
  const load = () => api('/api/console/staff').then(list => { setStaff(list); setError(''); if (!list.some(s => s.name === me)) setMe(list[0].name); }).catch(e => setError(e.message));
  useEffect(() => { load(); window.route = () => setVersion(v => v + 1); }, []);
  const badges = useCallback(() => Promise.all([api('/api/console/chats'), api(`/api/console/work?me=${encodeURIComponent(me)}&scope=mine`)])
    .then(([c, w]) => setCount({chat: c.filter(x => x.waiting).length, work: w.length})).catch(() => {}), [me]);
  useEffect(() => { badges(); const t = setInterval(badges, 10000); return () => clearInterval(t); }, [badges]);
  const item = (id, label, icon, n) => <SideNavItem label={label} icon={icon} href={'#' + id} isSelected={view === id || (id === 'issues' && view === 'issue')} endContent={n ? <Badge label={n} /> : null} />;

  return (
    <AppShell variant="section" contentPadding={0} sideNav={
      <SideNav
        header={<SideNavHeading heading="하루결" subheading="고객 상담 콘솔" icon={<Mark />} />}
        topContent={staff && <Selector label="지금 일하는 사람" value={me} width="100%" onChange={v => { localStorage.setItem('me', v); setMe(v); }} options={staff.map(s => ({value: s.name, label: `${s.name} · ${s.role}`}))} />}
        footer={<VStack gap={1} padding={2}>{DEMO
          ? <><Text type="supporting" weight="semibold">정적 데모</Text><Note>{DEMO.built_at.slice(0, 10)} 기록이라 눌러도 저장되지 않습니다. 모든 데이터는 가상입니다.</Note></>
          : <Note>가상 고객사 실습입니다. 고객, 주문, 문의는 모두 합성 데이터입니다.</Note>}</VStack>}>
        <SideNavSection title="업무">
          {item('work', '내 업무', BriefcaseIcon, count.work)}
          {item('chat', '상담 채팅', ChatBubbleLeftRightIcon, count.chat)}
          {item('issues', '전체 문의', QueueListIcon)}
        </SideNavSection>
        <SideNavSection title="관리">
          {item('dashboard', '현황', ChartBarIcon)}
          {item('review', '넘긴 문의 검토', MagnifyingGlassCircleIcon)}
          {item('settings', '설정', Cog6ToothIcon)}
        </SideNavSection>
        <SideNavSection title="다른 화면">
          <SideNavItem label="고객 사이트" icon={BuildingStorefrontIcon} href={LINKS.shop} />
          {LINKS.architecture && <SideNavItem label="구성도" icon={MapIcon} href={LINKS.architecture} />}
          {LINKS.home && <SideNavItem label="실습 목록" icon={HomeIcon} href={LINKS.home} />}
        </SideNavSection>
      </SideNav>
    }>
      {staff ? <View key={`${view}/${view === 'issue' ? arg : ''}/${me}/${version}`} arg={arg} me={me} staff={staff} role={staff.find(s => s.name === me)?.role} onChanged={badges} /> : <Loading error={error} onRetry={load} />}
    </AppShell>
  );
}
mount(harugyeolTheme, App);
