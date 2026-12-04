// 프롬프트 만들기 — 시스템(매번 같음, 캐시) + 사용자 메시지(글자마다 다름) + 출력 JSON 스키마
// 원고(책 데이터)는 참조하지 않는다. 구성 칸의 부수 이름은 선생님이 직접 정한다.

// 풀이 글자 수 제한의 기본값 — 원고 엑셀 한 칸에 들어가는 길이. 화면의 설정에서 바꿀 수 있다.
// 공백, [ ] 표시, (※ …) 주석까지 모두 센다. (참고: 원고에서 가장 긴 풀이는 No.0533 嶺, 65자)
export const STORY_MAX = 65;

const ROLE = `너는 美親日本語 한자책의 공동 집필 검토자다. 아래 규칙대로, 외우기 쉬운 이야기를 제안한다. JSON만 출력한다.
선생님은 글자를 이루는 조각을 '부수'라고 부른다. 아래 규칙 문서의 '부품'은 이 '부수'와 같은 말이다.
원고 전체는 주어지지 않는다. 규칙 문서에 예로 나온 무리(交·高·攵 무리 등)에 해당하는 글자면 그 뜻을 이어 쓰고, 아니면 외우기 쉬운 장면을 새로 만든다.
구성 칸(부수 이름 목록)은 선생님이 직접 정하므로 따로 내지 않는다. 풀이 문장 안의 [ ] 표시만 규칙대로 단다.`;

const outputGuide = (max) => `## 출력 형식 (반드시 지킬 것)

JSON 객체 하나만 출력한다. 설명 문장이나 코드 블록 표시는 붙이지 않는다.

{
  "hunum": "학교 교",
  "on": ["こう"],
  "kun": [],
  "stories": [
    {
      "text": "나무[木] 울타리 안에서 삿갓[亠]을 쓴 어르신[父]께 가르침을 받는 학교",
      "basis": "짝: 交 무리(交·郊·絞·較)의 삿갓·어르신"
    }
  ],
  "words": [
    {"word": "校{こう}長{ちょう}", "meaning": "교장. 학교의 장", "hunum": "학교 교・긴 장"}
  ],
  "notes": []
}

- hunum: 표제자의 훈음 ("훈 음").
- on / kun: 음독·훈독 (히라가나). 없으면 빈 배열.
- stories: 2~3개. 가장 좋은 안을 첫째로.
- **글자 수 제한**: 풀이(text) 하나는 공백, [ ] 표시, (※ …) 주석까지 모두 세어 **${max}자 이내**로 쓴다. 원고 엑셀 한 칸에 들어가야 하기 때문이다. 넘칠 것 같으면 장면을 줄이고, 주석은 꼭 필요할 때만 단다.
- basis: 이 안의 부수 뜻 근거가 의미·모양·짝 중 무엇인지 한 줄.
- 풀이의 [ ] 안에는 부수 한자만 넣고, 표제자 자신에는 [ ]를 달지 않는다.
- words: 4개. 원고 형식처럼 word는 "漢{かな}" (한자마다 바로 뒤에 읽기), meaning은 한국어 뜻, hunum은 들어간 한자의 훈음을 "・"로 이어 쓴다. 훈독 단어와 음독 단어를 섞는다.
- notes: 검토자로서 덧붙일 말 (부수를 나눈 방법, 확인이 필요한 점 등). 없으면 빈 배열.`;

/** 캐시할 시스템 텍스트: 역할 + RULES.md 전문 + 출력 형식 (글자와 상관없이 항상 같음) */
export function systemText(rules, max = STORY_MAX) {
  return `${ROLE}\n\n---\n\n${rules.trim()}\n\n---\n\n${outputGuide(max)}\n`;
}

/**
 * 사용자 메시지
 * @param kanji 표제자
 * @param auto decompose() 결과 (AnimCJK 자동 분해, 참고용)
 */
export function userText(kanji, auto, max = STORY_MAX) {
  const L = [`## 표제자: ${kanji}`];
  if (auto && auto.raw && auto.level1.length) {
    const l2 = Object.entries(auto.level2).map(([k, v]) => `${k}=${v.join('+')}`).join(', ');
    L.push(`- 자동 분해 (참고, 일본어 글꼴 모양과 다를 수 있음): ${auto.level1.join(' · ')}${l2 ? ` (더 쪼개면 ${l2})` : ''}`);
  }
  L.push('', '## 요청');
  L.push('- 외우기 쉬운 풀이 안 2~3개. 규칙 문서의 무리에 해당하면 그 뜻을 이어 쓴 안을 첫째로.');
  L.push(`- 풀이는 띄어쓰기·[ ]·주석까지 모두 세어 ${max}자 이내.`);
  L.push('- 각 안에 근거(의미/모양/짝) 한 줄, 그리고 사용례 단어 4개.');
  L.push('- 출력 형식대로 JSON만.');
  return L.join('\n');
}

/** 앞의 추천이 마음에 안 들 때 이어서 보내는 말 (선생님 의견은 비어 있을 수 있음) */
export function feedbackText(feedback, max = STORY_MAX) {
  const L = ['앞의 추천이 마음에 들지 않아요. 앞에 낸 풀이와 겹치지 않는 새 풀이를 다시 추천해 주세요.'];
  if (feedback) L.push('', '## 선생님 의견 (가장 먼저 따를 것)', feedback);
  L.push('', `- 풀이는 띄어쓰기·[ ]·주석까지 모두 세어 ${max}자 이내.`, '- 사용례 단어 4개도 다시. 출력 형식대로 JSON만.');
  return L.join('\n');
}

export const SCHEMA = {
  type: 'object',
  properties: {
    hunum: { type: 'string' },
    on: { type: 'array', items: { type: 'string' } },
    kun: { type: 'array', items: { type: 'string' } },
    stories: {
      type: 'array',
      items: {
        type: 'object',
        properties: { text: { type: 'string' }, basis: { type: 'string' } },
        required: ['text', 'basis'],
        additionalProperties: false,
      },
    },
    words: {
      type: 'array',
      items: {
        type: 'object',
        properties: { word: { type: 'string' }, meaning: { type: 'string' }, hunum: { type: 'string' } },
        required: ['word', 'meaning', 'hunum'],
        additionalProperties: false,
      },
    },
    notes: { type: 'array', items: { type: 'string' } },
  },
  required: ['hunum', 'on', 'kun', 'stories', 'words', 'notes'],
  additionalProperties: false,
};

/** 키 없이 Claude 채팅에 붙여 넣을 전체 프롬프트 */
export function chatPrompt(system, user) {
  return `${system}\n\n---\n\n${user}\n`;
}
