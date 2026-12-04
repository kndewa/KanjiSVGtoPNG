// AnimCJK "acjk" 분해 표기 해석
// 형식 (animCJK README "Decomposition system"):
//   글자 + 획수            → 더 쪼개지지 않은 부품 (예: 交6)
//   글자 + 구조문자 …       → 그 글자의 분해 (예: 校⿰木.4交6)
//   구조문자만 …           → 이름 없는 부품 (예: ⿱⿳艹3⺫5冖2夕.3)
//   .   부수 표시          (木.4)
//   :   갈라진 부품, 뒤에 a~z 구분자 가능 (丁:1 … 丁:1, 八:a1)
//   ::  두 부품이 획을 나눠 가짐 (𠀉::彐:1)
//   ~   두 글자가 한 부품 (舌~𠮷 : 앞은 의미, 뒤는 모양)

const IDS_ARITY = { '⿰': 2, '⿱': 2, '⿲': 3, '⿳': 3, '⿴': 2, '⿵': 2, '⿶': 2, '⿷': 2, '⿸': 2, '⿹': 2, '⿺': 2, '⿻': 2 };

/**
 * acjk 문자열을 트리로 읽는다.
 * 노드: { char: string|null, alt: string|null, radical: bool, split: bool, children: 노드[] }
 */
export function parseAcjk(src) {
  const s = Array.from(src);
  let i = 0;
  const peek = () => s[i];
  const isDigit = (c) => c >= '0' && c <= '9';

  // 원본 데이터에 부품 수가 모자란 항목이 몇 개 있어서(예: 学⿳𰃮5子.3), 끝에 닿으면 읽은 데까지만 쓴다
  function node() {
    const c = s[i++];
    if (c === undefined) return null;
    if (IDS_ARITY[c]) {
      const children = [];
      for (let k = 0; k < IDS_ARITY[c] && i < s.length; k++) {
        const ch = node();
        if (ch) children.push(ch);
      }
      return { char: null, alt: null, radical: false, split: false, children };
    }
    const n = { char: c, alt: null, radical: false, split: false, children: [] };
    if (peek() === '~') { i++; n.alt = s[i++]; }           // 의미 글자 ~ 모양 글자
    if (peek() === '.') { i++; n.radical = true; }
    if (peek() === ':') {
      i++;
      n.split = true;
      if (peek() === ':') { i++; node(); return n; }        // 겹친 획: 뒤 부품 조각을 읽고 버림
      if (peek() >= 'a' && peek() <= 'z') i++;
    }
    if (isDigit(peek())) {
      while (isDigit(peek())) i++;
    } else if (IDS_ARITY[peek()]) {
      n.children = [node()];                                // 이 글자의 분해
    }
    return n;
  }

  const tree = node();
  return tree;
}

// 노드가 나타내는 글자: 일본어 글꼴 모양 기준이라 ~ 뒤(모양) 글자를 우선 (RULES 3-6)
const shown = (n) => n.alt || n.char;

// 분해 노드(구조문자 노드)의 바로 아래 부품 글자들. 이름 없는 부품은 그 안으로 들어간다.
function partsOf(decomp, out) {
  for (const ch of decomp.children) {
    if (ch.char) out.push({ char: shown(ch), node: ch });
    else partsOf(ch, out);
  }
  return out;
}

/**
 * 한 글자의 1단계 부품과 2단계 부품.
 * @param {string} kanji
 * @param {Record<string,string>} acjkMap 글자 → acjk
 * @returns {{ level1: string[], level2: Record<string,string[]>, raw: string|null }}
 */
export function decompose(kanji, acjkMap) {
  const raw = acjkMap[kanji] || null;
  if (!raw) return { level1: [], level2: {}, raw };
  const tree = parseAcjk(raw);
  const decomp = tree.children[0];
  if (!decomp) return { level1: [], level2: {}, raw };

  const first = dedupe(partsOf(decomp.char ? { children: [decomp] } : decomp, []));
  const level2 = {};
  for (const { char, node } of first) {
    let sub = [];
    if (node.children[0]) {
      sub = partsOf(node.children[0].char ? { children: node.children } : node.children[0], []).map((p) => p.char);
    } else if (char !== kanji && acjkMap[char]) {
      sub = decompose(char, { [char]: acjkMap[char] }).level1;
    }
    sub = [...new Set(sub)].filter((c) => c !== char);
    if (sub.length) level2[char] = sub;
  }
  return { level1: first.map((p) => p.char), level2, raw };
}

// 갈라진 부품(丁:1 … 丁:1)은 한 번만
function dedupe(parts) {
  const seen = new Set();
  return parts.filter((p) => (seen.has(p.char) ? false : (seen.add(p.char), true)));
}
