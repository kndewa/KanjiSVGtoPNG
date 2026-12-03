import { parseStrokes, renderStrip, canvasToPngBlob } from './render.js';

const $ = (id) => document.getElementById(id);
const input = $('input');
const makeBtn = $('make');
const zipBtn = $('zip');
const allBtn = $('all');
const message = $('message');
const resultsPanel = $('results-panel');
const results = $('results');

const SIZE_KEY = 'kanji-png-size';
let available = null; // Set<number> 지원 글자 코드
let current = [];     // { char, blob, url }

// 마지막으로 고른 크기 기억 (실패해도 무시)
try {
  const saved = localStorage.getItem(SIZE_KEY);
  const radio = saved && document.querySelector(`input[name="size"][value="${saved}"]`);
  if (radio) radio.checked = true;
} catch {}
document.querySelectorAll('input[name="size"]').forEach((r) =>
  r.addEventListener('change', () => { try { localStorage.setItem(SIZE_KEY, r.value); } catch {} }));

async function loadIndex() {
  if (!available) {
    const res = await fetch('data/chars.json');
    if (!res.ok) throw new Error('글자 목록을 불러오지 못했어요.');
    available = new Set(await res.json());
  }
  return available;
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

function makeCard(char) {
  const li = document.createElement('li');
  li.className = 'card';
  const head = document.createElement('div');
  const c = document.createElement('div');
  c.className = 'char';
  c.textContent = char;
  const meta = document.createElement('div');
  meta.className = 'meta';
  meta.textContent = '만드는 중…';
  head.append(c, meta);
  const preview = document.createElement('div');
  preview.className = 'preview';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'download';
  btn.textContent = '내려받기';
  btn.disabled = true;
  li.append(head, preview, btn);
  results.append(li);
  return { li, meta, preview, btn };
}

async function renderChar(char, size) {
  const code = char.codePointAt(0);
  const res = await fetch(`data/${code}.svg`);
  if (!res.ok) throw new Error('획순 데이터를 불러오지 못했어요.');
  const strokes = parseStrokes(await res.text());
  const canvas = renderStrip(strokes, size);
  const blob = await canvasToPngBlob(canvas);
  return { strokes: strokes.length, blob };
}

async function make() {
  const text = input.value;
  const size = Number(document.querySelector('input[name="size"]:checked').value);

  makeBtn.disabled = true;
  try {
    let index;
    try {
      index = await loadIndex();
    } catch (e) {
      showMessages([['error', e.message + ' 인터넷 연결을 확인하고 다시 시도해 주세요.']]);
      return;
    }

    const { chars, missing } = splitInput(text, index);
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
      const card = makeCard(char);
      const entry = { char, blob: null, url: null };
      current.push(entry);
      try {
        const { strokes, blob } = await renderChar(char, size);
        entry.blob = blob;
        entry.url = URL.createObjectURL(blob);
        card.meta.textContent = `${strokes}획`;
        const img = document.createElement('img');
        img.src = entry.url;
        img.alt = `${char} 획순 이미지`;
        card.preview.append(img);
        card.btn.disabled = false;
        card.btn.addEventListener('click', () => downloadBlob(blob, `${char}.png`));
      } catch (e) {
        failed++;
        card.li.classList.add('failed');
        card.meta.textContent = '실패';
        card.preview.textContent = '이 글자는 그림을 만들지 못했어요.';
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
