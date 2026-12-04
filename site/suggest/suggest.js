// 풀이 추천 탭 — Claude 호출, 결과와 자동 검사 (원고 데이터는 쓰지 않음)
import { decompose } from './decompose.js';
import { systemText, userText, feedbackText, chatPrompt, SCHEMA, STORY_MAX } from './prompt.js';
import { check, storyLength } from './checks.js';

const $ = (id) => document.getElementById(id);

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

// 키가 저장돼 있으면 설정과 'API 키 없이 쓰기'를 숨긴다 → 선생님 화면엔 한자 칸과 버튼만.
// 관리자(키를 넣어 준 사람)는 맨 아래 '관리자 설정' 링크로 다시 열 수 있다.
let adminOpen = false;
function refreshKeyState() {
  const has = !!store.get(KEY);
  keyState.textContent = has ? '저장된 키가 있어요.' : '저장된 키가 없어요.';
  keyInput.value = '';
  keyInput.placeholder = has ? '•••••••• (저장됨, 바꾸려면 새로 입력)' : 'sk-ant-…';
  $('s-settings').hidden = has && !adminOpen;
  $('s-nokey').hidden = has;
  $('s-admin').hidden = !has || adminOpen;
}
$('s-admin').addEventListener('click', () => {
  adminOpen = true;
  refreshKeyState();
  $('s-settings').open = true;
  $('s-settings').scrollIntoView({ behavior: 'smooth', block: 'start' });
});
$('s-key-save').addEventListener('click', () => {
  const v = keyInput.value.trim();
  if (!v) { keyState.textContent = '키를 입력해 주세요.'; return; }
  store.set(KEY, v);
  adminOpen = true; // 저장 확인 문구가 보이도록 이번에는 설정을 열어 둔다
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
// 풀이 글자 수 제한 (첫 화면 입력칸에서 바꿈, 비우면 기본값)
const MAX_KEY = 'kanji-suggest-story-max';
const maxInput = $('s-max');
const storyMax = () => {
  const n = parseInt(maxInput.value, 10);
  return n >= 10 && n <= 500 ? n : STORY_MAX;
};
maxInput.value = store.get(MAX_KEY) || STORY_MAX;
maxInput.addEventListener('change', () => {
  const n = storyMax();
  maxInput.value = n;
  store.set(MAX_KEY, String(n));
});

const currentModel = () => (modelSel.value === 'custom' ? modelCustom.value.trim() : modelSel.value);

// ── 데이터 (탭을 처음 열 때 한 번만) ─────────────────────────────────────
let dataPromise = null;
function loadData() {
  if (!dataPromise) {
    const get = (f, type) => fetch(`data/${f}`).then((r) => {
      if (!r.ok) throw new Error(`${f}: ${r.status}`);
      return type === 'json' ? r.json() : r.text();
    });
    dataPromise = Promise.all([get('acjk.json', 'json'), get('RULES.md', 'text')])
      .then(([acjk, rules]) => ({ acjk, rules }))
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

// ── 한자를 넣으면 바로 준비 ───────────────────────────────────────────
const kanjiInput = $('s-kanji');
const status = $('s-status');

let state = null; // { kanji, data, auto }
// 같은 한자로 주고받은 대화 (다시 추천 받을 때 앞의 추천과 선생님 의견을 함께 보냄)
let history = [];
let loadedFor = '';

async function prepare() {
  const ch = Array.from(kanjiInput.value.trim())[0] || '';
  if (ch === loadedFor) return state;
  loadedFor = ch;
  state = null;
  history = [];
  $('s-feedback').value = '';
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
  state = { kanji: ch, data, auto: decompose(ch, data.acjk) };
  return state;
}

kanjiInput.addEventListener('input', (e) => { if (!e.isComposing) prepare(); });
kanjiInput.addEventListener('compositionend', () => prepare());
kanjiInput.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) $('s-run').click(); });

// ── 질문 만들기 · Claude 호출 ───────────────────────────────────────────
function prompts() {
  const max = storyMax();
  return { system: systemText(state.data.rules, max), user: userText(state.kanji, state.auto, max) };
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
    history = [];
    showResult(JSON.parse(raw.slice(a, b + 1)), null);
    say(status, '', '');
  } catch {
    say(status, 'error', '답을 읽지 못했어요. 채팅의 답을 처음부터 끝까지 그대로 붙여 넣어 주세요.');
  }
});

