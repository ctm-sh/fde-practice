/* 지표 계산. 화면과 따로 두고 tools/verify.py 가 같은 값을 다시 계산해 비교한다 */
import U from './users.json' with {type: 'json'};
import T from './taxonomy.json' with {type: 'json'};

const arrow = s => s.replace(/\s*->\s*/g, ' → ');
export const EVENTS = T.events.map(e => ({...e, props: e.props.map(p => ({...p, use: arrow(p.use)}))}));
export const METRICS = T.metrics.map(m => ({...m, purpose: arrow(m.purpose)}));
export const DAYS = Math.max(...U.day) + 1;
const FLAGS = ['community_join', 'chatroom_join', 'message_send', 'reply_receive', 'emoji_react', 'notification_status', 'active_d1', 'active_d7'];
const COLS = ['member_count', 'message_send_count_d0', 'message_send_count_d7', 'emoji_react_count_d7', 'avg_response_time_sec', 'day'];
export const ROWS = Array.from({length: U.n}, (_, i) => {
  const r = {};
  for (const d in U.dims) r[d] = U[d][i] < 0 ? null : U.dims[d][U[d][i]];
  for (const f of FLAGS) r[f] = U[f][i] === '1';
  for (const c of COLS) r[c] = U[c][i];
  return r;
});

export const DIMS = {
  install_source: '설치 경로', join_method: '커뮤니티 유입', community_category: '커뮤니티 주제',
  signup_method: '가입 수단', device: '기기', country: '국가',
};
const NAMES = {
  app_store: 'App Store', google_play: 'Google Play', web: '웹', invite_link: '초대 링크', public_link: '공개 링크', recommendation: '추천', partner: '제휴',
  game: '게임', study: '스터디', hobby: '취미', creator: '크리에이터', career: '커리어', phone: '휴대폰', desktop: '데스크톱',
  google: 'Google', email: '이메일', apple: 'Apple', kakao: '카카오', KR: '한국', US: '미국', GB: '영국', JP: '일본', DE: '독일', Other: '기타',
};
export const nameOf = v => NAMES[v] || v;
export const valuesOf = d => U.dims[d];
export const MIN_N = 100; // 설계서의 최소 표본: 이보다 작은 그룹은 비율을 보여 주지 않는다

export const dateOf = day => { const [y, m, d] = U.start.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + day)).toISOString().slice(0, 10); };
export const short = day => { const [, m, d] = dateOf(day).split('-').map(Number); return `${m}/${d}`; };
export const pct = v => v == null ? '-' : (v * 100).toFixed(1) + '%';
export const num = v => v.toLocaleString('ko-KR');

export const filterRows = f => ROWS.filter(r => (!f.period || r.day >= DAYS - Number(f.period)) && Object.keys(DIMS).every(d => !f[d] || r[d] === f[d]));
export const share = (rows, key) => rows.length ? rows.reduce((s, r) => s + (r[key] ? 1 : 0), 0) / rows.length : null;
const sum = (rows, key) => rows.reduce((s, r) => s + r[key], 0);
const ratio = (a, b) => b ? a / b : null;

export const STEPS = [['가입 완료', null, 'SignUp_Complete'], ['커뮤니티 가입', 'community_join', 'Community_Join'], ['채팅방 참여', 'chatroom_join', 'ChatRoom_Join'], ['메시지 전송', 'message_send', 'Message_Send'], ['답장 수신', 'reply_receive', 'Reply_Receive']];
export function funnel(rows) {
  let prev = null;
  return STEPS.map(([label, key, event]) => {
    const at = key ? rows.filter(r => r[key]) : rows;
    const step = {label, event, n: at.length, ofAll: ratio(at.length, rows.length), ofPrev: prev == null ? null : ratio(at.length, prev), lost: prev == null ? 0 : prev - at.length, d7: share(at, 'active_d7')};
    prev = at.length;
    return step;
  });
}
export function weekly(rows) {
  const out = [];
  for (let w = 0; w * 7 < DAYS; w++) {
    const at = rows.filter(r => Math.floor(r.day / 7) === w);
    out.push({from: w * 7, to: Math.min(w * 7 + 6, DAYS - 1), n: at.length, d1: at.length < 20 ? null : share(at, 'active_d1'), d7: at.length < 20 ? null : share(at, 'active_d7')});
  }
  return out;
}
export const breakdown = (rows, dim) => valuesOf(dim).map(v => {
  const at = rows.filter(r => r[dim] === v), f = funnel(at);
  return {id: v, name: nameOf(v), n: at.length, small: at.length < MIN_N, join: f[1].ofPrev, room: f[2].ofPrev, message: f[3].ofPrev, reply: f[4].ofPrev, d7: f[0].d7};
}).filter(r => r.n).sort((a, b) => a.small - b.small || b.d7 - a.d7);
const BUCKETS = [['0건', 0, 0], ['1~5건', 1, 5], ['6~10건', 6, 10], ['11건 이상', 11, Infinity]];
export const byMessages = rows => BUCKETS.map(([label, a, b]) => { const at = rows.filter(r => r.message_send_count_d7 >= a && r.message_send_count_d7 <= b); return {label, n: at.length, d7: at.length < MIN_N ? null : share(at, 'active_d7')}; });
export const SEGMENTS = [['Signup Only', '가입만 함'], ['Joined but Inactive', '들어왔지만 말하지 않음'], ['Activated but Churned', '말했지만 떠남'], ['Retained', '남음'], ['High Engagement Retained', '활발하게 남음']];
export const segments = rows => SEGMENTS.map(([id, label]) => ({id, label, n: rows.filter(r => r.retention_segment === id).length}));

