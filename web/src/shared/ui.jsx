import {useEffect, useState} from 'react';
import {createRoot} from 'react-dom/client';
import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import {Theme} from '@astryxdesign/core/theme';
import {InternationalizationProvider} from '@astryxdesign/core/i18n';
import koKR from '@astryxdesign/core/locales/ko-KR.generated.js';
import {VStack} from '@astryxdesign/core/VStack';
import {HStack} from '@astryxdesign/core/HStack';
import {StackItem} from '@astryxdesign/core/Stack';
import {Text} from '@astryxdesign/core/Text';
import {Heading} from '@astryxdesign/core/Heading';
import {Link} from '@astryxdesign/core/Link';
import {AppShell} from '@astryxdesign/core/AppShell';
import {TopNav} from '@astryxdesign/core/TopNav';
import {ProgressBar} from '@astryxdesign/core/ProgressBar';

export function mount(theme, App) {
  createRoot(document.getElementById('root')).render(
    <InternationalizationProvider locale="ko-KR" messages={{'ko-KR': koKR}}>
      <Theme theme={theme}><App /></Theme>
    </InternationalizationProvider>,
  );
}

/* 줄바꿈을 살려 보여 주는 본문. 일본어는 lang="ja" 로 넘긴다 */
export const Prose = ({children, lang, ...rest}) => (
  <Text as="p" display="block" lang={lang} style={{whiteSpace: 'pre-wrap', wordBreak: lang === 'ja' ? 'normal' : 'keep-all', overflowWrap: 'anywhere'}} {...rest}>{children}</Text>
);
export const Note = props => <Prose type="supporting" color="secondary" {...props} />;

/* 화면 안의 한 구역: 제목, 설명, 오른쪽 동작 */
export function Block({title, note, end, level = 2, children, gap = 3}) {
  return (
    <VStack gap={gap} as="section">
      <HStack gap={3} hAlign="between" vAlign="end" wrap="wrap">
        <VStack gap={0.5} style={{maxWidth: '72ch'}}>
          <Heading level={level}>{title}</Heading>
          {note && <Note>{note}</Note>}
        </VStack>
        {end}
      </HStack>
      {children}
    </VStack>
  );
}

export function Stat({label, value, note, size = '2xl'}) {
  return (
    <VStack gap={0.5}>
      <Text type="supporting" color="secondary">{label}</Text>
      <Text size={size} weight="semibold" hasTabularNumbers>{value}</Text>
      {note && <Note>{note}</Note>}
    </VStack>
  );
}

/* 이름 · 막대 · 값을 한 줄로. 막대는 비교용이라 회색으로 둔다 */
export function BarRow({label, value, max, text, labelWidth = 128, textWidth = 84}) {
  return (
    <HStack gap={3} vAlign="center">
      <Text style={{width: labelWidth, flexShrink: 0}}>{label}</Text>
      <StackItem size="fill"><ProgressBar label={label} isLabelHidden value={value} max={max} variant="neutral" style={{opacity: 0.45}} /></StackItem>
      <Text type="supporting" color="secondary" hasTabularNumbers style={{minWidth: textWidth, textAlign: 'end'}}>{text}</Text>
    </HStack>
  );
}

export function useHash(fallback) {
  const read = () => decodeURIComponent(location.hash.slice(1)) || fallback;
  const [hash, set] = useState(read);
  useEffect(() => { const f = () => set(read()); window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); }, []);
  return hash;
}

/* 설계도에서 누가 무엇을 하는지 한 줄씩 적는다. 항목: [맡는 쪽, 할 일] */
export const Steps = ({steps}) => (
  <VStack as="ol" gap={1.5} style={{listStyle: 'none', padding: 0, margin: 0}}>
    {steps.map(([who, what], i) => <HStack as="li" key={i} gap={3}><Text color="secondary" style={{width: 48, flexShrink: 0}}>{who}</Text><Text>{what}</Text></HStack>)}
  </VStack>
);
/* 순서가 있는 처리 단계. 항목: [맡는 쪽, 이름, 설명, 갈라지는 경우] */
export const Flow = ({steps}) => (
  <VStack as="ol" gap={0} style={{listStyle: 'none', padding: 0, margin: 0}}>
    {steps.map(([who, name, text, branch], i) => (
      <HStack as="li" key={name} gap={4} vAlign="stretch">
        <VStack hAlign="center" gap={0} style={{width: 28, flexShrink: 0}}>
          <Text weight="semibold" hasTabularNumbers style={{width: 28, height: 28, lineHeight: '28px', textAlign: 'center', borderRadius: 'var(--radius-full)', background: 'var(--color-background-muted)'}}>{i + 1}</Text>
          {i < steps.length - 1 && <StackItem size="fill" style={{width: 2, background: 'var(--color-border)'}} />}
        </VStack>
        <VStack gap={1} style={{paddingBlockEnd: 'var(--spacing-5)', flex: 1, minWidth: 0}}>
          <Text size="lg" weight="semibold">{name} <Text type="supporting" color="secondary" style={{marginInlineStart: 'var(--spacing-1)'}}>{who}</Text></Text>
          <Prose color="secondary">{text}</Prose>
          {branch && <Prose type="supporting">{branch}</Prose>}
        </VStack>
      </HStack>
    ))}
  </VStack>
);
/* 읽는 화면의 틀: 위쪽 막대와 가운데 정렬한 본문 */
export function DocPage({brand, links, children}) {
  return (
    <AppShell variant="section" contentPadding={0} height="auto" topNav={<TopNav heading={brand} endContent={<HStack gap={4}>{links.map(([label, href]) => <Link key={href} href={href}>{label}</Link>)}</HStack>} />}>
      <VStack gap={10} style={{maxWidth: 1040, marginInline: 'auto', paddingInline: 'var(--spacing-4)', paddingBlock: 'var(--spacing-10)'}}>{children}</VStack>
    </AppShell>
  );
}
