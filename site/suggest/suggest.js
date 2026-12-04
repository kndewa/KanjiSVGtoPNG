// 풀이 추천 탭 — 탭 전환, 부수·짝 무리 표시, Claude 호출, 결과와 자동 검사
import { analyze, gather, splitParts } from './groups.js';
import { systemText, userText, chatPrompt, SCHEMA } from './prompt.js';
import { check, manuscriptText } from './checks.js';

const $ = (id) => document.getElementById(id);

// ── 탭 ─────────────────────────────────────────────────────────────
const TABS = {
  strokes: { tab: $('tab-strokes'), view: $('view-strokes'), h1: '한자 획순 이미지 만들기', title: '한자 획순 이미지' },
  suggest: { tab: $('tab-suggest'), view: $('view-suggest'), h1: '한자 풀이 추천', title: '한자 풀이 추천' },
};
function showTab() {
  const name = location.hash === '#suggest' ? 'suggest' : 'strokes';
  for (const [k, t] of Object.entries(TABS)) {
    t.view.hidden = k !== name;
    t.tab.setAttribute('aria-selected', String(k === name));
    t.tab.classList.toggle('active', k === name);
  }
  document.querySelector('h1').textContent = TABS[name].h1;
  document.title = TABS[name].title;
  if (name === 'suggest') loadData().catch(() => {});
}

// ── 설정 (localStorage, 실패해도 무시) ──────────────────────────────────
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};
const KEY = 'kanji-suggest-api-key';
const MODEL = 'kanji-suggest-model';
const MODEL_CUSTOM = 'kanji-suggest-model-custom';

const keyInput = $('s-key');
const keyState = $('s-key-state');
const modelSel = $('s-model');
const modelCustom = $('s-model-custom');

function refreshKeyState() {
  const has = !!store.get(KEY);
  keyState.textContent = has ? '저장된 키가 있어요.' : '저장된 키가 없어요.';
  keyInput.value = '';
  keyInput.placeholder = has ? '•••••••• (저장됨, 바꾸려면 새로 입력)' : 'sk-ant-…';
}
$('s-key-save').addEventListener('click', () => {
  const v = keyInput.value.trim();
  if (!v) { keyState.textContent = '키를 입력해 주세요.'; return; }
  store.set(KEY, v);
  refreshKeyState();
});
$('s-key-clear').addEventListener('click', () => { store.del(KEY); refreshKeyState(); });
refreshKeyState();

const savedModel = store.get(MODEL);
if (savedModel && [...modelSel.options].some((o) => o.value === savedModel)) modelSel.value = savedModel;
modelCustom.value = store.get(MODEL_CUSTOM) || '';
const syncModel = () => { $('s-model-custom-wrap').hidden = modelSel.value !== 'custom'; };
modelSel.addEventListener('change', () => { store.set(MODEL, modelSel.value); syncModel(); });
modelCustom.addEventListener('change', () => store.set(MODEL_CUSTOM, modelCustom.value.trim()));
syncModel();
const currentModel = () => (modelSel.value === 'custom' ? modelCustom.value.trim() : modelSel.value);

// ── 데이터 (탭을 처음 열 때 한 번만) ─────────────────────────────────────
let dataPromise = null;
function loadData() {
  if (!dataPromise) {
    const get = (f, type) => fetch(`data/${f}`).then((r) => {
      if (!r.ok) throw new Error(`${f}: ${r.status}`);
      return type === 'json' ? r.json() : r.text();
    });
    dataPromise = Promise.all([get('acjk.json', 'json'), get('components.json', 'json'), get('RULES.md', 'text')])
      .then(([acjk, comp, rules]) => ({ acjk, components: comp.components, heads: comp.headword_parts, rules }))
      .catch((e) => { dataPromise = null; throw e; });
  }
  return dataPromise;
}

