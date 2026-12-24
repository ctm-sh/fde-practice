import {useEffect, useRef, useState} from 'react';
import {VStack} from '@astryxdesign/core/VStack';
import {HStack} from '@astryxdesign/core/HStack';
import {Text} from '@astryxdesign/core/Text';
import {pct, num, short} from './logic.js';

/* 두 색은 밝은 화면과 어두운 화면 모두에서 색각 이상 구분 검사를 통과한 조합이다 */
export const SERIES = {d7: '#2a78d6', d1: '#eb6834'};

/* 가로 막대 한 줄 짜리 비율. 값은 항상 옆에 글자로 함께 둔다 */
export function Bar({value, max = 1, tone = SERIES.d7, height = 10}) {
  return (
    <svg width="100%" height={height} aria-hidden="true" style={{display: 'block'}}>
      <rect width="100%" height={height} rx="3" fill="var(--color-background-muted)" />
      {value > 0 && <rect width={`${Math.min(100, value / max * 100)}%`} height={height} rx="3" fill={tone} />}
    </svg>
  );
}

function useWidth() {
  const ref = useRef(null), [w, set] = useState(640);
  useEffect(() => { const o = new ResizeObserver(([e]) => set(Math.max(260, e.contentRect.width))); o.observe(ref.current); return () => o.disconnect(); }, []);
  return [ref, w];
}

export function WeeklyChart({data}) {
  const [ref, W] = useWidth(), [at, setAt] = useState(null);
  const H = 240, L = 40, R = 76, T = 12, B = 28, iw = W - L - R, ih = H - T - B;
  const x = i => L + iw * i / Math.max(1, data.length - 1), y = v => T + ih * (1 - v);
  const path = k => data.reduce((s, d, i) => d[k] == null ? s : s + `${!s || data[i - 1]?.[k] == null ? 'M' : 'L'}${x(i)},${y(d[k])}`, '');
  const last = k => { for (let i = data.length - 1; i >= 0; i--) if (data[i][k] != null) return i; return -1; };
  const every = Math.ceil(data.length / Math.max(2, Math.floor(iw / 56)));
  const move = e => { const b = e.currentTarget.getBoundingClientRect(); setAt(Math.max(0, Math.min(data.length - 1, Math.round((e.clientX - b.left - L) / iw * (data.length - 1))))); };
  const key = e => { const d = {ArrowRight: 1, ArrowLeft: -1}[e.key]; if (d) { e.preventDefault(); setAt(i => Math.max(0, Math.min(data.length - 1, (i ?? (d > 0 ? -1 : data.length)) + d))); } };
  const ends = ['d1', 'd7'].map(k => { const e = last(k); return e < 0 ? null : y(data[e][k]); });
  const push = ends[0] != null && ends[1] != null ? Math.max(0, 18 - Math.abs(ends[0] - ends[1])) / 2 * (ends[0] <= ends[1] ? 1 : -1) : 0; // 끝 라벨이 겹치지 않게 벌린다
  const p = at == null ? null : data[at];
  return (
    <VStack gap={2} ref={ref}>
      <HStack gap={4} rowGap={1} wrap="wrap" style={{minHeight: 22}} aria-live="polite">
        {p ? <Text type="supporting" hasTabularNumbers>{short(p.from)}~{short(p.to)} 가입 {num(p.n)}명 · D1 {pct(p.d1)} · D7 {pct(p.d7)}</Text>
          : <Text type="supporting" color="secondary">그래프에 마우스를 올리면 주별 값이 나옵니다.</Text>}
      </HStack>
      <svg width={W} height={H} role="img" tabIndex={0} aria-label={`가입 주별 D1, D7 리텐션. 좌우 화살표로 주를 옮깁니다.`} onPointerMove={move} onPointerLeave={() => setAt(null)} onKeyDown={key} onBlur={() => setAt(null)} style={{display: 'block', maxWidth: '100%', touchAction: 'pan-y'}}>
        {[0, 0.25, 0.5, 0.75, 1].map(v => <g key={v}><line x1={L} x2={L + iw} y1={y(v)} y2={y(v)} stroke="var(--color-border)" /><text x={L - 8} y={y(v) + 4} textAnchor="end" fontSize="12" fill="var(--color-text-secondary)">{v * 100}%</text></g>)}
        {data.map((d, i) => i % every === 0 && <text key={i} x={x(i)} y={H - 8} textAnchor="middle" fontSize="12" fill="var(--color-text-secondary)">{short(d.from)}</text>)}
        {p && <line x1={x(at)} x2={x(at)} y1={T} y2={T + ih} stroke="var(--color-text-secondary)" />}
        {['d1', 'd7'].map(k => {
          const e = last(k);
          return e < 0 ? null : <g key={k}>
            <path d={path(k)} fill="none" stroke={SERIES[k]} strokeWidth="2" strokeLinejoin="round" />
            <circle cx={x(e)} cy={y(data[e][k])} r="4" fill={SERIES[k]} />
            {p && p[k] != null && <circle cx={x(at)} cy={y(p[k])} r="5" fill={SERIES[k]} stroke="var(--color-background-surface)" strokeWidth="2" />}
            <text x={x(e) + 10} y={y(data[e][k]) + 4 + (k === 'd1' ? -push : push)} fontSize="13" fontWeight="600" fill="var(--color-text-primary)">{k.toUpperCase()} {pct(data[e][k])}</text>
          </g>;
        })}
      </svg>
    </VStack>
  );
}

/* 이름, 막대, 값, 인원을 한 줄로 */
export function BarList({rows, max = 1}) {
  return (
    <VStack gap={3} as="ul" style={{listStyle: 'none', padding: 0, margin: 0}}>
      {rows.map(r => (
        <VStack as="li" key={r.label} gap={1}>
          <HStack hAlign="between" gap={3}>
            <Text>{r.label} <Text type="supporting" color="secondary" hasTabularNumbers>{num(r.n)}명</Text></Text>
            <Text weight="semibold" hasTabularNumbers>{r.text}</Text>
          </HStack>
          <Bar value={r.value || 0} max={max} />
        </VStack>
      ))}
    </VStack>
  );
}
