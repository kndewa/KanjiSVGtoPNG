# KanjiSVGtoPNG — 작업 규칙

한자 교재(美親日本語 한자책)를 만드는 선생님을 돕는 정적 사이트. GitHub Pages: https://kndewa.github.io/KanjiSVGtoPNG/

## 절대 규칙
- **원고는 선생님 자산.** 원고 원본(`entries.json`, `kanjibook_clean.md`, 엑셀)과 원고 전체를 담은 파생물(예: 예전 `components.json` — 부품 이름·표제자 전체 목록)은 절대 커밋·업로드·사이트 배포하지 않는다. 규칙 설명용 **일부 예문**(RULES.md 등)은 공개해도 된다. 저장소는 public이다.
- **API 키**는 코드·저장소에 넣지 않는다. 브라우저 localStorage에만 둔다.
- **main 에는 사용자가 명시적으로 요청할 때만 push.** 평소 작업·push는 작업 브랜치 `claude/hanzi-png-conversion-service-9vnbra`.
- 기존 **획순 이미지 탭** 동작을 바꾸지 않는다.
- 사용자 개인정보를 외부 요청에 넣지 않는다.

## 사용자·화면 원칙
- 실사용자 선생님은 컴퓨터에 서툰 노인이다. **화면은 최대한 단순하게.**
- 화면·질문 문구에서 '부품'이 아니라 **'부수'**라고 쓴다 (RULES.md의 '부품' = 부수).
- **원고 데이터를 참조하는 기능은 만들지 않는다** (원고가 계속 바뀌어 유지가 불가능). 훈음·부수 나누기·구성 칸 이름은 선생님이 직접 정한다.

## 구조
- `site/` 화면: `index.html`, `app.js`·`render.js`(획순), `tabs.js`(탭 전환, 따로 둠), `suggest/`(풀이 추천: `prompt.js` 질문·스키마·`STORY_MAX`, `checks.js` 형식 검사, `decompose.js` AnimCJK acjk 분해, `suggest.js` 화면), `vendor/`(jszip, Anthropic SDK 1.11.0 브라우저 묶음)
- `scripts/build.js` → `dist/` (SVG, `data/acjk.json`, `data/RULES.md`, 스크립트·스타일 주소에 `?v=<커밋>` 캐시 무효화). `.github/workflows/pages.yml`이 main push 때 배포.
- `scripts/compare-suggest.mjs` 설정 비교용(개발용, `ANTHROPIC_API_KEY` 필요).
- `handoff/` RULES.md(풀이 규칙, 사이트가 시스템 프롬프트로 씀), HANDOFF.md, TASK.md. `animcjk/` dictionaryJa.txt와 라이선스.

## 풀이 추천 탭 현재 설계
- 입력: 한자 한 글자뿐 → 추천 받기(Enter). 키가 저장돼 있으면 설정·'API 키 없이 쓰기'를 숨기고 맨 아래 '관리자 설정' 링크만.
- 호출: 브라우저에서 바로 `client.beta.messages.stream`(스트리밍 → 단계별 진행 막대: 보내는 중 0–8%, 생각 중 8–60% 시간 따라, 답 쓰는 중 60–99% 답 길이/1200자, 어림값) — 모델 기본 `claude-sonnet-5-5`(설정에서 Opus 5.5/직접 입력), `thinking: adaptive`, `effort: medium`(사용자 결정: 유지), JSON 스키마 출력, 시스템(역할+RULES.md+출력 형식)에 `cache_control`, server-side fallback 베타.
- 다시 추천: 결과 밑 의견 칸(선택) + [다시 추천 받기] → 같은 한자의 앞 대화(질문·앞 추천 JSON) 뒤에 `feedbackText`를 붙여 보냄. 다른 한자를 넣거나 위 [추천 받기]를 누르면 새로 시작. 채팅 붙여 넣기 결과엔 안 보임.
- 단어에 '사전 확인 필요' 경고는 붙이지 않는다 (사용자 결정: 선생님이 직접 확인).
- 출력: hunum, on, kun, stories[{text, basis}], words[4], notes. 구성 칸(부수 이름)은 내지 않는다.
- 풀이 글자 수 제한: 첫 화면 한자 칸 아래 입력칸에서 바꿈(기본 65, 공백·[ ]·(※ 주석) 모두 셈). 참고: 원고에서 가장 긴 풀이는 No.0533 嶺 65자.

## 테스트
- `npm run build` 후 `dist/`를 정적 서버로 띄워 Playwright로 확인. 한글 파일명 테스트는 `LANG=C.UTF-8`.

# Compact instructions
압축할 때 위 규칙 외에 다음을 남긴다: 사용자가 내린 결정과 그 이유, 아직 안 끝난 일, 마지막 커밋과 main 반영 여부, GitHub Support 요청 같은 사용자 몫의 할 일. 테스트 출력·도구 로그의 세부는 버려도 된다.
