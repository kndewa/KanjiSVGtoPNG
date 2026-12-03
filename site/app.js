import { parseStrokes, renderStrip, canvasToPngBlob, WEIGHTS, weightOf } from './render.js';

const $ = (id) => document.getElementById(id);
const input = $('input');
const makeBtn = $('make');
const zipBtn = $('zip');
const allBtn = $('all');
const message = $('message');
const resultsPanel = $('results-panel');
const results = $('results');

let available = null; // Set<number> 지원 글자 코드
let current = [];     // { char, strokes, level, blob, url, card, token }

// ── 크기·두께 선택 (마지막 선택 기억, 실패해도 무시) ─────────────────────
function rememberRadio(name, key) {
  try {
    const saved = localStorage.getItem(key);
    const radio = saved !== null && document.querySelector(`input[name="${name}"][value="${saved}"]`);
    if (radio) radio.checked = true;
  } catch {}
  document.querySelectorAll(`input[name="${name}"]`).forEach((r) =>
    r.addEventListener('change', () => { try { localStorage.setItem(key, r.value); } catch {} }));
}
rememberRadio('size', 'kanji-png-size');
rememberRadio('weight', 'kanji-png-weight');

const selectedSize = () => Number(document.querySelector('input[name="size"]:checked').value);
const selectedLevel = () => Number(document.querySelector('input[name="weight"]:checked').value);

// 이미 만든 결과가 있으면 크기·두께를 바꾸는 즉시 다시 그린다
document.querySelectorAll('input[name="size"]').forEach((r) =>
  r.addEventListener('change', () => current.forEach(rerender)));
document.querySelectorAll('input[name="weight"]').forEach((r) =>
  r.addEventListener('change', () => {
    const level = selectedLevel();
    for (const e of current) {
      e.level = level;
      if (e.card.select) e.card.select.value = String(level);
      rerender(e);
    }
  }));

// ── 데이터 ─────────────────────────────────────────────────────────
async function loadIndex() {
  if (!available) {
    const res = await fetch('data/chars.json');
    if (!res.ok) throw new Error('글자 목록을 불러오지 못했어요.');
    available = new Set(await res.json());
  }
  return available;
}

async function loadStrokes(char) {
  const res = await fetch(`data/${char.codePointAt(0)}.svg`);
  if (!res.ok) throw new Error('획순 데이터를 불러오지 못했어요.');
  return parseStrokes(await res.text());
}

// 입력 문자열 → { chars: 지원 글자(중복 제거, 순서 유지), missing: 지원 안 되는 글자 }
function splitInput(text, index) {
  const chars = [];
  const missing = [];
  const seen = new Set();
  for (const ch of text) {
    if (/[\p{Z}\p{P}\p{Cc}]/u.test(ch)) continue; // 공백·문장부호 무시
    if (seen.has(ch)) continue;
    seen.add(ch);
    (index.has(ch.codePointAt(0)) ? chars : missing).push(ch);
  }
  return { chars, missing };
}

// ── 화면 ───────────────────────────────────────────────────────────
function showMessages(items) {
  message.replaceChildren(...items.map(([cls, text]) => {
    const p = document.createElement('p');
    p.className = cls;
    p.textContent = text;
    return p;
  }));
}

function clearResults() {
  for (const r of current) if (r.url) URL.revokeObjectURL(r.url);
  current = [];
  results.replaceChildren();
}

