import {useState} from 'react';
import {HStack} from '@astryxdesign/core/HStack';
import {VStack} from '@astryxdesign/core/VStack';
import {Grid} from '@astryxdesign/core/Grid';
import {Card} from '@astryxdesign/core/Card';
import {Text} from '@astryxdesign/core/Text';
import {Heading} from '@astryxdesign/core/Heading';
import {Button} from '@astryxdesign/core/Button';
import {Token} from '@astryxdesign/core/Token';
import {Selector} from '@astryxdesign/core/Selector';
import {List, ListItem} from '@astryxdesign/core/List';
import {ProgressBar} from '@astryxdesign/core/ProgressBar';
import {useMediaQuery} from '@astryxdesign/core/hooks';
import {lowellTheme} from '../themes/lowell/lowell.js';
import '../themes/lowell/lowell.css';
import {mount, Block, DocPage, Flow, Note, Prose, Stat, Steps} from '../shared/ui.jsx';

/* 문의 유형: chain 은 [맡는 쪽, 할 일] */
const TYPES = [
  {g: '배송', t: '현지 번호 모름', q: '追跡番号を入力しても「該当なし」', mode: '알림으로 없애기', chain: [['코드', '현지 번호 알림'], ['AI', '초안'], ['코드', '검사'], ['코드', '자동 발송']], why: '절반 이상이 번호를 안내받지 못해 생긴 운영 문제였습니다.', k: '배송 문의 / 주', v: '196 → 90건'},
  {g: '배송', t: '도착 문의', q: 'いつ頃届きますか？', mode: '자동 발송', chain: [['코드', '예정일 계산'], ['AI', '초안'], ['코드', '검사'], ['코드', '자동 발송']], why: '예정일은 코드가 계산하고, 틀려도 피해가 작습니다.', k: '첫 응답, 재문의율', v: '0.2시간, 4%'},
  {g: '배송', t: '실제 지연', q: '「税関で保留」と表示されています', mode: '사람 확인', chain: [['AI', '초안'], ['사람', '도윤'], ['사람', '사토'], ['코드', '특송사 회신 연결']], why: "지킬 수 없는 '오늘 중 연락'과 끊긴 후속 연락이 재문의를 만들었습니다.", k: '재문의 (2주)', v: '14 → 1건', exp: true},
  {g: '배송', t: '배송지 변경', q: '届け先の住所を変更したいです', mode: '사람 확인', chain: [['코드', '출고 전후 확인'], ['AI', '초안'], ['사람', '도윤 처리']], why: '실제 변경은 시스템 권한이라 사람이 합니다.', k: '출고 전 판단', v: '코드가 결정'},
  {g: '주문', t: '교환', q: 'Lサイズに交換したいです', mode: '사람 확인', chain: [['코드', '재고 조회'], ['AI', '초안'], ['사람', '도윤'], ['사람', '사토']], why: '매뉴얼에 교환이 없어 AI가 반품 안내를 하고 있었습니다.', k: '재문의 (2주)', v: '15 → 2건', exp: true},
  {g: '주문', t: '반품·환불', q: '返品したいです。どこに送れば？', mode: '사람 확인', chain: [['코드', '정책 표 기한'], ['코드', '오사카 주소'], ['AI', '초안'], ['사람', '도윤']], why: '매뉴얼의 옛 한국 주소 때문에 국제 반송이 생겼습니다.', k: '반품 비용 / 월', v: '182만 원 줄어듦'},
  {g: '주문', t: '결제', q: 'コンビニ払いの期限は？', mode: '사람 확인', chain: [['코드', '정책 표 기한'], ['AI', '초안'], ['사람', '도윤']], why: '매뉴얼은 5일, 계산 코드는 3일로 어긋나 있었습니다.', k: '정보 오류 (2주)', v: '1 → 0건'},
  {g: '주문', t: '취소', q: 'キャンセルできますか？', mode: '사람 확인', chain: [['코드', '출고 여부'], ['AI', '초안'], ['사람', '도윤'], ['사람', '사토']], why: '취소 처리는 되돌리기 어려워 사람이 확인합니다.', k: '배송지 변경과 겹치면', v: '충돌로 보고 사토에게'},
  {g: '상담', t: '사이즈·소재', q: 'SとMどちらがいいですか？', mode: '사람 확인', chain: [['코드', '실측·재고'], ['AI', '초안 + 目安'], ['사람', '도윤'], ['사람', '사토']], why: '문서는 있었는데 담당 결정이 빠져 사토 님에게만 쌓였습니다.', k: '첫 응답', v: '18 → 2.5시간'},
  {g: '상담', t: '관세·소비세', q: '消費税を請求されました', mode: '사람 전담', chain: [['코드', '금액 기준 판단'], ['AI', '참고 자료'], ['사람', '사토 작성']], why: '돈이 걸린 항의라 사과와 설명을 사람이 합니다.', k: '기준 금액', v: '16,000円 (코드)'},
  {g: '상담', t: '불량·오배송', q: 'ボタンが取れていました', mode: '사람 전담', chain: [['코드', '주문 조회'], ['사람', '사토 작성']], why: '사진 확인과 보상 판단이 필요합니다.', k: 'AI 역할', v: '자료 정리만'},
  {g: '상담', t: '미분류', q: 'ポイントはいつ付きますか？', mode: '사람 확인', chain: [['AI', '분류 실패'], ['사람', '도윤 분류'], ['AI', '초안']], why: "예전에는 '도착 문의'로 떨어져 자동 발송될 수 있었습니다.", k: '분류 기록', v: '평가셋으로 축적'},
];
const FLOW = [
  ['고객', '문의 접수', '메일, LINE, 라쿠텐에서 일본어로 들어옵니다.'],
  ['AI', '분류', '한 문의에 담긴 요청을 모두 찾고 확신도를 매깁니다. 키워드 규칙으로 한 번 더 분류해 비교합니다.', '확실하지 않으면 초안을 만들지 않고 도윤 님이 유형을 고릅니다.'],
  ['코드', '조회', '주문, 배송, 재고, 기한을 요청별로 조회합니다.'],
  ['AI', '초안 작성', '조회한 사실과 매뉴얼에 있는 내용만으로 답장 한 통을 씁니다.'],
  ['코드', '검사', '형식, 근거, 요청마다 답했는지를 확인합니다.'],
  ['코드', '발송 방식 결정', '요청이 여러 개면 가장 엄격한 방식을 따릅니다.'],
  ['코드', '기록', '초안과 보낸 답장을 비교해 남깁니다. 기준을 넘은 유형은 검수를 줄입니다.'],
];
const WAYS = [
  ['자동 발송', '3단계 유형. 보낸 뒤 20%만 표본으로 확인합니다.'],
  ['도윤 확인', '2단계 유형. 번호, 날짜 같은 사실만 확인합니다.'],
  ['도윤 확인 후 사토 검수', '1단계 유형, 민감한 문의, 요청끼리 충돌하는 문의.'],
  ['사토 작성', '관세와 불량은 사람이 처음부터 씁니다.'],
];
const RESULTS = [
  ['첫 응답 시간', 19, 4.8, '시간', 19], ['사이즈 문의 첫 응답', 18, 2.5, '시간', 18], ['배송 문의 / 주', 196, 90, '건', 196],
  ['48시간 안 재문의 / 주', 60, 28, '건', 60], ['사토 검수 / 주', 17, 5, '시간', 17], ['라쿠텐 평점 (높을수록 좋음)', 3.6, 4.1, '점', 5],
];