// ── 화면 도우미 ───────────────────────────────────────────────────────
function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else e.setAttribute(k, v);
  }
  for (const c of children) if (c != null) e.append(c);
  return e;
}
function say(box, kind, text) {
  box.replaceChildren();
  if (text) box.append(el('p', { class: kind, text }));
}
const short = (arr, max = 12) => (arr.length > max ? `${arr.slice(0, max).join('')} 외 ${arr.length - max}자` : arr.join(''));

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = el('textarea', { readonly: '' });
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch {}
    ta.remove();
    return ok;
  }
}

// ── 1단계: 한자를 넣으면 바로 부수 · 짝 무리를 채운다 ─────────────────────
const kanjiInput = $('s-kanji');
const hunumInput = $('s-hunum');
const partsInput = $('s-parts');
const status = $('s-status');

let state = null; // { data, info, parts, gathered }
let loadedFor = '';

async function prepare() {
  const ch = Array.from(kanjiInput.value.trim())[0] || '';
  if (ch === loadedFor) return state;
  loadedFor = ch;
  state = null;
  $('s-info').hidden = true;
  $('s-result-panel').hidden = true;
  say(status, '', '');
  if (!ch) return null;
  if (!/\p{Script=Han}/u.test(ch)) { say(status, 'warn', `"${ch}"는 한자가 아니에요.`); return null; }
  let data;
  try {
    data = await loadData();
  } catch (e) {
    loadedFor = '';
    say(status, 'error', `자료를 불러오지 못했어요. 새로고침(F5)해 주세요. (${e.message})`);
    return null;
  }
  if (loadedFor !== ch) return state; // 기다리는 사이 다른 글자로 바뀜
  const info = analyze(ch, data);
  state = { data, info, parts: info.defaultParts, gathered: null };
  partsInput.value = info.defaultParts.join(' ');
  $('s-inbook').hidden = !info.inBook;
  $('s-info').hidden = false;
  if (!info.defaultParts.length) say(status, 'warn', `${ch}의 부수를 찾지 못했어요. 부수 칸에 직접 넣어 주세요.`);
  updateParts();
  return state;
}

function updateParts() {
  if (!state) return;
  state.parts = splitParts(partsInput.value);
  state.gathered = gather(state.info, state.parts, state.data);
  renderGroups();
}

// 같은 무리(짝)가 있으면 그 무리에서 써 온 부수 이름만 짧게 보여 준다
function renderGroups() {
  const box = $('s-groups');
  box.replaceChildren();
  for (const g of state.gathered.groups) {
    const named = g.partNames.filter((p) => p.names.length);
    box.append(el('div', { class: 'group' },
      el('p', {}, el('b', { text: '같은 무리 ' }), el('span', { class: 'cjk', text: g.head }),
        ` (${short(g.members)})에서 써 온 이름 — 추천도 이 이름을 이어 써요`),
      named.length
        ? el('p', { class: 'group-names' }, ...named.flatMap((p, i) => [
          i ? ' · ' : '',
          el('span', { class: 'cjk part', text: p.char }), ` ${p.names.map((n) => n.name).join(' / ')}`]))
        : null));
  }
}

kanjiInput.addEventListener('input', (e) => { if (!e.isComposing) prepare(); });
kanjiInput.addEventListener('compositionend', () => prepare());
partsInput.addEventListener('input', updateParts);

// ── 2단계: 질문 만들기 · Claude 호출 ─────────────────────────────────────
function prompts() {
  const hunum = hunumInput.value.trim();
  return {
    system: systemText(state.data.rules),
    user: userText(state.info, state.parts, state.gathered, hunum),
    hunum,
  };
}

async function ready() {
  await prepare();
  if (!state) {
    if (!status.textContent) say(status, 'warn', '먼저 한자를 한 글자 넣어 주세요.');
    kanjiInput.focus();
  }
  return state;
}

