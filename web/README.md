# 화면 소스

세 실습의 화면을 React 와 [Astryx](https://www.npmjs.com/package/@astryxdesign/core) 로 만듭니다. 화면마다 스크립트와 스타일을 담은 HTML 파일 하나로 묶어서, 서버 없이 더블클릭해도 열립니다.

```bash
npm install
npm run build              # 전체
npm run build -- console   # 이름에 console 이 들어간 화면만
python ../02-harugyeol-cs-agent/tools/build_demo.py --pages   # 하루결 화면을 바꿨으면 정적 데모에도 반영
```

| 소스 | 결과 |
|---|---|
| `src/home.jsx` | `index.html` |
| `src/lowell/` | `01-jp-apparel-cs/app/index.html`, `showcase.html` |
| `src/harugyeol/` | `02-harugyeol-cs-agent/app/static/`, `design/agent-architecture.html` |
| `src/chatly/` | `03-chatly-analytics/index.html` |
| `src/themes/` | 색과 글꼴. 고친 뒤 `npx astryx theme build src/themes/<이름>/<이름>Theme.ts` |

- `src/lowell/logic.js` 는 분류, 검사, 경로 규칙입니다. 화면과 따로 둡니다.
- `shot.mjs` 는 여러 화면을 한 번에 캡처하고 화면 오류와 가로 넘침을 알려 줍니다.