function TypeGuide() {
  const [at, setAt] = useState(0);
  const narrow = useMediaQuery('(max-width: 760px)');
  const x = TYPES[at];
  const detail = (
    <Card padding={5}><VStack gap={5}>
      <VStack gap={2}>
        <HStack gap={2} vAlign="center" wrap="wrap"><Heading level={3}>{x.t}</Heading><Token label={x.mode} color={x.mode === '자동 발송' || x.mode === '알림으로 없애기' ? 'green' : 'orange'} /></HStack>
        <Prose lang="ja" size="lg">{x.q}</Prose>
      </VStack>
      <VStack gap={2}><Text type="supporting" color="secondary">처리 순서</Text><Steps steps={x.chain} /></VStack>
      <VStack gap={1}><Text type="supporting" color="secondary">이렇게 나눈 이유</Text><Prose>{x.why}</Prose></VStack>
      <VStack gap={1}><Text type="supporting" color="secondary">{x.k}{x.exp ? ' · 조치 후 기대' : ''}</Text><Text size="xl" weight="semibold" hasTabularNumbers>{x.v}</Text></VStack>
    </VStack></Card>
  );
  if (narrow) return <VStack gap={3}><Selector label="문의 유형" value={String(at)} onChange={v => setAt(+v)} width="100%" options={['배송', '주문', '상담'].map(g => ({type: 'section', title: g, options: TYPES.map((t, i) => ({value: String(i), label: t.t, g: t.g})).filter(o => o.g === g).map(({value, label}) => ({value, label}))}))} />{detail}</VStack>;
  return (
    <HStack gap={6} vAlign="start">
      <VStack gap={3} style={{width: 230, flexShrink: 0}}>{['배송', '주문', '상담'].map(g => (
        <List key={g} density="compact" header={<Text type="supporting" color="secondary" weight="semibold">{g}</Text>}>{TYPES.map((t, i) => t.g === g && <ListItem key={t.t} label={t.t} isSelected={i === at} onClick={() => setAt(i)} />)}</List>
      ))}</VStack>
      <VStack style={{flex: 1, minWidth: 0}}>{detail}</VStack>
    </HStack>
  );
}

