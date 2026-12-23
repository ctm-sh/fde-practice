import {HStack} from '@astryxdesign/core/HStack';
import {VStack} from '@astryxdesign/core/VStack';
import {Grid} from '@astryxdesign/core/Grid';
import {Divider} from '@astryxdesign/core/Divider';
import {Text} from '@astryxdesign/core/Text';
import {Heading} from '@astryxdesign/core/Heading';
import {Button} from '@astryxdesign/core/Button';
import {Link} from '@astryxdesign/core/Link';
import {lowellTheme} from './themes/lowell/lowell.js';
import './themes/lowell/lowell.css';
import {mount, Prose} from './shared/ui.jsx';

/* 고객이 말한 요청과 현장에서 찾은 문제를 나란히 보여 준다. 그림은 실제 화면에서 글씨가 읽히는 부분만 잘랐다 */
const WORKS = [
  {title: '하루결', field: '소형 가전 쇼핑몰의 고객 상담',
    ask: '“취소·반품 문의는 전부 자동으로 처리되게 해 주세요.”',
    found: '사고는 업무량보다 기준이 없는 곳에서 나고 있었습니다. 그래서 판단은 코드가 하고, 기준 밖의 문의는 담당자가 같은 채팅창에서 이어받습니다.',
    links: [['고객 사이트', '02-harugyeol-cs-agent/demo/index.html'], ['직원 콘솔', '02-harugyeol-cs-agent/demo/console.html'], ['구성도', '02-harugyeol-cs-agent/design/agent-architecture.html']],
    img: '02-harugyeol-cs-agent/docs/images/home-chat', alt: '배송을 묻는 고객에게 챗봇이 현재 위치와 송장번호를 답한 대화', w: 416, h: 400},
  {title: '로웰 스튜디오', field: '일본에 진출한 의류 쇼핑몰의 일본어 상담',
    ask: '“일본어 문의가 너무 많고 번역하느라 답장이 느리다.”',
    found: '번역은 1~2분이면 끝났습니다. 답장은 한 사람에게 몰린 검수를 기다리느라 늦었습니다. 그래서 오류 없이 처리한 기록이 쌓인 유형부터 검수를 줄입니다.',
    links: [['상담 콘솔', '01-jp-apparel-cs/app/index.html'], ['설계도', '01-jp-apparel-cs/showcase.html']],
    img: '01-jp-apparel-cs/docs/images/home-draft', alt: '현지 배송 번호를 안내하는 일본어 답장 초안', w: 486, h: 390},
];

function Work({w}) {
  return (
    <Grid as="section" columns={{minWidth: 320, max: 2}} gap={10} align="start">
      <VStack gap={6}>
        <VStack gap={1}>
          <Heading level={2} type="display-3">{w.title}</Heading>
          <Text color="secondary">{w.field}</Text>
        </VStack>
        <VStack gap={3}>
          <Prose size="lg" weight="medium">{w.ask}</Prose>
          <Prose color="secondary">{w.found}</Prose>
        </VStack>
        <HStack gap={5} rowGap={3} vAlign="center" wrap="wrap">
          {w.links.map(([label, href], i) => i ? <Link key={href} href={href}>{label}</Link> : <Button key={href} label={label} href={href} />)}
        </HStack>
      </VStack>
      <picture>
        <source srcSet={w.img + '-dark.png'} media="(prefers-color-scheme: dark)" />
        <img src={w.img + '.png'} alt={w.alt} width={w.w} height={w.h} style={{display: 'block', width: '100%', maxWidth: 440, height: 'auto', marginInlineStart: 'auto', borderRadius: 'var(--radius-container)', border: '1px solid var(--color-border)'}} />
      </picture>
    </Grid>
  );
}

const App = () => (
  <VStack as="main" gap={10} style={{maxWidth: 960, marginInline: 'auto', paddingInline: 'var(--spacing-5)', paddingBlock: 64}}>
    <HStack hAlign="between" vAlign="end" gap={6} rowGap={3} wrap="wrap">
      <VStack gap={2}>
        <Heading level={1} type="display-2">FDE 실습</Heading>
        <Prose size="lg" color="secondary">가상 고객사 두 곳의 상담 업무를 조사하고 도구로 만들었습니다.</Prose>
      </VStack>
      <Link href="https://github.com/ctm-sh/fde-practice">GitHub 저장소</Link>
    </HStack>
    {WORKS.map(w => <VStack key={w.title} gap={10}><Divider /><Work w={w} /></VStack>)}
    <Divider />
    <Prose type="supporting" color="secondary" style={{maxWidth: '68ch'}}>고객사, 인물, 주문, 수치는 모두 가상입니다. 온라인 데모에서는 AI가 동작하지 않습니다. 하루결 챗봇의 답은 실제 실행 때 기록한 것이고, 로웰의 답장 초안은 규칙으로 만든 템플릿입니다.</Prose>
  </VStack>
);
mount(lowellTheme, App);