/* 여러 그룹의 비율이 같은지 보는 카이제곱 검정의 p 값 */
export function chiP(groups) {
  const N = groups.reduce((s, g) => s + g.n, 0), K = groups.reduce((s, g) => s + g.k, 0), p = K / N;
  if (groups.length < 2 || !p || p === 1) return null;
  const x = groups.reduce((s, g) => s + (g.k - g.n * p) ** 2 / (g.n * p * (1 - p)), 0);
  return gammaQ((groups.length - 1) / 2, x / 2);
}
function gammaQ(a, x) { // 위쪽 불완전 감마. a 가 1/2 의 배수일 때 점화식으로 정확히 구한다
  if (x <= 0) return 1;
  let q = a % 1 ? erfc(Math.sqrt(x)) : Math.exp(-x), s = a % 1 ? 0.5 : 1, term = a % 1 ? Math.sqrt(x / Math.PI) * 2 * Math.exp(-x) : x * Math.exp(-x);
  for (; s < a; s++) { q += term; term *= x / (s + 1); }
  return Math.min(1, q);
}
function erfc(z) { const t = 1 / (1 + z / 2); return t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277))))))))); }

const yes = (key, on, off) => [[on, r => r[key]], [off, r => !r[key]]];
const by = dim => valuesOf(dim).map(v => [nameOf(v), r => r[dim] === v]);
/* 포트폴리오에 적은 원인 가설 7개. overlap 은 원인과 결과를 같은 7일 안에서 잰 경우 */
export const HYPOTHESES = [
  {id: 'H1', title: '알림 기능 문제', ask: '알림을 켠 유저가 더 많이 남는가?', events: ['Notification_Toggle', 'App_Open'], groups: yes('notification_status', '알림 켬', '알림 끔'), overlap: '알림 상태를 가입 7일차에 기록해서, 떠난 뒤 꺼진 것인지 꺼져서 떠난 것인지 구분할 수 없습니다.', action: '발송 성공률과 기기별 알림 전달 상태를 점검합니다.'},
  {id: 'H2', title: '마케팅 타게팅 오류', ask: '설치 경로에 따라 남는 비율이 다른가?', events: ['App_Open'], groups: by('install_source'), action: '리텐션이 낮은 채널의 타게팅 기준을 다시 봅니다.'},
  {id: 'H3', title: '불편한 화면', ask: '특정 기기에서 더 많이 떠나는가?', events: ['Community_Join', 'Message_Send', 'App_Open'], groups: by('device'), action: '해당 기기의 화면과 성능 문제를 점검합니다.'},
  {id: 'H4', title: '복잡한 온보딩', ask: '커뮤니티에 가입하지 못한 유저가 더 많이 떠나는가?', events: ['SignUp_Complete', 'Community_Join'], groups: yes('community_join', '커뮤니티 가입', '가입 안 함'), overlap: '커뮤니티에 가입한 시각이 없어 설계한 기준인 "하루 안 가입" 대신 7일 안 가입으로 비교했습니다.', action: '온보딩 단계를 줄이고 필수 항목부터 안내합니다.'},
  {id: 'H5', title: '아하 모먼트 경험 실패', ask: '메시지를 보낸 유저 중 답장을 받은 쪽이 더 많이 남는가?', events: ['Message_Send', 'Reply_Receive', 'App_Open'], base: r => r.message_send, baseText: '메시지를 보낸 유저', groups: yes('reply_receive', '답장 받음', '답장 못 받음'), overlap: '설계는 답장을 3일 안, 리텐션을 7일차로 나눠 재지만 이 데이터에는 7일 누적값만 있습니다. 오래 남아서 답장을 받았을 가능성이 섞여 있습니다.', action: '답장이 활발한 채팅방을 신규 유저에게 추천합니다.'},
  {id: 'H6', title: '전체 사용자 수 부족', ask: '작은 커뮤니티에 들어간 유저가 더 많이 떠나는가?', events: ['Community_Join'], base: r => r.community_join, baseText: '커뮤니티에 가입한 유저', groups: [['500명 미만', r => r.member_count < 500], ['500~999명', r => r.member_count >= 500 && r.member_count < 1000], ['1,000~1,999명', r => r.member_count >= 1000 && r.member_count < 2000], ['2,000명 이상', r => r.member_count >= 2000]], action: '적정 규모의 커뮤니티를 추천하고 초대 기능을 찾기 쉽게 둡니다.'},
  {id: 'H7', title: '대화 실시간성 문제', ask: '답장이 늦을수록 더 많이 떠나는가?', events: ['Message_Send', 'Reply_Receive'], base: r => r.reply_receive && r.avg_response_time_sec >= 0, baseText: '답장을 받은 유저', groups: [['30분 이내', r => r.avg_response_time_sec <= 1800], ['30분 초과', r => r.avg_response_time_sec > 1800]], overlap: '답장 시간과 리텐션을 같은 7일 안에서 쟀고, 데이터에 1시간 넘게 걸린 답장은 없습니다.', action: '답장이 없는 채팅방을 추천 대상에서 뺍니다.'},
];
export function test(h, rows) {
  const base = h.base ? rows.filter(h.base) : rows;
  const groups = h.groups.map(([label, fn]) => { const at = base.filter(fn), k = at.filter(r => r.active_d7).length; return {label, n: at.length, k, d7: ratio(k, at.length)}; });
  const enough = groups.every(g => g.n >= MIN_N), rates = groups.map(g => g.d7 ?? 0);
  const p = enough ? chiP(groups) : null, gap = Math.max(...rates) - Math.min(...rates);
  return {groups, p, gap, base: base.length, state: !enough ? 'few' : p != null && p < 0.05 ? 'seen' : 'unclear'};
}