function downloadBlob(blob, filename) {
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function makeCard(entry) {
  const li = document.createElement('li');
  li.className = 'card';

  const head = document.createElement('div');
  const c = document.createElement('div');
  c.className = 'char';
  c.textContent = entry.char;
  const meta = document.createElement('div');
  meta.className = 'meta';
  meta.textContent = '만드는 중…';
  head.append(c, meta);

  const preview = document.createElement('div');
  preview.className = 'preview';
  const img = document.createElement('img');
  img.alt = `${entry.char} 획순 이미지`;
  img.hidden = true;
  preview.append(img);

  const tools = document.createElement('div');
  tools.className = 'tools';
  const label = document.createElement('label');
  label.className = 'weight';
  label.append('두께 ');
  const select = document.createElement('select');
  select.setAttribute('aria-label', `${entry.char} 선 두께`);
  for (const w of WEIGHTS) {
    const o = document.createElement('option');
    o.value = String(w.level);
    o.textContent = w.label;
    select.append(o);
  }
  select.value = String(entry.level);
  select.disabled = true;
  select.addEventListener('change', () => {
    entry.level = Number(select.value);
    rerender(entry);
  });
  label.append(select);

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'download';
  btn.textContent = '내려받기';
  btn.disabled = true;
  btn.addEventListener('click', () => entry.blob && downloadBlob(entry.blob, `${entry.char}.png`));

  tools.append(label, btn);
  li.append(head, preview, tools);
  results.append(li);
  return { li, meta, img, preview, select, btn };
}

// 현재 크기·이 글자의 두께로 그림을 (다시) 만든다. 도중에 설정이 또 바뀌면 이전 결과는 버림.
async function rerender(entry) {
  if (!entry.strokes) return;
  const token = ++entry.token;
  const canvas = renderStrip(entry.strokes, selectedSize(), weightOf(entry.level));
  const blob = await canvasToPngBlob(canvas);
  if (token !== entry.token) return;
  if (entry.url) URL.revokeObjectURL(entry.url);
  entry.blob = blob;
  entry.url = URL.createObjectURL(blob);
  const { card } = entry;
  card.img.src = entry.url;
  card.img.hidden = false;
  card.meta.textContent = `${entry.strokes.length}획`;
  card.select.disabled = false;
  card.btn.disabled = false;
  card.li.classList.toggle('custom', entry.level !== selectedLevel());
}

async function make() {
  makeBtn.disabled = true;
  try {
    let index;
    try {
      index = await loadIndex();
    } catch (e) {
      showMessages([['error', e.message + ' 인터넷 연결을 확인하고 다시 시도해 주세요.']]);
      return;
    }

    const { chars, missing } = splitInput(input.value, index);
    const msgs = [];
    if (missing.length) {
      msgs.push(['warn', `다음 글자는 아직 지원하지 않아서 건너뛰었어요: ${missing.join(' ')}`]);
    }
    if (!chars.length) {
      if (!missing.length) msgs.push(['warn', '먼저 위 칸에 한자를 입력해 주세요.']);
      showMessages(msgs);
      return;
    }
    showMessages(msgs);

    clearResults();
    resultsPanel.hidden = false;
    zipBtn.disabled = true;
    allBtn.disabled = true;

    let failed = 0;
    for (const char of chars) {
      const entry = { char, strokes: null, level: selectedLevel(), blob: null, url: null, token: 0 };
      entry.card = makeCard(entry);
      current.push(entry);
      try {
        entry.strokes = await loadStrokes(char);
        await rerender(entry);
      } catch (e) {
        failed++;
        entry.strokes = null;
        entry.card.li.classList.add('failed');
        entry.card.meta.textContent = '실패';
        entry.card.preview.textContent = '이 글자는 그림을 만들지 못했어요.';
        console.error(char, e);
      }
    }

    const ok = current.filter((r) => r.blob).length;
    zipBtn.disabled = ok === 0;
    allBtn.disabled = ok === 0;
    msgs.push(['ok', `${ok}개 완성했어요.` + (failed ? ` (${failed}개 실패)` : '')]);
    showMessages(msgs);
    resultsPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } finally {
    makeBtn.disabled = false;
  }
}

// ── 한꺼번에 내려받기 ───────────────────────────────────────────────
async function downloadZip() {
  const done = current.filter((r) => r.blob);
  if (!done.length) return;
  zipBtn.disabled = true;
  const original = zipBtn.textContent;
  zipBtn.textContent = '압축하는 중…';
  try {
    const zip = new JSZip();
    done.forEach((r) => zip.file(`${r.char}.png`, r.blob));
    // PNG는 이미 압축되어 있으므로 다시 압축하지 않음 (빠름)
    const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
    const first = done[0].char;
    downloadBlob(blob, done.length === 1 ? `획순_${first}.zip` : `획순_${first}외${done.length - 1}자.zip`);
  } finally {
    zipBtn.textContent = original;
    zipBtn.disabled = false;
  }
}

// 압축 없이 PNG를 하나씩 모두 내려받기 (브라우저가 한꺼번에 막지 않도록 조금씩 간격을 둠)
async function downloadAll() {
  const done = current.filter((r) => r.blob);
  if (!done.length) return;
  allBtn.disabled = true;
  const original = allBtn.textContent;
  try {
    for (let i = 0; i < done.length; i++) {
      allBtn.textContent = `받는 중… (${i + 1}/${done.length})`;
      downloadBlob(done[i].blob, `${done[i].char}.png`);
      await new Promise((r) => setTimeout(r, 400));
    }
  } finally {
    allBtn.textContent = original;
    allBtn.disabled = false;
  }
}

makeBtn.addEventListener('click', make);
allBtn.addEventListener('click', downloadAll);
zipBtn.addEventListener('click', downloadZip);
input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) make();
});