$('s-copy').addEventListener('click', async () => {
  if (!(await ready())) return;
  const p = prompts();
  const ok = await copyText(chatPrompt(p.system, p.user));
  say(status, ok ? 'ok' : 'error', ok ? '질문을 복사했어요. Claude 채팅에 붙여 넣으세요.' : '복사하지 못했어요. 다시 눌러 주세요.');
});

$('s-paste-show').addEventListener('click', async () => {
  if (!(await ready())) return;
  const raw = $('s-paste').value;
  const a = raw.indexOf('{');
  const b = raw.lastIndexOf('}');
  try {
    showResult(JSON.parse(raw.slice(a, b + 1)), null);
    say(status, '', '');
  } catch {
    say(status, 'error', '답을 읽지 못했어요. 채팅의 답을 처음부터 끝까지 그대로 붙여 넣어 주세요.');
  }
});

const runBtn = $('s-run');
runBtn.addEventListener('click', async () => {
  if (!(await ready())) return;
  const key = store.get(KEY);
  if (!key) {
    $('s-settings').open = true;
    say(status, 'warn', '아래 설정에서 API 키를 먼저 저장해 주세요. 키가 없으면 맨 아래 "API 키 없이 쓰기"를 쓰세요.');
    return;
  }
  const model = currentModel();
  if (!model) { $('s-settings').open = true; say(status, 'warn', '설정에서 모델 ID를 넣어 주세요.'); return; }

  runBtn.disabled = true;
  say(status, 'ok', '추천을 만드는 중이에요… 30초~1분쯤 걸려요.');
  try {
    const p = prompts();
    const msgOut = await callClaude(key, model, p);
    const text = msgOut.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    showResult(JSON.parse(text), msgOut);
    say(status, '', '');
  } catch (e) {
    say(status, 'error', explain(e));
  } finally {
    runBtn.disabled = false;
  }
});

async function callClaude(apiKey, model, p) {
  const { default: Anthropic } = await import('../vendor/anthropic-sdk.js');
  // 브라우저에서 바로 부름: SDK가 anthropic-dangerous-direct-browser-access 헤더를 붙인다
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 2 });
  const body = {
    model,
    max_tokens: 16000,
    thinking: { type: 'adaptive' },
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
    // 역할 + RULES.md + 출력 형식은 글자와 상관없이 같으므로 캐시 (5분 안에 다시 부르면 싸고 빠름)
    system: [{ type: 'text', text: p.system, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: p.user }],
  };
  let res;
  try {
    // 모델이 혼잡하면 서버가 다른 모델로 대신 답하게 함
    res = await client.beta.messages.create({ ...body, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
  } catch (e) {
    if (e?.status === 400 && /fallback/i.test(e.message || '')) res = await client.beta.messages.create(body);
    else throw e;
  }
  if (res.stop_reason === 'refusal') throw new Error('REFUSAL');
  if (res.stop_reason === 'max_tokens') throw new Error('MAX_TOKENS');
  return res;
}

function explain(e) {
  if (e.message === 'REFUSAL') return '모델이 이 요청에 답하지 않았어요. 부수나 훈음을 바꿔 다시 해 보세요.';
  if (e.message === 'MAX_TOKENS') return '답이 너무 길어져 중간에 끊겼어요. 다시 눌러 보세요.';
  if (e instanceof SyntaxError) return '모델의 답을 JSON으로 읽지 못했어요. 다시 눌러 보세요.';
  switch (e?.status) {
    case 401: return 'API 키가 올바르지 않아요. 설정에서 키를 확인해 주세요.';
    case 403: return '이 키로는 이 모델을 쓸 수 없어요. 설정에서 모델을 바꿔 보세요.';
    case 404: return '모델 이름을 찾을 수 없어요. 설정의 모델을 확인해 주세요.';
    case 429: return '요청이 너무 많거나 사용 한도에 닿았어요. 잠시 뒤 다시 해 보세요.';
    case 529: case 503: return 'Anthropic 서버가 혼잡해요. 잠시 뒤 다시 해 보세요.';
    default: return `요청이 실패했어요: ${e?.message || e}`;
  }
}

// ── 결과 ───────────────────────────────────────────────────────
function storyText(text) {
  // [X] 부분을 강조해서 보여 준다
  const p = el('p', { class: 'story-text' });
  let last = 0;
  for (const m of text.matchAll(/\[([^\]]*)\]/g)) {
    p.append(text.slice(last, m.index), el('span', { class: 'mark cjk', text: `[${m[1]}]` }));
    last = m.index + m[0].length;
  }
  p.append(text.slice(last));
  return p;
}
const warnList = (items, cls = 'warn') =>
  (items.length ? el('ul', { class: `warnings ${cls}` }, ...items.map((w) => el('li', { text: w }))) : null);