/* 지표 16종 중 데모 데이터로 계산되는 것. state: ok 정의대로, window 측정 기간이 다름, log 원본 이벤트 로그가 있어야 함 */
export const CALC = {
  '메시지 전송률': {state: 'ok', fn: r => funnel(r)[3].ofPrev, why: '횟수 대신 유저 수로 계산했습니다. 채팅방에 들어온 유저 중 메시지를 보낸 비율입니다.'},
  '7일 리텐션율': {state: 'ok', fn: r => share(r, 'active_d7')},
  '이모지 반응율': {state: 'ok', fn: r => ratio(sum(r, 'emoji_react_count_d7'), sum(r, 'message_send_count_d7')), why: '가입 후 7일 동안의 합계로 계산했습니다.'},
  '알림 설정 유지율': {state: 'ok', fn: r => share(r, 'notification_status'), why: '가입 7일차의 알림 상태입니다.'},
  '유저당 평균 메시지 수': {state: 'ok', fn: r => ratio(sum(r, 'message_send_count_d7'), r.length), unit: '건', why: '가입 후 7일 동안의 평균입니다.'},
  '아하 모먼트 도달율': {state: 'ok', fn: r => ratio(r.filter(x => x.message_send_count_d7 >= 3).length, r.length), why: 'N은 3건으로 두었습니다. 확정값이 아니라 데이터를 보고 고를 후보입니다.'},
  '커뮤니티 가입 전환율': {state: 'window', fn: r => share(r, 'community_join'), why: '설계 기준은 하루 안 가입이지만 가입 시각이 없어 7일 안 가입으로 계산했습니다.'},
  '커뮤니티 → 채팅방 참여 전환율': {state: 'ok', fn: r => funnel(r)[2].ofPrev},
  '첫 답장 도달율': {state: 'window', fn: r => funnel(r)[4].ofPrev, why: '설계 기준은 3일 안 첫 답장이지만 7일 누적값으로 계산했습니다.'},
  '답장 수신 여부별 7일 리텐션 차이': {state: 'window', fn: r => { const g = test(HYPOTHESES[4], r).groups; return g[0].d7 == null || g[1].d7 == null ? null : g[0].d7 - g[1].d7; }, unit: '%p', why: '설계 기준은 3일 안 답장이지만 7일 누적값으로 계산했습니다.'},
  'DAU': {state: 'log', why: '날짜별 이벤트 기록이 있어야 합니다.'},
  'TTV(Time to Value)': {state: 'log', why: '가입 시각이 필요합니다. 데모 데이터에는 가입 날짜만 있습니다.'},
  '유저당 가입 커뮤니티 수 (D+7)': {state: 'log', why: '커뮤니티 가입 이벤트가 건별로 있어야 합니다.'},
  '첫 커뮤니티 가입 소요 시간': {state: 'log', why: '가입 시각과 커뮤니티 가입 시각이 필요합니다.'},
  '채팅방별 답장율': {state: 'log', why: 'message_id와 original_message_id를 연결해야 합니다.'},
  '유저당 고유 응답자 수': {state: 'log', why: 'replier_id가 필요합니다.'},
};
export const metricValue = (name, rows) => { const c = CALC[name]; if (!c?.fn) return null; const v = c.fn(rows); return v == null ? '-' : c.unit === '건' ? v.toFixed(1) + '건' : c.unit === '%p' ? `${v > 0 ? '+' : ''}${(v * 100).toFixed(1)}%p` : pct(v); };
