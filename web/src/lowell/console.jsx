import {useEffect, useState, useSyncExternalStore} from 'react';
import {AppShell} from '@astryxdesign/core/AppShell';
import {SideNav, SideNavHeading, SideNavItem, SideNavSection} from '@astryxdesign/core/SideNav';
import {VStack} from '@astryxdesign/core/VStack';
import {Text} from '@astryxdesign/core/Text';
import {Badge} from '@astryxdesign/core/Badge';
import {Selector} from '@astryxdesign/core/Selector';
import {Icon} from '@astryxdesign/core/Icon';
import {InboxIcon, TruckIcon, BookOpenIcon, ChartBarIcon, ClipboardDocumentCheckIcon, MapIcon, HomeIcon} from '@heroicons/react/24/outline';
import {lowellTheme} from '../themes/lowell/lowell.js';
import '../themes/lowell/lowell.css';
import {mount, useHash, Note} from '../shared/ui.jsx';
import * as L from './logic.js';
import {Inbox} from './inbox.jsx';
import {Notify} from './notify.jsx';
import {Manual, Quality, EvalSet} from './manage.jsx';

const VIEWS = {inbox: Inbox, notify: Notify, manual: Manual, quality: Quality, evalset: EvalSet};
const ROLE_TEXT = {doyun: '사실 확인', sato: '일본어 검수', manager: '현황 보기'};

function App() {
  useSyncExternalStore(L.subscribe, L.getVersion);
  const hash = useHash('inbox');
  const view = VIEWS[hash] ? hash : 'inbox';
  const View = VIEWS[view];
  useEffect(() => { L.initAi(); }, []);
  const all = L.allInquiries(); all.forEach(L.prepare);
  const count = n => n ? <Badge label={n} /> : null;
  const item = (id, label, icon, n) => <SideNavItem label={label} icon={icon} href={'#' + id} isSelected={view === id} endContent={count(n)} />;
  const setRole = role => { Object.assign(L.state, {role, filter: 'mine', selected: null}); L.persist(); L.bump(); };

  return (
    <AppShell variant="section" sideNav={
      <SideNav
        header={<SideNavHeading heading="LOWELL STUDIO" subheading="일본 고객 상담" />}
        topContent={
          <Selector label="지금 일하는 사람" value={L.state.role} onChange={setRole} width="100%"
            options={Object.entries(L.ROLES).map(([value, r]) => ({value, label: `${r.name} · ${ROLE_TEXT[value]}`}))} />
        }
        footer={
          <VStack gap={1} padding={2}>
            <Text type="supporting" weight="semibold">{L.state.ai ? 'Claude 연결됨' : '템플릿 모드'}</Text>
            <Note>{L.state.ai ? 'AI가 분류하고 초안을 씁니다.' : 'AI 없이 규칙으로 만든 초안입니다.'} 고객과 주문은 모두 가상이고, 2026-11-27 기준입니다.</Note>
          </VStack>
        }>
        <SideNavSection title="업무">
          {item('inbox', '문의 처리', InboxIcon, all.filter(L.isMine).length)}
          {item('notify', '배송 알림', TruckIcon, L.notifyPending().length)}
        </SideNavSection>
        <SideNavSection title="관리">
          {item('manual', '매뉴얼', BookOpenIcon, L.pendingDoc() ? 1 : 0)}
          {item('quality', '검수 기준', ChartBarIcon)}
          {item('evalset', '평가셋', ClipboardDocumentCheckIcon)}
        </SideNavSection>
        <SideNavSection title="다른 화면">
          <SideNavItem label="설계도" icon={MapIcon} href="../showcase.html" />
          <SideNavItem label="실습 목록" icon={HomeIcon} href="../../index.html" />
        </SideNavSection>
      </SideNav>
    }>
      <View key={view} />
    </AppShell>
  );
}
mount(lowellTheme, App);
