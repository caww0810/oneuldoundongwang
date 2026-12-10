# 오늘도 운동왕

아이폰 홈 화면에 올려 쓰는 개인용 운동 기록 웹앱입니다. 집밥요리왕(`jipbapyoriwang`)과 같은 방식으로 만들었습니다.

장소(아파트 짐 · PT · 홈짐 · 러닝) → 부위(상체 · 하체 · 코어 · 유산소 · 전신 · 스트레칭) → 운동 순서로 고르고, 운동마다 직전 기록과 오늘 목표를 보여 줍니다. 세트마다 ✓를 누르고 완료하면 다음 목표를 자동으로 계산합니다. 기구 사진을 찍으면 AI가 기구와 할 수 있는 운동을 알려 주고, 추가 운동도 추천합니다.

- 앱 주소: https://caww0810.github.io/oneuldoundongwang
- 현재 버전: 0.1.0-a8 (기구 이름 속 무게 그대로 쓰기)

## 기록 문서

| 문서 | 내용 |
|---|---|
| [docs/CHANGELOG.md](docs/CHANGELOG.md) | 버전마다 바뀐 점 |
| [docs/DECISIONS.md](docs/DECISIONS.md) | 정한 것과 그 이유 |
| [docs/ROADMAP.md](docs/ROADMAP.md) | 단계별 할 일 |
| [docs/FEEDBACK.md](docs/FEEDBACK.md) | 앱을 쓰며 남긴 개선 메모와 처리 여부 |

## 이름 규칙

- 앱 이름: **오늘도 운동왕** (표기를 바꾸지 않음)
- 개발 프로젝트 이름: **오늘도 운동왕 앱 개발**
- 저장소 이름: `oneuldoundongwang`

## 코드 구조

빌드 도구 없는 순수 HTML/CSS/JavaScript입니다. 파일을 그대로 GitHub Pages에 올리면 됩니다. 집밥요리왕의 틀(언어 파일, AI 연결, 기기 안 저장, 서비스 워커)을 그대로 가져왔습니다.

| 파일 | 하는 일 |
|---|---|
| `index.html`, `manifest.webmanifest`, `sw.js` | 앱 껍데기, 홈 화면 이름·아이콘, 오프라인 보관 |
| `js/app.js` | 시작, 아래 탭, 화면 바꾸기 |
| `js/i18n/` | 화면 문구 (언어별 파일, 지금은 `ko.js`) |
| `js/store.js` | 기기 안 저장소 (IndexedDB) |
| `js/defaults.js` | 장소·부위·흔한 운동·기본 목표 |
| `js/exercises.js` | 운동 넣기, 완료 저장, 오늘 기록 취소 |
| `js/progress.js` | 다음 목표 계산 (더블 프로그레션) |
| `js/ai/` | AI 연결 (`index.js` 엔진 선택, `gemini.js`) — 집밥요리왕과 같음 |
| `js/prompts/` | AI 지시문 (파일마다 버전) |
| `js/views/` | 화면별 코드 |
| `icons/`, `tools/make-icons.js` | 앱 아이콘과 PNG 만드는 도구 |

## 고칠 때 순서

1. 코드를 고친다
2. `js/version.js`와 `sw.js`의 버전 번호를 함께 올린다
3. `docs/CHANGELOG.md`에 바뀐 점을 적고, 새로 정한 것은 `docs/DECISIONS.md`에 번호를 붙여 적는다
4. 개선 메모에서 온 것이면 `docs/FEEDBACK.md`에 처리 표시
