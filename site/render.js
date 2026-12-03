// 획순 가로 띠 PNG 렌더러 (기존 conversion_grey.js와 같은 결과를 브라우저에서 생성)
//
// 출력 형식: 획 수 N개만큼 정사각형 칸을 가로로 이어 붙인 한 장.
// i번째 칸 = 흰 배경 + 연회색(#CCCCCC) 전체 글자 + 1~i번째 획을 검정(#000000)으로.

const VIEWBOX = 1024; // AnimCJK SVG 좌표계 크기
const GREY = '#CCCCCC';
const BLACK = '#000000';
const WHITE = '#FFFFFF';

// 획 경로의 id: z{코드}d{획번호}, z1-{코드}d{획번호}, 가나는 d3a/d3b처럼 한 획이 나뉘기도 함
const STROKE_ID = /^z\d+(?:-\d+)?d(\d+)([a-z]?)$/;

/**
 * SVG 텍스트에서 획을 순서대로 추출한다.
 * 같은 획 번호의 조각(d3a, d3b …)은 한 획으로 묶는다.
 * @returns {string[][]} 획마다 path d 문자열 배열
 */
export function parseStrokes(svgText) {
  const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
  if (doc.getElementsByTagName('parsererror').length) {
    throw new Error('SVG 파일을 읽을 수 없습니다.');
  }
  const strokes = [];
  const byNumber = new Map();
  for (const el of doc.documentElement.children) {
    if (el.localName !== 'path') continue;
    const id = el.getAttribute('id');
    const d = (el.getAttribute('d') || '').trim();
    if (!id || !d) continue;
    const m = STROKE_ID.exec(id);
    if (!m) continue;
    let stroke = byNumber.get(m[1]);
    if (!stroke) {
      stroke = [];
      byNumber.set(m[1], stroke);
      strokes.push(stroke);
    }
    stroke.push(d);
  }
  return strokes;
}

/**
 * 선 두께 단계. weight는 1024 좌표 기준으로 획 외곽선에 더하거나(+) 깎는(−) 폭.
 * 예: +24 → 획 양쪽이 12씩, 전체 24만큼 굵어짐. 0이면 원본 그대로.
 */
export const WEIGHTS = [
  { level: -2, label: '아주 가늘게', weight: -20 },
  { level: -1, label: '가늘게', weight: -10 },
  { level: 0, label: '기본', weight: 0 },
  { level: 1, label: '조금 굵게', weight: 12 },
  { level: 2, label: '굵게', weight: 24 },
  { level: 3, label: '아주 굵게', weight: 36 },
];

export function weightOf(level) {
  return (WEIGHTS.find((w) => w.level === level) || WEIGHTS[2]).weight;
}

/**
 * 한 획(조각들)을 정사각형 캔버스 ctx에 color로 그린다. ctx는 1024 좌표로 변환된 상태.
 * weight > 0: 같은 색 외곽선을 둥글게 덧그려 굵게
 * weight < 0: 획을 임시 캔버스에 그린 뒤 외곽선 띠를 지워서 가늘게
 */
function drawStroke(ctx, parts, color, weight, tmp) {
  if (weight >= 0) {
    ctx.fillStyle = color;
    for (const p of parts) ctx.fill(p);
    if (weight > 0) {
      ctx.strokeStyle = color;
      ctx.lineWidth = weight;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      for (const p of parts) ctx.stroke(p);
    }
    return;
  }
  const t = tmp.getContext('2d');
  t.setTransform(1, 0, 0, 1, 0, 0);
  t.clearRect(0, 0, tmp.width, tmp.height);
  t.setTransform(ctx.getTransform());
  t.fillStyle = color;
  for (const p of parts) t.fill(p);
  if (parts.length === 1) {
    // 한 덩어리 획(모든 한자): 외곽선 띠를 지워서 정확히 깎는다
    t.globalCompositeOperation = 'destination-out';
    t.lineWidth = -weight;
    t.lineJoin = 'round';
    t.lineCap = 'round';
    t.stroke(parts[0]);
    t.globalCompositeOperation = 'source-over';
  } else {
    // 조각으로 나뉜 획(일부 가나): 조각 이음매가 끊기지 않도록 합친 모양을 픽셀 단위로 깎는다
    erodePixels(tmp, (-weight / 2) * ctx.getTransform().a);
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(tmp, 0, 0);
  ctx.restore();
}

// 캔버스의 그림을 반지름 r 픽셀만큼 안쪽으로 깎는다: 바깥(빈 곳)을 원형으로 번지게 해서 지움
function erodePixels(canvas, r) {
  if (r <= 0) return;
  const w = canvas.width;
  const h = canvas.height;
  const outside = document.createElement('canvas');
  outside.width = w;
  outside.height = h;
  const o = outside.getContext('2d');
  o.fillRect(0, 0, w, h);
  o.globalCompositeOperation = 'destination-out';
  o.drawImage(canvas, 0, 0);

  const grown = document.createElement('canvas');
  grown.width = w;
  grown.height = h;
  const g = grown.getContext('2d');
  const steps = Math.max(12, Math.ceil(2 * Math.PI * r));
  for (let k = 0; k < steps; k++) {
    const a = (2 * Math.PI * k) / steps;
    g.drawImage(outside, r * Math.cos(a), r * Math.sin(a));
  }

  const c = canvas.getContext('2d');
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'destination-out';
  c.drawImage(grown, 0, 0);
  c.restore();
}

/**
 * 획 목록을 가로 띠 캔버스로 그린다.
 * @param {string[][]} strokes parseStrokes 결과
 * @param {number} size 한 칸의 가로·세로 픽셀 (원본은 1024)
 * @param {number} weight 선 두께 보정 (WEIGHTS의 weight, 0 = 원본)
 */
export function renderStrip(strokes, size, weight = 0) {
  const n = strokes.length;
  if (n === 0) throw new Error('획 정보가 없습니다.');

  const canvas = document.createElement('canvas');
  canvas.width = size * n;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = WHITE;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const paths = strokes.map((parts) => parts.map((d) => new Path2D(d)));
  const scale = size / VIEWBOX;

  // 회색 전체 글자와 검정 누적 획을 칸 크기 캔버스에 따로 만들어 두고 칸마다 찍는다.
  // 회색·검정 모두 같은 두께 보정을 받는다.
  const layer = () => {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const x = c.getContext('2d');
    x.scale(scale, scale);
    return c;
  };
  const tmp = weight < 0 ? layer() : null;
  const grey = layer();
  const black = layer();
  const greyCtx = grey.getContext('2d');
  const blackCtx = black.getContext('2d');
  for (const parts of paths) drawStroke(greyCtx, parts, GREY, weight, tmp);

  for (let i = 0; i < n; i++) {
    drawStroke(blackCtx, paths[i], BLACK, weight, tmp);
    // 칸 크기 캔버스를 쓰므로 칸 밖으로 삐져나간 획은 자연히 잘린다
    ctx.drawImage(grey, i * size, 0);
    ctx.drawImage(black, i * size, 0);
  }
  return canvas;
}

export function canvasToPngBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG 생성 실패'))), 'image/png');
  });
}
