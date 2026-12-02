#!/usr/bin/env node
// 화면 문구 검사기. 기술 선택과 무관하게 shared/copy/*.json을 검사한다.
// 1) 효능·치료 암시 표현 (기획서 §33, §34-4-6)
// 2) 말투 규칙: notice.*, ui.*는 해요체 / dew.*는 반말 (§34-4-7)
// 3) 영양제에 "복용" 사용 금지, 약에만 허용 (§34-4-4)
// 4) 앱 이름 하드코딩 금지 (설정값 {appName} 사용)
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'shared');
const config = JSON.parse(readFileSync(join(root, 'config', 'app.json'), 'utf8'));

const BANNED = [
  /치료/, /예방/, /완치/, /낫(는|게|아|습)/, /나았/, /효과\s*(보장|있)/, /효능/,
  /건강해(져|진|질)/, /면역력\s*(강화|높)/, /살\s*빠/, /독소/, /해독/, /처방해/,
];
// 면책 고지는 "진단·치료·처방을 대체하지 않아요"처럼 부정 맥락에서 써야 해서 예외로 둔다.
const BANNED_ALLOW_KEYS = [/^notice\.disclaimer\./];

const HAEYO_END = /(요|세요|까요|어요|아요|해요|에요|예요|돼요|이에요)[.?!]?$|^[^.?!]*$/;
const BANMAL_BAD = /(요|니다)[.?!]?$/;

const errors = [];
for (const file of readdirSync(join(root, 'copy')).filter(f => f.endsWith('.json'))) {
  const copy = JSON.parse(readFileSync(join(root, 'copy', file), 'utf8'));
  for (const [key, text] of Object.entries(copy)) {
    if (key.startsWith('$')) continue;
    const where = `${file} ${key}`;
    if (!BANNED_ALLOW_KEYS.some(r => r.test(key))) {
      for (const r of BANNED) if (r.test(text)) errors.push(`${where}: 효능·치료 암시 표현 "${text.match(r)[0]}"`);
    }
    if (/복용/.test(text) && !/(약|의약품)[^.]*복용|복용[^.]*약/.test(text)) {
      errors.push(`${where}: 영양제에는 "복용" 대신 "섭취"를 써요`);
    }
    for (const name of [config.appName, config.appNameEn]) {
      if (name && text.includes(name)) errors.push(`${where}: 앱 이름 "${name}" 대신 {appName}을 써요`);
    }
    const sentences = text.split(/(?<=[.?!])\s+/).filter(Boolean);
    if (key.startsWith('notice.') || key.startsWith('ui.')) {
      for (const s of sentences) {
        // 버튼·제목처럼 마침표 없는 짧은 문구는 통과, 문장은 해요체로 끝나야 함
        if (/[.?!]$/.test(s) && !/요[.?!]$/.test(s)) errors.push(`${where}: 해요체로 끝나야 해요 → "${s}"`);
      }
    } else if (key.startsWith('dew.')) {
      for (const s of sentences) if (BANMAL_BAD.test(s)) errors.push(`${where}: 듀 말풍선은 반말이에요 → "${s}"`);
    } else {
      errors.push(`${where}: 키는 dew. / ui. / notice. 중 하나로 시작해야 해요`);
    }
  }
}

if (errors.length) {
  console.error(`문구 검사 실패 ${errors.length}건\n- ` + errors.join('\n- '));
  process.exit(1);
}
console.log('문구 검사 통과');
