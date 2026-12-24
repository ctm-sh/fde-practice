/* 화면마다 HTML 파일 하나로 묶는다. 서버 없이 더블클릭해도 열리도록 스크립트와 스타일을 파일 안에 넣는다.
   실행: npm run build            전체
         npm run build -- console 이름에 console 이 들어간 화면만 */
import {build} from 'vite';
import react from '@vitejs/plugin-react';
import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const LOWELL_ICON = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 48 48'%3E%3Crect width='48' height='48' rx='12' fill='%232f4a86'/%3E%3Cpath d='M17 12v24h15' fill='none' stroke='white' stroke-width='5'/%3E%3C/svg%3E";
const PAGES = [
  {name: 'home', entry: 'src/home.jsx', out: '../index.html', kind: 'home', title: 'FDE 실습', desc: '가상 회사를 상대로 한 실습 세 건', icon: LOWELL_ICON.replace('%232f4a86', '%23333333').replace('M17 12v24h15', 'M16 14h16M16 24h12M16 14v22')},
  {name: 'lowell-console', entry: 'src/lowell/console.jsx', out: '../01-jp-apparel-cs/app/index.html', kind: 'lowell', title: '로웰 일본 CS 콘솔', desc: '일본어 문의를 확인하고 답장을 보내는 콘솔', icon: LOWELL_ICON},
  {name: 'lowell-showcase', entry: 'src/lowell/showcase.jsx', out: '../01-jp-apparel-cs/showcase.html', kind: 'lowell', title: '로웰 일본 CS 설계도', desc: '문의마다 누가 무엇을 맡는지 보여 주는 설계도', icon: LOWELL_ICON},
  {name: 'harugyeol-shop', entry: 'src/harugyeol/shop.jsx', out: '../02-harugyeol-cs-agent/app/static/index.html', kind: 'customer', title: '하루결 (가상 쇼핑몰, 실습용)', desc: '하루결 고객 사이트와 상담 챗봇', icon: '/static/icon.svg'},
  {name: 'harugyeol-console', entry: 'src/harugyeol/console.jsx', out: '../02-harugyeol-cs-agent/app/static/console.html', kind: 'console', title: '하루결 CS 콘솔 (가상 실습)', desc: '하루결 직원 콘솔', icon: '/static/icon.svg'},
  {name: 'harugyeol-architecture', entry: 'src/harugyeol/architecture.jsx', out: '../02-harugyeol-cs-agent/design/agent-architecture.html', kind: 'architecture', title: '하루결 에이전트 구성도', desc: '하루결 CS 에이전트의 처리 순서와 업무 분담', icon: '../demo/icon.svg'},
  {name: 'chatly', entry: 'src/chatly/app.jsx', out: '../03-chatly-analytics/index.html', kind: 'chatly', title: 'Chatly Analytics', desc: '신규 유저 리텐션 대시보드와 이벤트 택소노미', icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 48 48'%3E%3Crect width='48' height='48' rx='12' fill='%231f5fc4'/%3E%3Cpath d='M12 14h24v16H22l-6 6v-6h-4z' fill='white'/%3E%3C/svg%3E"},
];

async function make(page, template) {
  const result = await build({
    root: here, configFile: false, logLevel: 'warn', plugins: [react()],
    define: {'import.meta': '({})', 'process.env.NODE_ENV': '"production"'},
    build: {write: false, cssCodeSplit: false, assetsInlineLimit: 1e8, chunkSizeWarningLimit: 5000,
      rollupOptions: {input: resolve(here, page.entry), output: {format: 'iife', codeSplitting: false}}},
  });
  const files = (Array.isArray(result) ? result : [result]).flatMap(r => r.output);
  const js = files.filter(f => f.type === 'chunk').map(f => f.code).join('\n').replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
  const css = files.filter(f => f.fileName.endsWith('.css')).map(f => f.source).join('\n').replace(/<\/(style)/gi, '<\\/$1');
  const values = {...page, js, css};
  const html = template.replace(/\{\{(\w+)\}\}/g, (_, k) => values[k]);
  const out = resolve(here, page.out);
  await mkdir(dirname(out), {recursive: true});
  await writeFile(out, html);
  console.log(`${page.name}  ${Math.round(html.length / 1024)}KB  (js ${Math.round(js.length / 1024)}, css ${Math.round(css.length / 1024)})`);
}

const only = process.argv[2];
const template = await readFile(resolve(here, 'page.template.html'), 'utf8');
await Promise.all(PAGES.filter(p => !only || p.name.includes(only)).map(p => make(p, template)));
