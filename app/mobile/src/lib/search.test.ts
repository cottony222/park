import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { suggest, choseong, type NameItem } from './search.ts';

const data = JSON.parse(readFileSync(new URL('../../../shared/data/search_names.json', import.meta.url), 'utf8'));
const items: NameItem[] = data.items;
const names = (q: string) => suggest(q, items).map(i => i.name);

test('한 글자만 쳐도 후보가 나온다', () => {
  assert.ok(names('비').includes('비타민D'));
  assert.ok(names('밀')[0].startsWith('밀크씨슬'));
});

test('초성으로 찾는다', () => {
  assert.equal(choseong('밀크씨슬'), 'ㅁㅋㅆㅅ');
  assert.equal(names('ㅁㅋ')[0], '밀크씨슬');
});

test('다른 이름·영어로 찾는다', () => {
  assert.ok(names('실리마린').includes('밀크씨슬'));
  assert.ok(names('실리마린').includes('나우푸드 실리마린 밀크씨슬'));
  assert.ok(names('omega').includes('오메가3'));
  assert.ok(names('cgn').some(n => n.startsWith('캘리포니아 골드')));
});

test('내가 등록했던 이름이 먼저 나온다', () => {
  const mine: NameItem[] = [{ name: '비타민D 2000IU', kind: 'mine' }];
  assert.equal(suggest('비타민d', [...mine, ...items])[0].name, '비타민D 2000IU');
});

test('빈 검색어는 후보 없음, 최대 8개', () => {
  assert.equal(suggest('  ', items).length, 0);
  assert.ok(suggest('비', items).length <= 8);
});

test('제품 라벨 성분표: 기준표 성분은 단위가 맞고 양이 양수다', () => {
  const nutrients = JSON.parse(readFileSync(new URL('../../../shared/data/nutrients.json', import.meta.url), 'utf8')).nutrients;
  const withLabel = items.filter(i => i.label);
  assert.ok(withLabel.length >= 10);
  for (const i of withLabel) {
    assert.ok(i.label!.source.startsWith('https://'), i.name);
    for (const e of i.label!.ingredients) {
      assert.ok(e.amount > 0, `${i.name} ${e.name}`);
      if (e.nutrientId) {
        const n = nutrients.find((x: { id: string }) => x.id === e.nutrientId);
        assert.ok(n && n.units[e.unit] !== undefined, `${i.name} ${e.name} ${e.unit}`);
      }
    }
  }
});
