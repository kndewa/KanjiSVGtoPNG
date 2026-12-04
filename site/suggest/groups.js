// 짝 정보 모으기 — AI 없이 components.json(부품 뜻 사전)과 AnimCJK 분해로 결정적으로 계산
import { decompose } from './decompose.js';

const memo = new WeakMap();

// 책 표제자마다 AnimCJK 1단계 부품 (짝 무리 구성원 찾기용)
function headLevel1(data) {
  let m = memo.get(data);
  if (!m) {
    m = {};
    for (const h of Object.keys(data.heads)) m[h] = decompose(h, data.acjk).level1;
    memo.set(data, m);
  }
  return m;
}

/** 입력 문자열 → 부품 글자 목록 (공백·쉼표·+ 무시, 중복 제거) */
export function splitParts(text) {
  const out = [];
  for (const ch of text) {
    if (/[\s,，、・·+＋/]/u.test(ch)) continue;
    if (!out.includes(ch)) out.push(ch);
  }
  return out;
}

/**
 * 한 글자에 대한 기본 정보: 책 수록 여부, 자동 분해, 부품 입력칸의 기본값
 */
export function analyze(kanji, data) {
  const auto = decompose(kanji, data.acjk);
  const inBook = Object.prototype.hasOwnProperty.call(data.heads, kanji);
  const bookParts = inBook ? data.heads[kanji] : [];
  const defaultParts = inBook && bookParts.length ? [...new Set(bookParts)] : auto.level1;
  return { kanji, auto, inBook, bookParts, defaultParts };
}

/**
 * 짝 무리와 참고할 부품 뜻을 모은다.
 * @param info analyze() 결과
 * @param parts 사용자가 확정한 부품 목록
 */
export function gather(info, parts, data) {
  const { kanji, auto } = info;
  const level1 = headLevel1(data);

  // 짝 무리: 부품(자동 분해 1단계 + 사용자 부품) 중 책 표제자인 것 → 그 표제자의 부품으로 내려간다
  const groups = [];
  for (const g of [...new Set([...auto.level1, ...parts])]) {
    if (g === kanji || !data.heads[g] || !data.heads[g].length) continue;
    const gParts = [...new Set(data.heads[g])].filter((p) => p !== g);
    if (!gParts.length) continue;
    // 같은 무리 표제자: g 자신 + 자동 분해에 g가 들어 있는 표제자
    const members = Object.keys(data.heads).filter((h) => h === g || (h !== kanji && level1[h].includes(g)));
    const partNames = gParts.map((p) => ({
      char: p,
      names: (data.components[p] || [])
        .map((m) => ({ name: m.name, kanji: m.kanji.filter((k) => members.includes(k)) }))
        .filter((m) => m.kanji.length),
    }));
    groups.push({ head: g, parts: gParts, members, partNames });
  }

  // 참고할 부품 뜻: 구성 부품 → 짝 무리 부품 → 세부 분해 부품
  // (세부 분해는 원고에서 뜻이 정해지지 않은 부품만, 그 아래 부품 중 사전에 있는 것)
  const refs = [];
  const add = (char, role) => {
    if (refs.some((r) => r.char === char)) return;
    refs.push({ char, role, meanings: data.components[char] || [] });
  };
  for (const p of parts) add(p, '구성');
  for (const g of groups) for (const p of g.parts) add(p, `짝 무리 ${g.head}`);
  for (const p of parts) {
    if (data.components[p] || groups.some((g) => g.head === p)) continue;
    const sub = auto.level2[p] || decompose(p, data.acjk).level1;
    for (const q of sub) if (data.components[q]) add(q, `${p}의 세부`);
  }
  return { groups, refs };
}
