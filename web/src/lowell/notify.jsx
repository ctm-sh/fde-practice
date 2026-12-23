import {useState} from 'react';
import {Layout, LayoutContent} from '@astryxdesign/core/Layout';
import {Grid} from '@astryxdesign/core/Grid';
import {HStack} from '@astryxdesign/core/HStack';
import {VStack} from '@astryxdesign/core/VStack';
import {Heading} from '@astryxdesign/core/Heading';
import {Text} from '@astryxdesign/core/Text';
import {Button} from '@astryxdesign/core/Button';
import {Link} from '@astryxdesign/core/Link';
import {Switch} from '@astryxdesign/core/Switch';
import {StatusDot} from '@astryxdesign/core/StatusDot';
import {Section} from '@astryxdesign/core/Section';
import {Dialog, DialogHeader} from '@astryxdesign/core/Dialog';
import {Table, pixel, proportional} from '@astryxdesign/core/Table';
import {useToast} from '@astryxdesign/core/Toast';
import {Block, Note, Prose, Stat} from '../shared/ui.jsx';
import * as L from './logic.js';

const Status = ({variant, children}) => <HStack gap={1.5} vAlign="center"><StatusDot variant={variant} label={children} /><Text>{children}</Text></HStack>;

export function Notify() {
  const {state} = L;
  const toast = useToast();
  const [preview, setPreview] = useState(null);   // {title, body, note}
  const pending = L.notifyPending();
  const auto = pending.filter(([, o]) => !L.isManual(o));
  const ready = Object.values(L.ORDERS).filter(o => o.local && o.status === 'local').length;
  const rank = {local: 0, customs: 1, intl: 2, hold: 3, delivered: 4};
  const rows = Object.entries(L.ORDERS).filter(([, o]) => o.status !== 'notshipped')
    .sort(([a, x], [b, y]) => rank[x.status] - rank[y.status] || !!state.notified[a] - !!state.notified[b]).map(([no, o]) => ({no, ...o}));
  const save = () => { L.persist(); L.bump(); };
  const send = no => { state.notified[no] = 'auto'; save(); toast({body: '알림을 보냈습니다 (시뮬레이션)'}); };
  const copy = async no => {
    const ok = await L.copyText(L.notifyText(no, L.ORDERS[no]));
    if (ok) { state.notified[no] = 'manual'; save(); toast({body: '문구를 복사했습니다. 라쿠텐 메시지 창에 붙여 넣으세요'}); }
    else { setPreview({title: no, body: L.notifyText(no, L.ORDERS[no])}); toast({body: '복사가 막혀 있습니다. 미리보기에서 직접 선택해 복사하세요'}); }
  };
  const sendAll = () => { auto.forEach(([no]) => { state.notified[no] = 'auto'; }); save(); toast({body: `${auto.length}건을 보냈습니다 (시뮬레이션)` + (pending.length > auto.length ? `. 라쿠텐 ${pending.length - auto.length}건은 문구를 복사해 보내세요` : '')}); };

  return (
    <Layout contentWidth={1080} content={
      <LayoutContent padding={6}>
        <VStack gap={8}>
          <VStack gap={1}>
            <Heading level={1}>배송 알림</Heading>
            <Note style={{maxWidth: '64ch'}}>일본 택배 번호가 나오면 고객에게 먼저 알립니다. 배송 문의의 52%가 이 번호를 몰라서 온 문의였습니다.</Note>
          </VStack>
          <Grid columns={{minWidth: 200, max: 3}} gap={6}>
            <Stat label="보낼 알림" value={`${pending.length}건`} note={pending.length ? `자동 ${auto.length}건, 문구 복사 ${pending.length - auto.length}건` : '모두 보냄'} />
            <Stat label="보낸 알림" value={`${ready - pending.length} / ${ready}`} note="일본 국내 배송 중인 주문" />
            <Stat label="배송 문의 예상" value="주 약 89건" note="목표 95건 이하" />
          </Grid>
          <Block title="배송 중인 주문" end={<Button label={auto.length ? `자동 알림 ${auto.length}건 모두 보내기` : '보낼 자동 알림 없음'} variant="primary" isDisabled={!auto.length} onClick={sendAll} />}>
            <Switch label="라쿠텐 메시지 API 연결" description={state.rakutenApi ? '라쿠텐 주문도 자동으로 보냅니다.' : '연결 전이라 라쿠텐 주문은 문구를 복사해서 보냅니다.'} value={state.rakutenApi} onChange={v => { state.rakutenApi = v; save(); }} />
            <Table data={rows} idKey="no" hasHover columns={[
              {key: 'no', header: '주문', width: proportional(1.2, {minWidth: 130}), renderCell: o => <VStack gap={0}><Text weight="medium" hasTabularNumbers>{o.no}</Text><Text type="supporting" color="secondary" lang="ja">{o.customer}</Text></VStack>},
              {key: 'channel', header: '채널', width: pixel(90)},
              {key: 'status', header: '배송 상태', width: proportional(1, {minWidth: 130}), renderCell: o => <Status variant={o.status === 'hold' ? 'warning' : o.status === 'local' ? 'accent' : 'neutral'}>{L.STATUS_KO[o.status]}</Status>},
              {key: 'local', header: '일본 택배 번호', width: proportional(1.3, {minWidth: 170}), renderCell: o => o.local ? <VStack gap={0}><Text hasTabularNumbers>{o.local}</Text><Text type="supporting" color="secondary" lang="ja">{o.carrier}</Text></VStack> : <Text color="secondary">아직 없음</Text>},
              {key: 'act', header: '알림', width: pixel(230), renderCell: o => {
                if (o.status === 'delivered') return <Text color="secondary">배송 완료</Text>;
                if (!o.local) return <Text color="secondary">통관 후 발송</Text>;
                const sent = state.notified[o.no];
                return <HStack gap={2} vAlign="center">
                  {sent ? <Status variant="success">{sent === 'manual' ? '복사해서 보냄' : '보냄'}</Status> : L.isManual(o) ? <Button size="sm" label="문구 복사" onClick={() => copy(o.no)} /> : <Button size="sm" label="보내기" onClick={() => send(o.no)} />}
                  <Button size="sm" variant="ghost" label="미리보기" onClick={() => setPreview({title: o.no, body: L.notifyText(o.no, o)})} />
                </HStack>;
              }},
            ]} />
          </Block>
          <Block title="특송사 답변" note="통관이 끝난 건은 바로 알리고, 서류나 세금이 필요한 건은 사토 님이 확인한 뒤 보냅니다.">
            <Table data={L.CARRIER_REPLIES} idKey="id" columns={[
              {key: 'order', header: '주문', width: proportional(1, {minWidth: 130}), renderCell: r => <VStack gap={0}><Text weight="medium">{r.order}</Text><Text type="supporting" color="secondary" lang="ja">{L.ORDERS[r.order].customer}</Text></VStack>},
              {key: 'at', header: '받은 시각', width: pixel(120)},
              {key: 'kind', header: '내용', width: proportional(1.4, {minWidth: 190}), renderCell: r => <Status variant={r.kind === 'cleared' ? 'success' : 'warning'}>{L.REPLY_KIND[r.kind].ko}</Status>},
              {key: 'act', header: '고객에게 알리기', width: pixel(250), renderCell: r => {
                const need = r.kind !== 'cleared' && state.role !== 'sato';
                return <HStack gap={2} vAlign="center">
                  {state.replied[r.id] ? <Status variant="success">보냄</Status> : <Button size="sm" label={r.kind === 'cleared' ? '보내기' : '확인하고 보내기'} isDisabled={need} tooltip={need ? '사토 유키 님으로 바꾸면 보낼 수 있습니다' : undefined} onClick={() => { state.replied[r.id] = true; save(); toast({body: '고객에게 알렸습니다 (시뮬레이션)'}); }} />}
                  <Button size="sm" variant="ghost" label="미리보기" onClick={() => setPreview({title: `${r.order} · ${L.REPLY_KIND[r.kind].ko}`, body: L.replyText(r)})} />
                </HStack>;
              }},
            ]} />
          </Block>
        </VStack>
        <Dialog isOpen={!!preview} onOpenChange={o => !o && setPreview(null)} width={620} padding={4}>
          {preview && <VStack gap={3}><DialogHeader title={preview.title} subtitle="고객이 받는 문구" onOpenChange={() => setPreview(null)} /><Prose lang="ja">{preview.body}</Prose></VStack>}
        </Dialog>
      </LayoutContent>
    } />
  );
}
