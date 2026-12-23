import {useEffect} from 'react';
import {useToast} from '@astryxdesign/core/Toast';
import {HStack} from '@astryxdesign/core/HStack';
import {Text} from '@astryxdesign/core/Text';
import {Section} from '@astryxdesign/core/Section';
import {StackItem} from '@astryxdesign/core/Stack';
import {Heading} from '@astryxdesign/core/Heading';

export async function api(path, opt) {
  const r = await fetch(path, opt);
  if (!r.ok) throw new Error((await r.text()) || '서버 오류 ' + r.status);
  return r.json();
}
export const post = (path, body) => api(path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});

/* 서버로 열면 / 와 /console, 정적 데모로 열면 같은 폴더의 파일 */
export const DEMO = window.DEMO;
export const LINKS = DEMO
  ? {shop: 'index.html', console: 'console.html', architecture: '../design/agent-architecture.html', home: '../../index.html', repo: 'https://github.com/ctm-sh/fde-practice'}
  : {shop: '/', console: '/console'};

/* 데모 어댑터가 보내는 안내(저장되지 않음 등)를 토스트로 보여 준다 */
export function useDemoToast() {
  const toast = useToast();
  useEffect(() => {
    const f = e => toast({body: e.detail});
    window.addEventListener('demo-toast', f);
    return () => window.removeEventListener('demo-toast', f);
  }, [toast]);
}

export const Mark = ({size = 28}) => (
  <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
    <path d="M24 5C12.4 5 3 12.8 3 22.4c0 5.6 3.2 10.500 8.200 13.700L9.500 43l8.300-4.200c2 .4 4.100.7 6.200.7 11.600 0 21-7.700 21-17.200S35.600 5 24 5z" fill="var(--color-accent)" />
    <path d="M13 24c3.500-4.500 7.500-4.500 11 0s7.500 4.500 11 0" fill="none" stroke="var(--color-on-accent)" strokeWidth="3.500" strokeLinecap="round" />
  </svg>
);
export const Brand = ({children = '하루결', level}) => (
  <HStack gap={2} vAlign="center"><Mark />{level ? <Heading level={level}>{children}</Heading> : <Text size="lg" weight="bold">{children}</Text>}</HStack>
);

/* 정적 데모 안내 한 줄 */
export const DemoNote = ({text, links}) => (
  <Section variant="muted" paddingBlock={2} paddingInline={4}>
    <HStack gap={3} rowGap={1} vAlign="center" wrap="wrap">
      <StackItem size="fill" style={{minWidth: 240}}><Text type="supporting"><Text type="inherit" weight="semibold">정적 데모</Text> {text}</Text></StackItem>
      <HStack gap={4}>{links}</HStack>
    </HStack>
  </Section>
);
