// 배포용 정적 사이트를 dist/ 에 만든다.
//   node scripts/build.js
//
// - site/ 의 화면 파일을 그대로 복사
// - svgsJa(우선), svgsKana 의 SVG를 dist/data/{유니코드 10진수}.svg 로 복사
// - 지원 글자 목록을 dist/data/chars.json 으로 생성
//
// 새 한자를 추가하려면 svgsJa/ 에 {유니코드 10진수}.svg 를 넣고 push 하면 된다.

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist');
const dataDir = path.join(dist, 'data');

// 앞에 있는 폴더가 우선 (같은 글자가 여러 폴더에 있으면 먼저 찾은 것을 사용)
const SOURCES = ['svgsJa', 'svgsKana'];

fs.rmSync(dist, { recursive: true, force: true });
fs.cpSync(path.join(root, 'site'), dist, { recursive: true });
fs.mkdirSync(dataDir, { recursive: true });

const codes = new Set();
for (const dir of SOURCES) {
  const abs = path.join(root, dir);
  for (const file of fs.readdirSync(abs)) {
    const m = /^(\d+)\.svg$/.exec(file);
    if (!m || codes.has(Number(m[1]))) continue;
    codes.add(Number(m[1]));
    fs.copyFileSync(path.join(abs, file), path.join(dataDir, file));
  }
}

const list = [...codes].sort((a, b) => a - b);
fs.writeFileSync(path.join(dataDir, 'chars.json'), JSON.stringify(list));
console.log(`dist/ 생성 완료: ${list.length}자`);
