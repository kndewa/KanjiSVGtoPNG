// 풀이 추천 설정 비교 (개발용, 사이트와 무관)
//   ANTHROPIC_API_KEY=... node scripts/compare-suggest.mjs [한자들] [설정들]
//   예) node scripts/compare-suggest.mjs 校鳩休警然 sonnet:low,sonnet:medium,sonnet:high,opus:medium
//
// 사이트(site/suggest/)와 똑같은 질문·요청 설정으로 Claude를 불러,
// 결과·형식 검사·토큰·비용·걸린 시간을 compare-out/report.html 한 장에 나란히 정리한다.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'compare-out');

// site/ 의 브라우저용 모듈을 그대로 불러 쓴다 (package.json 이 commonjs 라 data: URL 로)
const dataUrl = (src) => `data:text/javascript;base64,${Buffer.from(src).toString('base64')}`;
const load = (rel, deps = {}) => {
  let src = fs.readFileSync(path.join(root, rel), 'utf8');
  for (const [spec, url] of Object.entries(deps)) src = src.split(`'${spec}'`).join(`'${url}'`);
  return import(dataUrl(src));
};
const promptUrl = dataUrl(fs.readFileSync(path.join(root, 'site/suggest/prompt.js'), 'utf8'));
const { systemText, userText, SCHEMA } = await import(promptUrl);
const { check } = await load('site/suggest/checks.js', { './prompt.js': promptUrl });
const { decompose } = await load('site/suggest/decompose.js');
const { default: Anthropic } = await load('site/vendor/anthropic-sdk.js');

const MODELS = { sonnet: 'claude-sonnet-5-5', opus: 'claude-opus-5-5' };
// 100만 토큰당 달러: 입력, 캐시 쓰기(5분), 캐시 읽기, 출력
const PRICE = {
  'claude-sonnet-5-5': { in: 2, write: 2.5, read: 0.1, out: 10 },
  'claude-opus-5-5': { in: 4, write: 5, read: 0.2, out: 20 },
};

const kanji = Array.from(process.argv[2] || '校鳩休警然');
const configs = (process.argv[3] || 'sonnet:low,sonnet:medium,sonnet:high,opus:medium').split(',').map((c) => {
  const [m, effort] = c.split(':');
  return { label: c, model: MODELS[m] || m, effort };
});
if (!process.env.ANTHROPIC_API_KEY) {
  console.error('ANTHROPIC_API_KEY 환경 변수가 없습니다.');
  process.exit(1);
}

const acjk = {};
for (const line of fs.readFileSync(path.join(root, 'animcjk', 'dictionaryJa.txt'), 'utf8').split('\n')) {
  if (!line.trim()) continue;
  const e = JSON.parse(line);
  if (e.character && e.acjk) acjk[e.character] = e.acjk;
}
const system = systemText(fs.readFileSync(path.join(root, 'handoff', 'RULES.md'), 'utf8'));
const client = new Anthropic({ maxRetries: 2 });

async function run(k, cfg) {
  const t0 = Date.now();
  const res = await client.beta.messages.create({
    model: cfg.model,
    max_tokens: 16000,
    thinking: { type: 'adaptive' },
    output_config: { effort: cfg.effort, format: { type: 'json_schema', schema: SCHEMA } },
    system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: userText(k, decompose(k, acjk)) }],
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
  });
  const sec = (Date.now() - t0) / 1000;
  if (res.stop_reason === 'refusal') return { k, cfg, sec, error: 'refusal' };
  const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  const u = res.usage;
  const p = PRICE[res.model] || PRICE[cfg.model];
  const cost = p
    ? ((u.input_tokens * p.in) + ((u.cache_creation_input_tokens || 0) * p.write) +
       ((u.cache_read_input_tokens || 0) * p.read) + (u.output_tokens * p.out)) / 1e6
    : null;
  const result = JSON.parse(text);
  return { k, cfg, sec, model: res.model, usage: u, cost, result, checks: check(result, k) };
}

const rows = [];
for (const k of kanji) {
  for (const cfg of configs) {
    process.stdout.write(`${k} ${cfg.label} … `);
    try {
      const r = await run(k, cfg);
      rows.push(r);
      console.log(r.error || `${r.sec.toFixed(0)}초, 출력 ${r.usage.output_tokens}토큰, $${r.cost?.toFixed(4)}`);
    } catch (e) {
      rows.push({ k, cfg, error: e.message });
      console.log('실패:', e.message);
    }
  }
}

fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(rows, null, 1));

// ── 보고서 ──
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const mark = (s) => esc(s).replace(/\[([^\]]*)\]/g, '<b class="m">[$1]</b>');
const cell = (r) => {
  if (r.error) return `<td class="err">${esc(r.error)}</td>`;
  const warns = [...r.checks.general, ...r.checks.stories.flat()];
  return `<td>
    <div class="meta">${r.sec.toFixed(0)}초 · 출력 ${r.usage.output_tokens} · 캐시 읽기 ${r.usage.cache_read_input_tokens || 0} · <b>$${r.cost?.toFixed(4)}</b></div>
    <div class="hun">${esc(r.result.hunum)} <span>音 ${esc(r.result.on.join('·'))} 訓 ${esc(r.result.kun.join('·'))}</span></div>
    <ol>${r.result.stories.map((s) => `<li>${mark(s.text)}<div class="basis">${esc(s.basis)}</div></li>`).join('')}</ol>
    <ul class="words">${r.result.words.map((w) => `<li>${esc(w.word)} ${esc(w.meaning)} <span>[${esc(w.hunum)}]</span></li>`).join('')}</ul>
    ${warns.length ? `<ul class="warn">${warns.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
  </td>`;
};
const totals = configs.map((c) => {
  const rs = rows.filter((r) => r.cfg.label === c.label && !r.error);
  const sum = rs.reduce((a, r) => a + (r.cost || 0), 0);
  return `<th>${esc(c.label)}<div class="meta">평균 $${(sum / (rs.length || 1)).toFixed(4)} / 글자 · 평균 ${(rs.reduce((a, r) => a + r.sec, 0) / (rs.length || 1)).toFixed(0)}초</div></th>`;
});
const html = `<!doctype html><meta charset="utf-8"><title>풀이 추천 설정 비교</title>
<style>body{font-family:"Noto Sans KR","Noto Sans CJK JP",sans-serif;margin:16px;font-size:15px}table{border-collapse:collapse;width:100%}
td,th{border:1px solid #ddd;padding:8px;vertical-align:top;text-align:left}th{background:#f6f4ef}.k{font-size:40px;text-align:center}
.m{color:#b3261e}.meta{color:#777;font-size:13px;font-weight:400}.hun{font-weight:700}.hun span,.words span{color:#777;font-weight:400}
.basis{color:#777;font-size:13px}.warn{background:#fff4e0;color:#7a4b00;font-size:13px}.err{color:#b3261e}ol,ul{padding-left:20px;margin:6px 0}</style>
<h1>풀이 추천 설정 비교</h1>
<table><tr><th></th>${totals.join('')}</tr>
${kanji.map((k) => `<tr><td class="k">${esc(k)}</td>${configs.map((c) => cell(rows.find((r) => r.k === k && r.cfg.label === c.label))).join('')}</tr>`).join('\n')}
</table>`;
fs.writeFileSync(path.join(out, 'report.html'), html);
console.log(`\n보고서: ${path.join(out, 'report.html')}`);
const all = rows.filter((r) => !r.error).reduce((a, r) => a + (r.cost || 0), 0);
console.log(`이번 비교 총비용: $${all.toFixed(3)}`);