function App() {
  return (
    <DocPage brand={<Text size="lg" weight="bold">LOWELL STUDIO</Text>} links={[['CS 콘솔', 'app/index.html'], ['실습 목록', '../index.html']]}>
      <VStack gap={6}>
        <VStack gap={3} style={{maxWidth: 720}}>
          <Heading level={1} type="display-2">로웰 상담 설계도</Heading>
          <Prose size="lg" color="secondary">일본에 진출한 의류 쇼핑몰의 고객 문의를 코드, AI, 사람이 어떻게 나눠 처리하는지 정리했습니다.</Prose>
          <HStack gap={2} wrap="wrap"><Button variant="primary" size="lg" label="콘솔에서 직접 처리해 보기" href="app/index.html" /></HStack>
        </VStack>
        <Grid columns={{minWidth: 150, max: 3}} gap={6}>
          <Stat label="첫 응답 시간" value="19 → 4.8시간" />
          <Stat label="배송 문의 / 주" value="196 → 90건" />
          <Stat label="48시간 안 재문의 / 주" value="60 → 28건" />
          <Stat label="반품 비용 절감 / 월" value="182만 원" />
          <Stat label="순효과 / 월" value="58만 원" />
          <Stat label="사토 님 업무 / 주" value="21시간 줄어듦" />
        </Grid>
        <Note>고객사와 인물, 모든 수치는 실습용 가상 데이터입니다.</Note>
      </VStack>

      <Block title="문의 유형별로 보기"><TypeGuide /></Block>

      <Block title="처리 순서">
        <Grid columns={{minWidth: 320, max: 2}} gap={8}>
          <Flow steps={FLOW} />
          <VStack gap={4}>
            <Heading level={3}>발송 방식</Heading>
            {WAYS.map(([t, d]) => <VStack key={t} gap={0.5}><Text weight="semibold">{t}</Text><Prose color="secondary">{d}</Prose></VStack>)}
          </VStack>
        </Grid>
      </Block>

      <Block title="요청이 여러 개일 때">
        <Card padding={5}><VStack gap={4}>
          <Prose lang="ja" size="lg">Sサイズに交換したいです。あと、いつ届きますか？</Prose>
          <Steps steps={[['AI', '교환과 도착 문의, 두 요청으로 분류'], ['코드', '교환은 재고 S 3점과 기한 7일, 도착 문의는 예정일 11/27~29 조회'], ['AI', '두 답을 초안 한 통으로 작성'], ['사람', '사토 검수']]} />
          <Note>둘 중 교환이 더 엄격해서 답장 전체가 사토 님 검수를 거칩니다.</Note>
        </VStack></Card>
      </Block>

      <Block title="먼저 보내는 알림">
        <Grid columns={{minWidth: 320, max: 2}} gap={8}>
          <VStack gap={3}><Heading level={3}>일본 택배 번호 알림</Heading>
            <Prose>통관이 끝나 현지 번호가 나오면 메일과 LINE으로 자동 발송합니다.</Prose>
            <Prose color="secondary">라쿠텐은 메시지 API를 연결하기 전까지 도윤 님이 문구를 복사해 보냅니다.</Prose></VStack>
          <VStack gap={3}><Heading level={3}>특송사 회신</Heading>
            <Prose>통관 완료 회신은 고객에게 자동으로 알립니다. 서류나 관세가 걸린 회신은 AI가 초안을 쓰고 사토 님이 확인합니다.</Prose>
            <Prose color="secondary">회신은 1~2영업일 걸립니다.</Prose></VStack>
        </Grid>
      </Block>

      <Block title="검수 단계">
        <Grid columns={{minWidth: 220, max: 3}} gap={6}>
          {[['1단계', '사토 님이 전부 검수', '수정률 3% 이하를 2주 유지하면 2단계로 올라갑니다.'], ['2단계', '표본만 검수', '연속 300건 동안 정보 오류가 없으면 3단계로 올라갑니다.'], ['3단계', '자동 발송', '보낸 뒤 20%를 확인합니다. 정보 오류가 나오면 1단계로 돌아갑니다.']].map(([a, b, c]) => (
            <VStack key={a} gap={1}><Text type="supporting" color="secondary">{a}</Text><Text size="lg" weight="semibold">{b}</Text><Prose color="secondary">{c}</Prose></VStack>
          ))}
        </Grid>
      </Block>

      <Block title="정책 숫자 관리">
        <VStack gap={2} style={{maxWidth: '72ch'}}><Prose>매뉴얼 문장, 기한 계산, AI 초안의 근거, 평가셋이 모두 정책 표 하나를 읽습니다. 새 정책 문서가 오면 AI가 수정안을 만들고, 도윤 님이 확인한 뒤 표에 반영합니다.</Prose>
          <Prose color="secondary">예전에는 결제 기한이 매뉴얼은 5일, 코드는 3일이라 틀린 안내가 한 번 나갔습니다.</Prose></VStack>
      </Block>

      <Block title="8주 뒤 결과" note="회색은 오픈 전, 파란색은 오픈 8주 차입니다.">
        <Grid columns={{minWidth: 320, max: 2}} gap={6}>
          {RESULTS.map(([l, b, a, u, m]) => (
            <VStack key={l} gap={1}>
              <HStack hAlign="between" gap={2}><Text>{l}</Text><Text weight="semibold" hasTabularNumbers>{b} → {a}{u}</Text></HStack>
              <ProgressBar label={`${l} 오픈 전`} isLabelHidden value={b} max={m} variant="neutral" style={{opacity: 0.45}} /><ProgressBar label={`${l} 8주 차`} isLabelHidden value={a} max={m} />
            </VStack>
          ))}
        </Grid>
        <Grid columns={{minWidth: 240, max: 3}} gap={6} style={{marginBlockStart: 'var(--spacing-4)'}}>
          <Stat label="현금 절감" value="월 58만 원" note="반품 182만 원에서 운영비 124만 원을 뺀 값입니다. 개발비 600만 원은 약 10개월에 회수합니다." />
          <Stat label="사토 님 시간" value="주 21시간" note="사람을 줄이지 않았으니 금액으로 더하지 않았습니다." />
          <Stat label="아직 재지 않은 효과" value="측정 계획" note="문의한 고객이 30일 안에 다시 사는 비율을 12주 차에 보고합니다." />
        </Grid>
      </Block>
    </DocPage>
  );
}
mount(lowellTheme, App);
