# 한자 획순 이미지 만들기

엑셀 한자 교재 작업을 돕는 웹 페이지입니다. 탭이 두 개 있습니다.

- **획순 이미지**: 한자(와 히라가나·가타카나)를 입력하면 **획순이 차례대로 그려진 가로 띠 PNG**를 만듭니다. 엑셀 셀에 넣기 위한 용도입니다.
- **풀이 추천** (`#suggest`): 한자 한 글자를 넣으면 美親日本語 한자책 형식의 구성 칸 · 풀이 후보 · 사용례 단어를 Claude가 추천합니다. 아래 "풀이 추천 탭" 참고.

## 획순 이미지 탭

- 칸 하나 = 획 하나. 연회색 전체 글자 위에 1번째 획부터 그 칸의 획까지 검정으로 칠해집니다.
- 여러 글자를 한 번에 입력하면 글자별로, 전체를 따로따로, 또는 ZIP 하나로 받을 수 있습니다. 파일 이름은 `学.png`처럼 한자 그대로입니다.
- 크기: 256px(엑셀용 권장) / 512px / 1024px(기존 원본과 동일).
- 선 두께: 가늘게 / 기본 / 조금 굵게 / 굵게. 회색·검은 획에 똑같이 적용되고, 글자마다 따로(아주 가늘게~아주 굵게) 바꿀 수도 있습니다.
- 그림은 사용자 브라우저에서 만들어지므로 서버가 필요 없습니다. GitHub Pages로 무료 배포합니다.

### 사용하는 분께

1. 사이트 주소를 열고 한자를 입력한 뒤 **이미지 만들기**를 누릅니다.
2. 글자 옆 **내려받기**, 또는 **전체 따로 받기** / **ZIP 하나로 받기** 를 누릅니다.
3. 엑셀에서 셀 선택 → **삽입 → 그림 → 셀에 배치 → 이 디바이스** → 받은 PNG 선택.

## 풀이 추천 탭

1. 한자 한 글자를 넣고 **추천 받기**(또는 Enter)를 누릅니다.
2. 설정(처음 한 번)에 넣은 Anthropic API 키로 브라우저에서 바로 Claude를 부릅니다. 키가 없으면 맨 아래 **API 키 없이 쓰기**에서 질문을 복사해 Claude 채팅에 붙여 넣고, 채팅의 답을 그대로 붙여 넣으면 같은 화면으로 볼 수 있습니다.
3. 결과: 훈음 · 音/訓, 풀이 안 2~3개(근거 한 줄씩), 사용례 단어 4개. 형식 검사 경고(표제자에 [ ], [ ] 안의 한글, 훈이 문장에 있는지, 단어 `漢{かな}` 형식)가 붙습니다. **풀이 복사** 버튼은 풀이 문장만 복사합니다. 결과 밑 의견 칸에 바라는 점을 적고 **다시 추천 받기**를 누르면 앞 추천과 의견을 함께 보내 새로 받습니다. 기다리는 동안 단계별 진행 막대(어림값 %)가 보입니다.

- 화면은 컴퓨터에 익숙하지 않은 분도 쓸 수 있게 한자 입력칸 하나와 버튼 하나만 둡니다.
- **선생님 컴퓨터 준비 (한 번만)**: 선생님 컴퓨터에서 사이트를 열고 설정에 API 키를 저장해 두면, 다음부터는 설정과 'API 키 없이 쓰기'가 숨겨져 한자 칸과 버튼만 보입니다. 키를 바꾸거나 지울 때는 맨 아래 작은 **관리자 설정** 링크를 누릅니다.
- **한자책 원고(책 데이터)는 참조하지 않습니다.** 훈음, 부수 나누기, 구성 칸 부수 이름은 선생님이 직접 정합니다. 그래서 원고가 바뀌어도 이 사이트는 고칠 필요가 없습니다.
- Claude에게는 `handoff/RULES.md`(풀이 규칙)와 AnimCJK 자동 분해(참고용)만 보냅니다.
- API 키는 그 브라우저의 localStorage에만 저장됩니다. 코드·저장소·이 사이트 서버에는 남지 않습니다. **키 지우기** 버튼으로 지울 수 있습니다. 요금은 그 키의 계정으로 청구됩니다.
- 모델: 기본 Claude Sonnet 5.5, 설정에서 Opus 5.5 또는 직접 입력으로 바꿀 수 있습니다.
- 매번 같은 부분(역할 + `RULES.md` + 출력 형식)은 시스템 프롬프트로 보내고 **프롬프트 캐싱**을 겁니다. 5분 안에 다시 부르면 그 부분은 캐시에서 읽어 싸고 빠릅니다(결과 아래 "캐시 읽기" 토큰 수로 확인).
- 출력은 JSON 스키마로 고정합니다(`site/suggest/prompt.js`의 `SCHEMA`).