const runBtn = $('s-run');
const againBtn = $('s-again-run');
const againStatus = $('s-again-status');

// 첫 추천: 대화를 새로 시작
runBtn.addEventListener('click', async () => {
  if (!(await ready())) return;
  await ask([{ role: 'user', content: prompts().user }], status, '추천을 만드는 중이에요… 30초~1분쯤 걸려요.');
});

// 다시 추천: 앞의 대화 + 선생님 의견
againBtn.addEventListener('click', async () => {
  if (!(await ready()) || !history.length) return;
  const fb = $('s-feedback').value.trim();
  const ok = await ask([...history, { role: 'user', content: feedbackText(fb, storyMax()) }], againStatus,
    '새 추천을 만드는 중이에요… 30초~1분쯤 걸려요.');
  if (ok) $('s-feedback').value = '';
});

async function ask(messages, box, waitText) {
  const key = store.get(KEY);
  if (!key) {
    $('s-settings').open = true;
    say(box, 'warn', '아래 설정에서 API 키를 먼저 저장해 주세요. 키가 없으면 맨 아래 "API 키 없이 쓰기"를 쓰세요.');
    return false;
  }
  const model = currentModel();
  if (!model) { $('s-settings').open = true; say(box, 'warn', '설정에서 모델 ID를 넣어 주세요.'); return false; }

  const { kanji } = state;
  runBtn.disabled = againBtn.disabled = true;
  const progress = showProgress(box, waitText);
  try {
    const msgOut = await callClaude(key, model, state.data.rules, messages, progress.event);
    const text = msgOut.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    const result = JSON.parse(text);
    if (state?.kanji !== kanji) return false; // 기다리는 사이 다른 글자로 바뀜
    history = [...messages, { role: 'assistant', content: text }];
    say(box, '', '');
    showResult(result, msgOut);
    return true;
  } catch (e) {
    say(box, 'error', explain(e));
    return false;
  } finally {
    progress.stop();
    runBtn.disabled = againBtn.disabled = false;
  }
}

