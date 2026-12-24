# FDE 실습

가상 고객사를 상대로 **현장 파악 → 업무 기준 합의 → 구현 → 평가**까지 해 본 개인 실습 모음입니다. 제너러티브랩 에이전트 엔지니어 직무에 지원하려고 진행했습니다.

> 고객사, 등장인물, 주문, 수치는 모두 가상입니다. 제너러티브랩과 관련이 없는 개인 작업이며, 회사의 검토나 승인을 받은 것이 아닙니다.

**데모 모음**: https://ctm-sh.github.io/fde-practice/

| 실습 | 고객사 (가상) | 다룬 문제 | 바로 보기 |
|---|---|---|---|
| [01. 일본 CS 에이전트](01-jp-apparel-cs/) | 로웰 스튜디오 (일본 진출 의류 쇼핑몰) | 답장이 느린 진짜 이유 찾기, 검수를 줄여 가는 기준, 8주 효과 보고 | [설계도](https://ctm-sh.github.io/fde-practice/01-jp-apparel-cs/showcase.html) · [콘솔](https://ctm-sh.github.io/fde-practice/01-jp-apparel-cs/app/) |
| [02. 하루결 CS 에이전트](02-harugyeol-cs-agent/) | 하루결 (소형 가전 쇼핑몰) | AI 가 확정해서 말하면 안 되는 값을 구조로 막기, 사람에게 넘기는 흐름, 평가 100건 | [고객 사이트](https://ctm-sh.github.io/fde-practice/02-harugyeol-cs-agent/demo/index.html) · [직원 콘솔](https://ctm-sh.github.io/fde-practice/02-harugyeol-cs-agent/demo/console.html) |
| [03. Chatly Analytics](03-chatly-analytics/) | Chatly (커뮤니티 메신저) | 원인 가설에서 이벤트와 지표를 거꾸로 설계하기, 설계한 지표로 대시보드 만들기, 계산 결과 교차 검증 | [대시보드](https://ctm-sh.github.io/fde-practice/03-chatly-analytics/) |

![하루결 직원 콘솔](02-harugyeol-cs-agent/docs/images/console.png)

## 온라인 데모에서 되는 것과 안 되는 것
- **AI 기능은 동작하지 않습니다.** 하루결 챗봇의 답은 실제로 실행했을 때 AI 가 쓴 답을 기록한 것입니다. 로웰 콘솔의 초안은 규칙으로 만든 템플릿입니다.
- 하루결 직원 콘솔은 기록을 보는 용도입니다. 취소 실행, 답장, 설정 변경은 눌러도 저장되지 않습니다.
- 저장소를 내려받아 `index.html` 을 더블클릭해도 같은 데모가 열립니다.
- AI 까지 동작시키려면 [02 의 실행 방법](02-harugyeol-cs-agent/#직접-실행하기)을 보세요.

화면 소스는 [web/](web/README.md)에 있습니다. HTML 파일은 빌드 결과라 직접 고치지 않습니다.

## 누가 무엇을 했나
| 나 | AI (Claude) |
|---|---|
| 고객사에 던진 질문과 인터뷰 진행 | 고객사 사람 연기 (숨긴 문제를 정해 두고 묻기 전에는 말하지 않음) |
| 사람과 AI 의 업무 분담 기준, 합의 기록 | 기록에 대한 피드백, 문서 정리 |
| 운영 방침과 기술 선택 | 기술 후보와 장단점 제시, 코드 작성 |
| 하루결의 처음 평가 사례 24건 검토와 합격선 결정 | 평가 사례 초안, 100건으로 확장, 합성 데이터 생성 |

하루결 실습은 결정마다 누가 정했는지를 [결정 기록](02-harugyeol-cs-agent/docs/06-결정-기록.md)에 남겼습니다.
