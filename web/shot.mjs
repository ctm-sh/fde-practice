/* 화면 확인용 캡처. 크롬을 띄워 여러 화면을 동시에 찍고, 화면 오류와 가로 넘침을 함께 알려 준다.
   실행: node shot.mjs <저장 폴더> <작업.json>   작업: [{name, url, w, h, dark, steps:[JS 문자열]}] */
import {spawn} from 'node:child_process';
import {readFile, writeFile, mkdir, mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const [,, dir, jobsFile] = process.argv;
const chrome = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const profile = await mkdtemp(join(tmpdir(), 'shot-'));
const proc = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', 'about:blank']);
const ws = await new Promise(r => { let s = ''; proc.stderr.on('data', d => { s += d; const m = s.match(/ws:\/\/\S+/); if (m) r(m[0]); }); });
const sock = new WebSocket(ws); await new Promise(r => sock.onopen = r);
let id = 0; const wait = new Map(), errs = {};
sock.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { wait.get(m.id)(m); wait.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') (errs[m.sessionId] ||= []).push(m.params.exceptionDetails.exception?.description?.slice(0, 400)); else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') (errs[m.sessionId] ||= []).push(m.params.args.map(a => a.value || a.description).join(' ').slice(0, 300)); };
const send = (method, params = {}, sessionId) => new Promise(r => { wait.set(++id, r); sock.send(JSON.stringify({id, method, params, sessionId})); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
await mkdir(dir, {recursive: true});
async function job(j) {
  const {result: {browserContextId}} = await send('Target.createBrowserContext');
  const {result: {targetId}} = await send('Target.createTarget', {url: 'about:blank', browserContextId, width: j.w || 1440, height: j.h || 900});
  const {result: {sessionId: s}} = await send('Target.attachToTarget', {targetId, flatten: true});
  await send('Runtime.enable', {}, s); await send('Page.enable', {}, s);
  await send('Emulation.setDeviceMetricsOverride', {width: j.w || 1440, height: j.h || 900, deviceScaleFactor: j.scale || 1, mobile: (j.w || 1440) < 600}, s);
  if (j.dark) await send('Emulation.setEmulatedMedia', {features: [{name: 'prefers-color-scheme', value: 'dark'}]}, s);
  await send('Page.navigate', {url: j.url}, s); await sleep(2200);
  const out = [];
  for (const st of j.steps || []) { const r = await send('Runtime.evaluate', {expression: `(async()=>{const byText=(t,sel='button,a,[role=tab],[role=option],[role=radio]')=>[...document.querySelectorAll(sel)].find(e=>(e.innerText||e.getAttribute('aria-label')||'').trim().includes(t));${st}})()`, awaitPromise: true, returnByValue: true}, s); if (r.result.exceptionDetails) out.push('STEP FAIL ' + r.result.exceptionDetails.exception?.description?.slice(0, 200)); else if (r.result.result.value !== undefined) out.push(JSON.stringify(r.result.result.value)); await sleep(j.gap || 500); }
  const o = await send('Runtime.evaluate', {expression: 'document.documentElement.scrollWidth-innerWidth', returnByValue: true}, s);
  const p = await send('Page.captureScreenshot', {format: 'png'}, s);
  await writeFile(join(dir, j.name + '.png'), Buffer.from(p.result.data, 'base64'));
  console.log(j.name, 'overflow', o.result.result.value, errs[s]?.length ? 'ERR ' + errs[s].join(' | ') : 'ok', out.join(' '));
  await send('Target.closeTarget', {targetId});
}
const jobs = JSON.parse(await readFile(jobsFile, 'utf8'));
for (let i = 0; i < jobs.length; i += 5) await Promise.all(jobs.slice(i, i + 5).map(job));
await send('Browser.close'); process.exit(0);