// ── 진행 표시 ─────────────────────────────────────────────────────
// 실제 진행률은 알 수 없으므로 단계(보내는 중 → 생각 중 → 답 쓰는 중)와 쓴 답의 길이로 어림한다.
const ANSWER_CHARS = 1200; // 보통 답(JSON) 길이 어림값
function showProgress(box, waitText) {
  const bar = el('div', { class: 'bar' });
  const label = el('span', { class: 'label', text: waitText });
  const pct = el('span', { class: 'pct', text: '0%' });
  const meter = el('div', { class: 'meter', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0' }, bar);
  box.replaceChildren(el('div', { class: 'progress' },
    el('div', { class: 'progress-line' }, el('span', { class: 'spinner', 'aria-hidden': 'true' }), label, pct), meter));

  const t0 = Date.now();
  let stage = 'send', stageAt = t0, chars = 0, shown = 0;
  const STAGE = { send: '질문을 보내는 중', think: 'Claude가 생각하는 중', write: '답을 쓰는 중' };
  const tick = () => {
    const now = Date.now();
    const sec = (now - stageAt) / 1000;
    const target = stage === 'send' ? Math.min(8, 2 + sec * 2)
      : stage === 'think' ? 8 + 52 * (1 - Math.exp(-sec / 25))
      : 60 + 39 * Math.min(1, chars / ANSWER_CHARS);
    shown = Math.max(shown, Math.min(99, target)); // 뒤로 가지 않게
    const n = Math.floor(shown);
    bar.style.width = `${shown}%`;
    meter.setAttribute('aria-valuenow', String(n));
    label.textContent = `${STAGE[stage]}… (${Math.round((now - t0) / 1000)}초)`;
    pct.textContent = `${n}%`;
  };
  const timer = setInterval(tick, 250);
  tick();
  const setStage = (s) => { if (s !== stage) { stage = s; stageAt = Date.now(); tick(); } };
  return {
    event(ev) {
      if (ev.type === 'message_start') setStage('think');
      else if (ev.type === 'content_block_start') setStage(ev.content_block?.type === 'text' ? 'write' : 'think');
      else if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta') { chars += ev.delta.text.length; setStage('write'); }
    },
    stop() { clearInterval(timer); },
  };
}

async function callClaude(apiKey, model, rules, messages, onEvent = () => {}) {
  const { default: Anthropic } = await import('../vendor/anthropic-sdk.js');
  // 브라우저에서 바로 부름: SDK가 anthropic-dangerous-direct-browser-access 헤더를 붙인다
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 2 });
  const body = {
    model,
    max_tokens: 16000,
    thinking: { type: 'adaptive' },
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
    // 역할 + RULES.md + 출력 형식은 글자와 상관없이 같으므로 캐시 (5분 안에 다시 부르면 싸고 빠름)
    system: [{ type: 'text', text: systemText(rules, storyMax()), cache_control: { type: 'ephemeral' } }],
    messages,
  };
  // 스트리밍으로 받아 진행 단계를 화면에 보여 준다
  const run = (b) => {
    const stream = client.beta.messages.stream(b);
    stream.on('streamEvent', (ev) => onEvent(ev));
    return stream.finalMessage();
  };
  let res;
  try {
    // 모델이 혼잡하면 서버가 다른 모델로 대신 답하게 함
    res = await run({ ...body, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
  } catch (e) {
    if (e?.status === 400 && /fallback/i.test(e.message || '')) res = await run(body);
    else throw e;
  }
  if (res.stop_reason === 'refusal') throw new Error('REFUSAL');
  if (res.stop_reason === 'max_tokens') throw new Error('MAX_TOKENS');
  return res;
}

function explain(e) {
  if (e.message === 'REFUSAL') return '모델이 이 요청에 답하지 않았어요. 다시 눌러 보세요.';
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
  const { kanji } = state;
  const r = $('s-result');
  r.replaceChildren();
  const checks = check(result, kanji, storyMax());

  r.append(el('div', { class: 'head-entry' },
    el('span', { class: 'head-char cjk', text: kanji }),
    el('div', {},
      el('div', { class: 'head-hunum', text: result.hunum || '' }),
      el('div', { class: 'muted cjk', text: `音 ${(result.on || []).join('·') || '-'}　訓 ${(result.kun || []).join('·') || '-'}` }))));
  const general = warnList(checks.general);
  if (general) r.append(general);

  (result.stories || []).forEach((s, i) => {
    const copyBtn = el('button', { type: 'button', text: '풀이 복사' });
    copyBtn.addEventListener('click', async () => {
      const ok = await copyText(s.text);
      copyBtn.textContent = ok ? '복사했어요' : '복사 실패';
      setTimeout(() => { copyBtn.textContent = '풀이 복사'; }, 1500);
    });
    r.append(el('article', { class: `story${i === 0 ? ' first' : ''}` },
      el('h3', { text: i === 0 ? `안 ${i + 1} (추천)` : `안 ${i + 1}` }),
      storyText(s.text || ''),
      el('p', { class: 'basis', text: `근거: ${s.basis || '-'} · ${storyLength(s.text || '')}자` }),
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
  // 다시 추천은 API 키로 받은 결과에만 (채팅을 쓸 때는 채팅에 바로 말하면 됨)
  $('s-again').hidden = !apiMsg;
  say(againStatus, '', '');
  $('s-result-panel').hidden = false;
  $('s-result-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// 풀이 추천 탭을 열면 자료를 미리 불러 둔다 (탭 전환 자체는 tabs.js)
const preload = () => { if (location.hash === '#suggest') loadData().catch(() => {}); };
window.addEventListener('hashchange', preload);
preload();
