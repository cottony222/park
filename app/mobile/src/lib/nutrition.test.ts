import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dailyTotals, supplementDaily, findNutrient, toBase, statusOf, type Nutrient } from './nutrition.ts';
import type { AppData } from './types.ts';

const nutrients: Nutrient[] = JSON.parse(readFileSync(new URL('../../../shared/data/nutrients.json', import.meta.url), 'utf8')).nutrients;
const vitD = findNutrient('비타민D3', nutrients)!;

const data = (): AppData => ({
  version: 1,
  profile: { ageConfirmed15: true, disclaimerAcceptedAt: '', sex: 'female', ageBand: '30-49', pregnancy: 'none' },
  supplements: [
    { id: 'm', name: '종합비타민', slots: ['breakfast'], amountPerTime: '1알', createdAt: '', ingredients: [
      { nutrientId: 'vitD', name: '비타민D', amount: 1000, unit: 'IU' },
      { name: '비타민B6', amount: 50, unit: 'mg' },
      { name: '마그네슘', amount: 100, unit: 'mg' },
    ] },
    { id: 'b', name: '비타민B 컴플렉스', slots: ['breakfast', 'lunch'], amountPerTime: '1알', createdAt: '', ingredients: [
      { name: '비타민B6', amount: 30, unit: 'mg' },
      { name: '실리마린', amount: 130, unit: 'mg' },
      { name: '아무개추출물', amount: 5, unit: 'mg' },
    ] },
    { id: 'x', name: '지운 것', slots: ['breakfast'], amountPerTime: '1알', createdAt: '', archived: true, ingredients: [{ name: '비타민B6', amount: 500, unit: 'mg' }] },
  ],
  logs: [],
  reminders: [],
});

test('다른 이름과 단위를 기준 단위로 바꾼다', () => {
  assert.equal(vitD.id, 'vitD');
  assert.equal(toBase(1000, 'IU', vitD), 25);
  assert.equal(toBase(1, 'kg', vitD), null);
});

test('하루 합계: 1회 양 × 하루 횟수, 여러 영양제 합산, 보관한 영양제 제외', () => {
  const totals = dailyTotals(data(), nutrients);
  const b6 = totals.find(t => t.key === 'vitB6')!;
  assert.equal(b6.total, 50 + 30 * 2);
  assert.equal(b6.contributions.length, 2);
  assert.equal(b6.status, 'over'); // 상한 100mg 초과
  assert.equal(totals[0].key, 'vitB6'); // 초과가 맨 위
  const d = totals.find(t => t.key === 'vitD')!;
  assert.equal(d.total, 25);
  assert.equal(d.pct, 250);
  assert.equal(d.status, 'ok');
  assert.equal(totals.find(t => t.key === 'magnesium')!.status, 'under');
  assert.equal(totals.find(t => t.key === 'silymarin')!.status, 'none');
  assert.ok(totals.some(t => t.key.startsWith('custom:') && t.name === '아무개추출물'));
});

test('영양제 하나의 성분은 권장량 대비 % 큰 순', () => {
  const list = supplementDaily(data().supplements[0], nutrients, data().profile);
  assert.deepEqual(list.map(t => t.key), ['vitB6', 'vitD', 'magnesium']);
});

test('상태 판정', () => {
  assert.equal(statusOf(120, { rni: 100, ul: 110 }), 'over');
  assert.equal(statusOf(90, { rni: 100 }), 'under');
  assert.equal(statusOf(100, { rni: 100, ul: 200 }), 'ok');
  assert.equal(statusOf(5, {}), 'none');
});

test('기준표의 모든 성분은 기준 단위 배수가 1이다', () => {
  for (const n of nutrients) assert.equal(n.units[n.unit], 1, n.id);
});
