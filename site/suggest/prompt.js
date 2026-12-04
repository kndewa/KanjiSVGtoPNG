// 프롬프트 만들기 — 시스템(매번 같음, 캐시) + 사용자 메시지(글자마다 다름) + 출력 JSON 스키마

const ROLE = `너는 美親日本語 한자책의 공동 집필 검토자다. 아래 규칙대로, 외우기 쉬운 이야기를 제안한다. JSON만 출력한다.
선생님은 글자를 이루는 조각을 '부수'라고 부른다. 아래 규칙 문서의 '부품'은 이 '부수'와 같은 말이다.`;

const OUTPUT_GUIDE = `## 출력 형식 (반드시 지킬 것)

JSON 객체 하나만 출력한다. 설명 문장이나 코드 블록 표시는 붙이지 않는다.

{
  "hunum": "학교 교",
  "on": ["こう"],
  "kun": [],
  "components": [{"char": "木", "name": "나무 목"}, {"char": "亠", "name": "삿갓 두"}, {"char": "父", "name": "어르신 부"}],
  "stories": [
    {
      "text": "나무[木] 울타리 안에서 삿갓[亠]을 쓴 어르신[父]께 가르침을 받는 학교",
      "basis": "짝: 交 무리(交·郊·絞·較)의 삿갓·어르신",
      "components": [{"char": "木", "name": "나무 목"}, {"char": "亠", "name": "삿갓 두"}, {"char": "父", "name": "어르신 부"}]
    }
  ],
  "words": [
    {"word": "校{こう}長{ちょう}", "meaning": "교장. 학교의 장", "hunum": "학교 교・긴 장"}
  ],
  "notes": []
}

- hunum: 표제자의 훈음 ("훈 음"). 사용자가 준 훈음이 있으면 그대로 쓴다.
- on / kun: 음독·훈독 (히라가나). 없으면 빈 배열.
- components: 첫째 안의 구성 칸과 같게.
- stories: 2~3개. 짝 무리가 있으면 그 무리의 뜻을 이어 쓴 안을 첫째로. 각 안은 자기 구성 칸(components)을 가진다. 구성 칸은 이야기에 나오는 순서대로, 이름은 "훈 음" (음은 원래 음 그대로, RULES 5).
- basis: 이 안의 부수 뜻 근거가 의미·모양·짝 중 무엇인지 한 줄.
- 풀이의 [ ] 안에는 부수 한자만 넣고, 표제자 자신에는 [ ]를 달지 않는다. 구성 칸의 모든 부수가 풀이에 [ ]로 나와야 한다.
- words: 4개. 원고 형식처럼 word는 "漢{かな}" (한자마다 바로 뒤에 읽기), meaning은 한국어 뜻, hunum은 들어간 한자의 훈음을 "・"로 이어 쓴다. 훈독 단어와 음독 단어를 섞는다.
- notes: 검토자로서 덧붙일 말 (부수를 다르게 나눈 이유, 확인이 필요한 점 등). 없으면 빈 배열.`;

/** 캐시할 시스템 텍스트: 역할 + RULES.md 전문 + 출력 형식 (글자와 상관없이 항상 같음) */
export function systemText(rules) {
  return `${ROLE}\n\n---\n\n${rules.trim()}\n\n---\n\n${OUTPUT_GUIDE}\n`;
}

const listKanji = (arr, max = 12) =>
  arr.length > max ? `${arr.slice(0, max).join('')} 외 ${arr.length - max}자` : arr.join('');

/**
 * 사용자 메시지
 * @param info analyze() 결과
 * @param parts 최종 부수
 * @param gathered gather() 결과
 * @param hunum 사용자가 넣은 훈음 (없으면 '')
 */
export function userText(info, parts, gathered, hunum) {
  const L = [];
  L.push(`## 표제자: ${info.kanji}${hunum ? ` (${hunum})` : ''}`);
  if (info.inBook) {
    L.push(`- 이 글자는 이미 책에 있다. 원고의 구성 칸 부수: ${info.bookParts.join(' · ') || '(없음)'}`);
  }
  L.push(`- 부수 (선생님이 확정): ${parts.join(' · ') || '(없음)'}`);
  if (info.auto.raw) {
    const l2 = Object.entries(info.auto.level2).map(([k, v]) => `${k}=${v.join('+')}`).join(', ');
    L.push(`- AnimCJK 자동 분해 (참고): ${info.auto.level1.join(' · ')}${l2 ? ` (더 쪼개면 ${l2})` : ''}`);
  }

  L.push('', '## 짝 무리');
  if (!gathered.groups.length) {
    L.push('- 없음 (부수 중 책의 표제자인 것이 없다)');
  } else {
    for (const g of gathered.groups) {
      L.push(`- ${info.kanji}에는 ${g.head}가 들어 있음. ${g.head} = ${g.parts.join(' + ')}. 같은 무리 표제자: ${listKanji(g.members)}`);
      for (const p of g.partNames) {
        const names = p.names.map((n) => `'${n.name}'(${listKanji(n.kanji)})`).join(', ');
        L.push(`  - 이 무리에서 ${p.char}의 이름: ${names || '(원고 기록 없음)'}`);
      }
    }
  }

  L.push('', '## 참고할 부수 뜻 (원고 구성 칸에서 쓰인 이름, 많이 쓰인 순)');
  for (const r of gathered.refs) {
    const names = r.meanings.length
      ? r.meanings.map((m) => `${m.name}(${listKanji(m.kanji, 8)})`).join(', ')
      : '(원고에 없음)';
    L.push(`- ${r.char} [${r.role}]: ${names}`);
  }

  L.push('', '## 요청');
  if (gathered.groups.length) {
    const heads = gathered.groups.map((g) => g.head).join('·');
    L.push(`- 짝 무리(${heads})가 있으니, 첫째 안은 그 무리에서 쓴 부수 이름을 그대로 이어 쓴다. 여러 부수로 된 덩어리는 무리에서 쪼갠 대로 쪼갠다.`);
    L.push('- 둘째·셋째 안은 다른 해석 1~2개.');
  } else {
    L.push('- 외우기 쉬운 안 2~3개.');
  }
  L.push('- 각 안에 근거(의미/모양/짝) 한 줄, 그리고 사용례 단어 4개.');
  L.push('- 출력 형식대로 JSON만.');
  return L.join('\n');
}

const NAMED = { type: 'object', properties: { char: { type: 'string' }, name: { type: 'string' } }, required: ['char', 'name'], additionalProperties: false };

export const SCHEMA = {
  type: 'object',
  properties: {
    hunum: { type: 'string' },
    on: { type: 'array', items: { type: 'string' } },
    kun: { type: 'array', items: { type: 'string' } },
    components: { type: 'array', items: NAMED },
    stories: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          text: { type: 'string' },
          basis: { type: 'string' },
          components: { type: 'array', items: NAMED },
        },
        required: ['text', 'basis', 'components'],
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
  required: ['hunum', 'on', 'kun', 'components', 'stories', 'words', 'notes'],
  additionalProperties: false,
};

/** 키 없이 Claude 채팅에 붙여 넣을 전체 프롬프트 */
export function chatPrompt(system, user) {
  return `${system}\n\n---\n\n${user}\n`;
}
