# AnimCJK 데이터

이 폴더와 `svgsJa/`, `svgsKana/` 의 데이터는 [AnimCJK](https://github.com/parsimonhi/animCJK) 프로젝트에서 가져왔습니다.
(Copyright 2016-2026 FM&SH, 가져온 커밋: `5bcfadee2ecdea8f87bea22fef6985017b116191`)

| 파일 | 원본 | 라이선스 |
|---|---|---|
| `dictionaryJa.txt` | animCJK/dictionaryJa.txt (Unihan 사전에서 파생) | GNU LGPL 3 이상 (`licenses/LGPL.txt`), Unihan 부분은 `licenses/Unihan/License-Unihan.txt` |
| `../svgsJa/*.svg` | animCJK/svgsJa | Arphic Public License (`licenses/APL/`) |
| `../svgsKana/*.svg` | animCJK/svgsJaKana | Arphic Public License, 또는 선택에 따라 GNU LGPL |

자세한 내용은 `licenses/COPYING.txt` 를 보세요. 이 사이트는 `dictionaryJa.txt` 의 `acjk` 분해 정보만 뽑아
`data/acjk.json` 으로 만들어 씁니다 (`scripts/build.js`).

수정 사항: 이 저장소는 `svgsJa/24977.svg` (憑) 의 잘못된 속성 `\=""` 한 군데를 지웠습니다.
