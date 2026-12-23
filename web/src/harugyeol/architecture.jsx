import {HStack} from '@astryxdesign/core/HStack';
import {VStack} from '@astryxdesign/core/VStack';
import {Grid} from '@astryxdesign/core/Grid';
import {Text} from '@astryxdesign/core/Text';
import {Heading} from '@astryxdesign/core/Heading';
import {Divider} from '@astryxdesign/core/Divider';
import {Table, pixel, proportional} from '@astryxdesign/core/Table';
import {useMediaQuery} from '@astryxdesign/core/hooks';
import {harugyeolTheme} from '../themes/harugyeol/harugyeol.js';
import '../themes/harugyeol/harugyeol.css';
import {mount, Block, DocPage, Flow, Note, Prose} from '../shared/ui.jsx';
import {Brand} from './common.jsx';

const FLOW = [
  ['고객', '고객 문의', '채팅, 상담톡, 게시판으로 들어옵니다.'],
  ['코드', '안전망', '법 조문, 욕설, 개인정보처럼 AI가 답하면 안 되는 말을 키워드 규칙으로 찾습니다.', '걸리면 바로 사람에게 넘깁니다.'],
  ['AI', '분류', '문의 유형과 요청을 정해진 형식으로 뽑습니다.'],
  ['코드', '조회', '주문 정보와 매뉴얼을 찾습니다.'],
  ['코드', '결정', '규칙과 운영 방침 스위치로 처리 방식을 정합니다. AI는 이 결정에 관여하지 않습니다.', '규칙 밖이면 바로 사람에게, 확인이 필요하면 초안과 함께 넘깁니다.'],
  ['AI', '문장 작성', '템플릿과 조회한 사실만으로 답을 씁니다.'],
  ['코드', '검사', '금액, 날짜, 금지 표현을 사실과 대조합니다.', '걸리면 보내지 않고 사람에게 넘깁니다.'],
  ['코드', '전송과 저장', '통과한 답을 보내고 주문, 택배, 물류센터, 환불 가짜 API에 기록합니다.'],
];
const HAND = [['바로 넘김', '안전망에 걸렸을 때'], ['넘김 또는 초안', '규칙이 사람의 판단을 요구할 때'], ['검사에 걸림', 'AI가 쓴 문장이 사실과 다를 때'], ['승인 후 전송', '담당자가 초안을 확인하고 보낼 때']];
const ROWS = [
  ['배송 조회·지연', '주문 상태, 송장, 택배 조회', '조회값이 있으면 안내합니다. 도착일은 약속하지 않습니다.', 'AI 처리', '조회 실패하면 CS'],
  ['사용법·제품 문의', '매뉴얼의 해당 절', '매뉴얼에 있으면 안내합니다.', 'AI 처리', '매뉴얼에 없으면 CS'],
  ['취소·주문 변경', '주문 상태, 물류센터 작업 상태', '피킹 전이면 바로 처리합니다. 포장 뒤에는 출고 보류를 요청합니다.', 'AI 처리 (조건부)', '보류 실패하면 CS'],
  ['반품 (단순 변심)', '수령일, 수령인, 예외 기준', '기준 안이면 접수 방법과 반려 조건을 알립니다.', 'AI 초안 + 확인', 'CS, 예외는 팀장'],
  ['불량·파손·오배송', '주문 내역, 매뉴얼 사용법', '사용법을 안내한 뒤 접수를 안내합니다. 책임은 정하지 않습니다.', 'AI 초안 + 확인', '불량은 오 대리, 파손은 CS'],
  ['교환', '재고 조회', '재고는 조회값만 말합니다. 입고일은 추측하지 않습니다.', 'AI 초안 + 확인', 'CS'],
  ['결제·환불 금액', '환불 계산 API', '계산값이 있으면 옮기고, 없으면 금액을 말하지 않습니다.', 'AI 초안 + 확인', 'CS, 규칙 밖은 팀장'],
  ['AS·수리', '구매일, 보증 기간', '증상을 듣고 사용법을 안내한 뒤 접수까지 합니다.', '넘김', '오 대리'],
  ['오픈마켓 주문', '주문번호 형식으로 채널 식별', '플랫폼에서 신청하도록 안내합니다. 연동은 2차 범위입니다.', 'AI 처리 (안내만)', '해당 없음'],
  ['안전망·기타', '키워드 규칙', '법 조문, 욕설, 개인정보, 유형 없음은 바로 넘깁니다.', '넘김', 'CS'],
].map(([t, look, rule, way, who]) => ({t, look, rule, way, who}));

function App() {
  const narrow = useMediaQuery('(max-width: 800px)');
  return (
    <DocPage brand={<Brand />} links={[['고객 사이트', '../demo/index.html'], ['직원 콘솔', '../demo/console.html'], ['실습 목록', '../../index.html']].slice(narrow ? 1 : 0)}>
      <VStack gap={3} style={{maxWidth: 720}}>
        <Heading level={1} type="display-2">하루결 에이전트 구성도</Heading>
        <Prose size="lg" color="secondary">문의 한 건을 처리하는 순서입니다. 처리 방식은 코드가 정하고, AI는 분류와 문장 작성에만 씁니다.</Prose>
        <Note>LangGraph, Claude Sonnet 5.5, SQLite, FastAPI로 만들었습니다. 하루결은 가상의 소형 가전 쇼핑몰입니다.</Note>
      </VStack>
      <Grid columns={{minWidth: 320, max: 2}} gap={8}>
        <Block title="처리 순서"><Flow steps={FLOW} /></Block>
        <Block title="사람에게 넘기는 경우">
          <VStack gap={4}>{HAND.map(([a, b]) => <VStack key={a} gap={0.5}><Text weight="semibold">{a}</Text><Prose color="secondary">{b}</Prose></VStack>)}</VStack>
        </Block>
      </Grid>
      <Block title="유형별 처리 기준">
        {narrow ? <VStack gap={5}>{ROWS.map((r, i) => <VStack key={r.t} gap={5}>{i > 0 && <Divider />}<VStack gap={1.5}><Text weight="semibold">{r.t}</Text><Prose>{r.rule}</Prose><Note>결과: {r.way}</Note><Note>조회: {r.look}</Note><Note>사람: {r.who}</Note></VStack></VStack>)}</VStack>
          : <Table data={ROWS} idKey="t" textOverflow="wrap" columns={[
            {key: 't', header: '유형', width: pixel(150), renderCell: r => <Text weight="semibold">{r.t}</Text>},
            {key: 'look', header: '조회', width: proportional(1), renderCell: r => <Prose>{r.look}</Prose>},
            {key: 'rule', header: '결정 규칙', width: proportional(1.6), renderCell: r => <Prose>{r.rule}</Prose>},
            {key: 'way', header: '결과', width: pixel(150), renderCell: r => <Prose>{r.way}</Prose>},
            {key: 'who', header: '사람에게 넘길 때', width: proportional(0.9), renderCell: r => <Prose>{r.who}</Prose>}]} />}
      </Block>
    </DocPage>
  );
}
mount(harugyeolTheme, App);