function showResult(result, apiMsg) {
  const { kanji } = state.info;
  const r = $('s-result');
  r.replaceChildren();
  const checks = check(result, {
    kanji,
    hunum: hunumInput.value.trim(),
    groups: state.gathered.groups,
    components: state.data.components,
  });

  r.append(el('div', { class: 'head-entry' },
    el('span', { class: 'head-char cjk', text: kanji }),
    el('div', {},
      el('div', { class: 'head-hunum', text: result.hunum || '' }),
      el('div', { class: 'muted cjk', text: `音 ${(result.on || []).join('·') || '-'}　訓 ${(result.kun || []).join('·') || '-'}` }))));
  const general = warnList(checks.general);
  if (general) r.append(general);

  (result.stories || []).forEach((s, i) => {
    const comps = el('ul', { class: 'comps' },
      ...(s.components || []).map((c) => el('li', {}, el('span', { class: 'cjk part', text: c.char }), ` ${c.name}`)));
    const copyBtn = el('button', { type: 'button', text: '이 안으로 원고 복사' });
    copyBtn.addEventListener('click', async () => {
      const ok = await copyText(manuscriptText(kanji, result, i));
      copyBtn.textContent = ok ? '복사했어요' : '복사 실패';
      setTimeout(() => { copyBtn.textContent = '이 안으로 원고 복사'; }, 1500);
    });
    r.append(el('article', { class: `story${i === 0 ? ' first' : ''}` },
      el('h3', { text: i === 0 ? `안 ${i + 1} (추천)` : `안 ${i + 1}` }),
      storyText(s.text || ''),
      el('p', { class: 'basis', text: `근거: ${s.basis || '-'}` }),
      comps,
      warnList(checks.stories[i]),
      copyBtn));
  });

  if ((result.words || []).length) {
    r.append(el('h3', { text: '사용례 단어' }));
    r.append(el('ul', { class: 'words' }, ...(result.words || []).map((w, i) =>
      el('li', {},
        el('span', { class: 'cjk word', text: w.word }), ` ${w.meaning} `,
        el('span', { class: 'muted', text: `[${w.hunum}]` }),
        warnList(checks.words[i], 'small')))));
  }
  if ((result.notes || []).length) {
    r.append(el('h3', { text: '검토 메모' }), el('ul', { class: 'notes' }, ...result.notes.map((n) => el('li', { text: n }))));
  }
  if (apiMsg) {
    const u = apiMsg.usage || {};
    r.append(el('p', { class: 'usage', text:
      `모델 ${apiMsg.model} · 입력 ${u.input_tokens ?? '-'} + 캐시 읽기 ${u.cache_read_input_tokens ?? 0} + 캐시 저장 ${u.cache_creation_input_tokens ?? 0} 토큰 · 출력 ${u.output_tokens ?? '-'} 토큰` }));
  }
  $('s-result-panel').hidden = false;
  $('s-result-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// 모든 준비가 끝난 뒤 탭을 맞춘다 (#suggest 로 바로 열어도 동작하게)
window.addEventListener('hashchange', showTab);
showTab();