## 관리하는 분께

### 구조

```
site/            웹 페이지 (index.html, app.js, render.js, style.css, vendor/jszip)
site/suggest/    풀이 추천 탭 (decompose: acjk 분해, prompt, checks: 형식 검사, suggest: 화면)
site/vendor/anthropic-sdk.js  Anthropic TypeScript SDK 1.11.0 브라우저용 묶음
animcjk/         AnimCJK dictionaryJa.txt(부수 분해)와 라이선스 전문
handoff/         풀이 규칙(RULES.md, 사이트에서 사용), 작업 문서
scripts/build.js site/ 와 SVG·분해 데이터·RULES.md 를 합쳐 dist/ 를 만듦
svgsJa/          한자 SVG (AnimCJK, 파일 이름 = 유니코드 10진수)
svgsKana/        가나 SVG
svgsJaSpecial/   획이 조각으로 나뉜 변형본 (사이트에서는 사용하지 않음)
conversion_grey.js  예전 일괄 변환 스크립트 (node-canvas 사용)
```

### 새 글자 추가

`svgsJa/` 는 AnimCJK 원본 저장소의 `svgsJa/` (2026-11 기준 7,368자)와 맞춰 두었습니다. 원본에 새 글자가 늘면 없는 파일만 복사해 오면 됩니다. 이미 있는 파일은 손으로 고친 것이 있으니 덮어쓰지 마세요.

`svgsJa/` 에 `{유니코드 10진수}.svg` 파일을 넣고 `main` 브랜치에 push 하면 자동으로 사이트에 반영됩니다.
(예: 痼 = U+75FC = 30204 → `30204.svg`. 10진수는 브라우저 콘솔에서 `'痼'.codePointAt(0)` 로 확인)

### 미리 보기 (내 컴퓨터에서)

```bash
npm run preview     # dist/ 를 만들고 http://localhost:3000 에서 열기
```

### 배포 설정 (처음 한 번)

GitHub 저장소 **Settings → Pages → Build and deployment → Source** 를 **GitHub Actions** 로 바꿉니다.
그 뒤로는 `main` 에 push 할 때마다 `.github/workflows/pages.yml` 이 사이트를 다시 배포합니다.
주소는 `https://<사용자이름>.github.io/KanjiSVGtoPNG/` 입니다.

### 렌더링 규칙

`render.js` 는 기존 `conversion_grey.js` 와 같은 결과를 냅니다 (1024px 기준 기존 PNG와 픽셀 비교로 확인, 차이는 경계선 안티에일리어싱뿐).
달라진 점:

- 선 두께(`render.js`의 `WEIGHTS`, 1024 좌표 기준 폭): 굵게는 같은 색 외곽선을 둥근 모서리로 덧그리고, 가늘게는 외곽선 띠를 지웁니다. 조각으로 나뉜 가나 획은 이음매가 끊기지 않게 합친 모양을 픽셀 단위로 깎습니다. `기본`(0)은 원본과 같습니다.

- 가나처럼 한 획이 `d3a`, `d3b` 조각으로 나뉜 경우 한 획으로 묶습니다. 예전 스크립트는 조각을 빠뜨렸습니다.
- 예전에 변환에 실패하던 `38859.svg`(韋)도 정상적으로 만들어집니다.

### 예전 일괄 변환 스크립트

```bash
npm install
node conversion_grey.js --input <SVG 폴더> --output <PNG 폴더> --concurrency 5
```

## 출처

획순 데이터: [AnimCJK](https://github.com/parsimonhi/animCJK) (MakeMeAHanzi, Arphic PL KaitiM GB / UKai 글꼴 기반, Arphic Public License).
부수 분해: AnimCJK `dictionaryJa.txt` (Unihan 기반, GNU LGPL 3.0 이상). 라이선스 전문과 출처는 [`animcjk/`](animcjk/README.md).
ZIP 생성: [JSZip](https://stuk.github.io/jszip/) (MIT).
Claude 호출: [Anthropic TypeScript SDK](https://github.com/anthropics/anthropic-sdk-typescript) (Apache-2.0, `site/vendor/anthropic-sdk.LICENSE.txt`).
