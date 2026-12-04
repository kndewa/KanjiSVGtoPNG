// 자동 검사 — 경고만 하고 막지 않는다. 원고(책 데이터) 없이 RULES.md의 형식 규칙만 본다.
import { STORY_MAX } from './prompt.js';

const HAN = /^[\p{Script=Han}⺀-⿟㇀-㇯\u{20000}-\u{3FFFF}]+$/u;
const WORD = /^(?:[\p{Script=Han}々〆ヶ]+\{[ぁ-ゖー]+\}|[ぁ-ゖァ-ヺー])+$/u;

/** "학교 교" → 훈 "학교" */
export function hunOf(hunum) {
  const t = hunum.replace(/[（(].*?[)）]/g, '').trim().split(/\s+/);
  return t.length > 1 ? t.slice(0, -1).join(' ') : t[0] || '';
}

// 받침을 뗀 마지막 음절 (쓸 → 쓰, 굽을 → 굽으) — 활용형을 느슨하게 찾기 위해
function dropFinal(s) {
  const last = s.codePointAt(s.length - 1) - 0xac00;
  if (last < 0 || last > 11171 || last % 28 === 0) return s;
  return s.slice(0, -1) + String.fromCodePoint(0xac00 + last - (last % 28));
}

/** 풀이 글자 수 (공백·[ ]·주석 모두 포함, 𠆢 같은 확장 한자도 한 글자로) */
export function storyLength(text) {
  return Array.from(text).length;
}

export function bracketed(text) {
  return [...text.matchAll(/\[([^\]]*)\]/g)].map((m) => m[1]);
}

/**
 * @param result 모델이 낸 JSON
 * @param kanji 표제자
 * @returns {{ general: string[], stories: string[][], words: string[][] }}
 */
export function check(result, kanji, max = STORY_MAX) {
  const general = [];
  const stories = (result.stories || []).map((s) => checkStory(s, result, kanji, max));
  if ((result.stories || []).length < 2) general.push('풀이 안이 2개보다 적습니다.');

  const words = (result.words || []).map((w) => {
    const out = [];
    if (!WORD.test((w.word || '').trim())) out.push('형식이 漢{かな}와 다릅니다.');
    out.push('사전 확인 필요 (읽기·뜻은 AI가 틀릴 수 있음)');
    return out;
  });
  if ((result.words || []).length !== 4) general.push(`단어가 ${(result.words || []).length}개입니다 (원고는 4개).`);
  return { general, stories, words };
}

function checkStory(s, result, kanji, max) {
  const warn = [];
  const text = s.text || '';
  const inText = bracketed(text);
  const len = storyLength(text);
  if (len > max) warn.push(`풀이가 ${len}자로, 제한(${max}자)을 넘습니다.`);
  if (!inText.length) warn.push('[ ]로 표시한 부수가 없습니다.');
  for (const x of inText) {
    if (x === kanji) warn.push(`표제자 ${x}에 [ ]를 달았습니다.`);
    else if (!HAN.test(x)) warn.push(`[${x}]: [ ] 안에는 부수 한자만 넣습니다.`);
  }

  // 훈이 문장 안에 들어갔는가 (느슨하게: 받침을 뗀 형태까지)
  const hun = hunOf(result.hunum || '');
  if (hun) {
    const plain = text.replace(/\[[^\]]*\]/g, '');
    const variants = [hun, dropFinal(hun)];
    if (hun.length >= 3) variants.push(hun.slice(0, -1));
    if (!variants.some((v) => v && plain.includes(v))) warn.push(`훈 '${hun}'이(가) 풀이에 보이지 않습니다.`);
  }
  return warn;
}

/** 원고에 붙여 넣기 쉬운 텍스트 */
export function manuscriptText(kanji, result, storyIndex = 0) {
  const s = (result.stories || [])[storyIndex] || { text: '' };
  const L = [];
  L.push(`${kanji} ${result.hunum || ''}`.trim());
  L.push(`音 ${(result.on || []).join('·') || '-'} / 訓 ${(result.kun || []).join('·') || '-'}`);
  L.push(`풀이: ${s.text}`);
  for (const w of result.words || []) L.push(`${w.word} ${w.meaning} [${w.hunum}]`);
  return L.join('\n');
}
