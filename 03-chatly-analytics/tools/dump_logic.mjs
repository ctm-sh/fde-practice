/* 화면이 쓰는 계산 결과를 JSON 으로 내보낸다. verify.py 가 읽는다 */
import * as L from '../../web/src/chatly/logic.js';
const cases = JSON.parse(process.argv[2]);
console.log(JSON.stringify(cases.map(f => {
  const r = L.filterRows(f);
  return {n: r.length, funnel: L.funnel(r).map(s => [s.n, s.d7]), weekly: L.weekly(r).map(w => [w.n, w.d1, w.d7]),
    messages: L.byMessages(r).map(b => [b.n, b.d7]), segments: L.segments(r).map(s => s.n),
    groups: Object.fromEntries(Object.keys(L.DIMS).map(d => [d, Object.fromEntries(L.breakdown(r, d).map(g => [g.id, [g.n, g.d7]]))])),
    tests: L.HYPOTHESES.map(h => { const t = L.test(h, r); return {groups: t.groups.map(g => [g.n, g.k]), p: t.p}; }),
    metrics: Object.fromEntries(L.METRICS.filter(m => L.CALC[m.name].fn).map(m => [m.name, L.CALC[m.name].fn(r)]))};
})));
