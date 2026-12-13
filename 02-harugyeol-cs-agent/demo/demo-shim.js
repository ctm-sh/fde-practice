/* 정적 데모용 어댑터. 서버 대신 demo-data.js 에 떠 둔 기록을 돌려준다.
   화면 코드(app/static/*.html)는 실제 실행 때와 같은 파일이고, 이 스크립트가 fetch 만 가로챈다. */
(() => {
  const D = window.DEMO, isConsole = document.documentElement.dataset.page === "console";
  const json = (x, status = 200) => new Response(JSON.stringify(x), { status, headers: { "Content-Type": "application/json" } });
  const wait = ms => new Promise(r => setTimeout(r, ms));
  let toastTimer;
  function toast(t) {
    const el = document.getElementById("demo-toast"); el.textContent = t; el.style.display = "block";
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.style.display = "none", 3200);
  }
  const BLOCK = "정적 데모에서는 저장되거나 전송되지 않습니다. 직접 실행하면 동작합니다.";

  function filterIssues(p) {  // app/console.py 의 _filter 와 같은 조건
    const g = k => p.get(k) || "";
    return D.issues.filter(r => (!g("q") || [r.title, r.customer_name, r.issue_id].some(x => x.includes(g("q")))) &&
      ["status", "assignee", "priority", "type"].every(k => !g(k) || r[k] === g(k)) &&
      (!g("date_from") || r.created_at.slice(0, 10) >= g("date_from")) && (!g("date_to") || r.created_at.slice(0, 10) <= g("date_to")));
  }

  function consoleGet(path, p) {
    const s = path.split("/").filter(Boolean).slice(2);  // api/console/ 다음
    if (s[0] === "issues" && s[1]) return D.issue[s[1]];
    if (s[0] === "issues") {
      const rows = filterIssues(p), page = +(p.get("page") || 1), size = 20;
      return { total: rows.length, page, size, rows: rows.slice((page - 1) * size, page * size), types: [...new Set(D.issues.map(r => r.type))].sort() };
    }
    if (s[0] === "work") return D.work[p.get("me") + "|" + p.get("scope")];
    if (s[0] === "chats" && s[1]) { const c = D.chat[s[1]]; return c && p.get("after") && +p.get("after") > 0 ? { ...c, messages: [] } : c; }
    return D[s[0]];
  }

  const queue = [];   // 고객 화면: 담당자 연결 안내처럼 poll 이 가져갈 말
  let pending = null;  // 고객 화면: 확인 버튼을 기다리는 기록
  const KEY = (cid, text) => cid + "|" + text.trim();

  async function customer(path, p, body) {
    if (path === "/api/customers") return D.customers;
    if (path === "/api/history") return [];
    if (path === "/api/updates") return { messages: queue.splice(0), last: 1, live: false, assignee: null };
    await wait(700);
    let r;
    if (path === "/api/confirm") {
      r = body.yes ? pending : { kind: "message", reply: "요청을 진행하지 않았습니다. 다른 문의가 있으면 말씀해 주세요." };
    } else {
      const rec = D.talks[KEY(body.customer_id, body.text)];
      if (!rec) {
        queue.push({ sender: "system", text: "정적 데모에서는 AI 가 동작하지 않아 직접 쓴 문의에는 답할 수 없습니다. 아래 예시 문의를 누르면 실제 실행 때 기록한 답변이 나옵니다." });
        return { kind: "to_staff" };
      }
      r = rec.first; pending = rec.confirmed;
    }
    if (r.connecting) {
      queue.push({ sender: "system", text: r.connecting });
      queue.push({ sender: "system", text: "실제 실행에서는 여기서부터 직원 콘솔의 담당자가 같은 창에 답합니다. 정적 데모는 여기까지입니다." });
      setTimeout(() => window.poll(), 50);
    }
    return r;
  }

  const realFetch = window.fetch.bind(window);
  window.fetch = async (url, opt = {}) => {
    if (!String(url).startsWith("/api/")) return realFetch(url, opt);
    const u = new URL(url, "http://demo"), body = opt.body ? JSON.parse(opt.body) : null, path = decodeURIComponent(u.pathname);
    if (!path.startsWith("/api/console/")) return json(await customer(path, u.searchParams, body));
    if (opt.method === "POST") {
      if (path === "/api/console/wms" && body.action === "status" && D.wms[body.order_id]) return json({ ok: true, result: D.wms[body.order_id] });
      toast(BLOCK);
      if (path === "/api/console/settings") setTimeout(() => window.route(), 0);  // 바꾼 스위치를 원래 값으로 되돌려 보여 준다
      return new Promise(() => {});   // 화면이 '저장됨'으로 바뀌지 않게 응답하지 않는다
    }
    const x = consoleGet(path, u.searchParams);
    return x === undefined ? json({ detail: "기록에 없는 화면입니다" }, 404) : json(x);
  };

  document.addEventListener("click", e => {
    const a = e.target.closest && e.target.closest('a[href^="/api/console/issues.csv"]');
    if (a) { e.preventDefault(); toast("CSV 내보내기는 직접 실행했을 때 동작합니다."); }
  }, true);

  // 고객 화면: 예시 문의를 고객마다 실제로 기록해 둔 것으로 바꾼다
  window.demoExamples = () => {
    const box = document.getElementById("examples"), who = document.getElementById("who").value;
    box.innerHTML = "";
    (D.examples[who] || []).forEach(t => { const b = document.createElement("button"); b.type = "button"; b.textContent = t; b.onclick = () => window.send(t); box.appendChild(b); });
  };
  if (!isConsole) window.addEventListener("DOMContentLoaded", () => {
    const who = document.getElementById("who");
    who.addEventListener("change", window.demoExamples);
    const t = setInterval(() => { if (who.options.length) { clearInterval(t); window.demoExamples(); } }, 50);
  });
})();
