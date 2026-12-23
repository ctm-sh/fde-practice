/* 상품 그림. 사진 대신 테마 색으로 그린 단순한 도형이라 밝은 화면과 어두운 화면에서 모두 보인다 */
const LINE = {fill: 'none', stroke: 'var(--color-text-primary)', strokeWidth: 2.5, strokeLinecap: 'round', strokeLinejoin: 'round'};
const BODY = {...LINE, fill: 'var(--color-background-card)'};
const TINT = {...LINE, fill: 'var(--color-accent-muted)'};
const DOT = {fill: 'var(--color-accent)'};

const ART = {
  '전기포트 1.0L': <><path {...LINE} d="M79 48c15-2 18 6 17 18s-6 20-17 20" /><path {...BODY} d="M40 40h38l6 54H34z" /><path {...TINT} d="M36.500 70h45l2.500 24H34z" /><path {...BODY} d="M40 46l-12-6 11 18" /><path {...LINE} d="M42 40c2-8 32-8 34 0M59 33v-5" /><path {...BODY} d="M30 94h58v6H30z" /><circle {...DOT} cx="78" cy="97" r="1.800" /></>,
  '미니 블렌더': <><path {...BODY} d="M44 36h32l-4 40H48z" /><path {...TINT} d="M46 54h28l-2 22H48z" /><path {...BODY} d="M42 28h36v8H42zM46 76h28l6 24H40z" /><path {...LINE} d="M55 68l10 5M65 68l-10 5" /><circle {...DOT} cx="60" cy="89" r="4" /></>,
  '에어프라이어 3.5L': <><path {...BODY} d="M30 46c0-12 10-18 30-18s30 6 30 18v44c0 6-4 10-10 10H40c-6 0-10-4-10-10z" /><path {...TINT} d="M30 62h60v28c0 6-4 10-10 10H40c-6 0-10-4-10-10z" /><path {...BODY} d="M48 70h24v9H48z" /><circle {...LINE} cx="60" cy="46" r="8" /><path {...LINE} d="M60 46l4-4" /></>,
  '1인용 밥솥': <><path {...BODY} d="M30 60h60v24c0 9-7 16-16 16H46c-9 0-16-7-16-16z" /><path {...TINT} d="M30 60c0-16 12-24 30-24s30 8 30 24z" /><path {...LINE} d="M54 36c0-7 12-7 12 0M30 60h60" /><path {...BODY} d="M48 72h24v14H48z" /><circle {...DOT} cx="55" cy="79" r="2.200" /><path {...LINE} d="M62 79h5" /></>,
  '무선 핸디 청소기': <><path {...BODY} d="M22 72l34-22 10 16-34 20c-8 3-16-8-10-14z" /><path {...TINT} d="M56 50l16-10c8-4 18 10 10 16l-16 10z" /><path {...LINE} d="M80 42c12 0 18 10 16 22l-8 26M72 60l8 30M78 90h12" /><circle {...DOT} cx="73" cy="53" r="3" /></>,
};
export const PRODUCTS = [
  {name: '전기포트 1.0L', price: 39000},
  {name: '미니 블렌더', price: 29000},
  {name: '에어프라이어 3.5L', price: 89000},
  {name: '1인용 밥솥', price: 59000},
  {name: '무선 핸디 청소기', price: 79000},
];
export const ProductArt = ({name, size = '100%'}) => (
  <svg viewBox="16 18 88 88" width={size} height={size} role="img" aria-label={name}>{ART[name] || ART['전기포트 1.0L']}</svg>
);
