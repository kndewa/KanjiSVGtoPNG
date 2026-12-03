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
 * 획 목록을 가로 띠 캔버스로 그린다.
 * @param {string[][]} strokes parseStrokes 결과
 * @param {number} size 한 칸의 가로·세로 픽셀 (원본은 1024)
 */
export function renderStrip(strokes, size) {
  const n = strokes.length;
  if (n === 0) throw new Error('획 정보가 없습니다.');

  const canvas = document.createElement('canvas');
  canvas.width = size * n;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = WHITE;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const paths = strokes.map((parts) => parts.map((d) => new Path2D(d)));
  const all = paths.flat();
  const scale = size / VIEWBOX;

  for (let i = 0; i < n; i++) {
    ctx.save();
    ctx.translate(i * size, 0);
    ctx.scale(scale, scale);
    // 칸 밖으로 삐져나간 획이 옆 칸에 그려지지 않도록 자른다
    ctx.beginPath();
    ctx.rect(0, 0, VIEWBOX, VIEWBOX);
    ctx.clip();

    ctx.fillStyle = GREY;
    for (const p of all) ctx.fill(p);

    ctx.fillStyle = BLACK;
    for (let j = 0; j <= i; j++) {
      for (const p of paths[j]) ctx.fill(p);
    }
    ctx.restore();
  }
  return canvas;
}

export function canvasToPngBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG 생성 실패'))), 'image/png');
  });
}
