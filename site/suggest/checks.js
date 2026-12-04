// 자동 검사 — 경고만 하고 막지 않는다 (TASK.md "자동 검사")

const HAN = /^[\p{Script=Han}⺀-⿟㇀-㇯\u{20000}-\u{3FFFF}]+$/u;
const WORD = /^(?:[\p{Script=Han}々〆ヶ]+\{[ぁ-ゖー]+\}|[ぁ-ゖァ-ヺー])+$/u;

/** "삿갓 두" → 음 "두" (괄호 설명은 뺀다: "굽을 을(乙의 변형)") */
export function eumOf(name) {
  const t = name.replace(/[（(].*?[)）]/g, '').trim().split(/\s+/);
  return t.length > 1 ? t[t.length - 1] : '';
}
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

export function bracketed(text) {
  return [...text.matchAll(/\[([^\]]*)\]/g)].map((m) => m[1]);
}

/**
 * @param result 모델이 낸 JSON
 * @param ctx { kanji, hunum(사용자 입력 또는 ''), groups(gather 결과), components(부품 뜻 사전) }
 * @returns {{ general: string[], stories: string[][], words: string[][] }}
 */
export function check(result, ctx) {
  const general = [];
  const stories = (result.stories || []).map((s, i) => checkStory(s, i, result, ctx));
  if ((result.stories || []).length < 2) general.push('풀이 안이 2개보다 적습니다.');

  // 짝 무리가 있는데 첫째 안이 무리의 이름을 안 썼는가
  const first = (result.stories || [])[0];
  if (first) {
    for (const g of ctx.groups) {
      for (const p of g.partNames) {
        if (!p.names.length) continue;
        const allowed = p.names.map((n) => n.name);
        const used = (first.components || []).find((c) => c.char === p.char);
        if (!used) {
          stories[0].push(`짝 무리 ${g.head}의 ${p.char}(${allowed.join('/')})가 첫째 안에 없습니다.`);
        } else if (!allowed.includes(used.name.trim())) {
          stories[0].push(`짝 무리 ${g.head}에서는 ${p.char}를 '${allowed.join("' / '")}'(으)로 썼는데 첫째 안은 '${used.name}'입니다.`);
        }
      }
    }
  }

  const words = (result.words || []).map((w) => {
    const out = [];
    if (!WORD.test((w.word || '').trim())) out.push('형식이 漢{かな}와 다릅니다.');
    out.push('사전 확인 필요 (읽기·뜻은 AI가 틀릴 수 있음)');
    return out;
  });
  if ((result.words || []).length !== 4) general.push(`단어가 ${(result.words || []).length}개입니다 (원고는 4개).`);
  return { general, stories, words };
}

function checkStory(s, i, result, ctx) {
  const warn = [];
  const text = s.text || '';
  const inText = bracketed(text);
  const comps = (s.components || []).map((c) => c.char);

  for (const x of inText) {
    if (x === ctx.kanji) warn.push(`표제자 ${x}에 [ ]를 달았습니다.`);
    else if (!HAN.test(x)) warn.push(`[${x}]: [ ] 안에는 한자 부품만 넣습니다.`);
    else if (!comps.includes(x)) warn.push(`[${x}]가 구성 칸에 없습니다.`);
  }
  for (const c of comps) {
    if (!inText.includes(c)) warn.push(`구성 칸의 ${c}가 풀이에 [${c}]로 나오지 않습니다.`);
  }

  // 훈이 문장 안에 들어갔는가 (느슨하게: 받침을 뗀 형태까지)
  const hun = hunOf(ctx.hunum || result.hunum || '');
  if (hun) {
    const plain = text.replace(/\[[^\]]*\]/g, '');
    const variants = [hun, dropFinal(hun)];
    if (hun.length >= 3) variants.push(hun.slice(0, -1));
    if (!variants.some((v) => v && plain.includes(v))) warn.push(`훈 '${hun}'이(가) 풀이에 보이지 않습니다.`);
  }

  // 구성 칸 이름의 음이 원고에서 쓴 음과 같은가 (RULES 5)
  for (const c of s.components || []) {
    const known = [...new Set((ctx.components[c.char] || []).map((m) => eumOf(m.name)).filter(Boolean))];
    const eum = eumOf(c.name || '');
    if (!eum) warn.push(`${c.char} '${c.name}': "훈 음" 형식이 아닙니다.`);
    else if (known.length && !known.includes(eum)) warn.push(`${c.char} '${c.name}': 음이 원고(${known.join('/')})와 다릅니다.`);
  }
  return warn;
}

/** 원고에 붙여 넣기 쉬운 텍스트 */
export function manuscriptText(kanji, result, storyIndex = 0) {
  const s = (result.stories || [])[storyIndex] || { text: '', components: [] };
  const L = [];
  L.push(`${kanji} ${result.hunum || ''}`.trim());
  L.push(`音 ${(result.on || []).join('·') || '-'} / 訓 ${(result.kun || []).join('·') || '-'}`);
  L.push(`구성: ${(s.components || []).map((c) => `${c.char} ${c.name}`).join(' · ')}`);
  L.push(`풀이: ${s.text}`);
  for (const w of result.words || []) L.push(`${w.word} ${w.meaning} [${w.hunum}]`);
  return L.join('\n');
}
