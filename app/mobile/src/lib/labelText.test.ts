import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseLabelText } from './labelText.ts';
import type { Nutrient } from './nutrition.ts';

const nutrients: Nutrient[] = JSON.parse(readFileSync(new URL('../../../shared/data/nutrients.json', import.meta.url), 'utf8')).nutrients;
const pick = (r: ReturnType<typeof parseLabelText>) => r.ingredients.map(i => `${i.nutrientId ?? i.name}:${i.amount}${i.unit}`);

test('국내 영양·기능정보 표 (한 줄에 하나)', () => {
  const text = `영양·기능정보
1일 섭취량 1회 2정 (1,200mg)
열량 5 kcal 탄수화물 1 g 0%
비타민 C 100 mg 100%
비타민D 10㎍ 100%
아연 8.5mg 77%
EPA 및 DHA의 합 600 mg
프로바이오틱스 수 100억 CFU`;
  const r = parseLabelText(text, nutrients);
  assert.deepEqual(pick(r), ['vitC:100mg', 'vitD:10μg', 'zinc:8.5mg', 'omega3:600mg', 'probiotics:100억 CFU']);
  assert.equal(r.servingCount, 2);
});

test('이름과 양이 다른 줄로 읽혀도 맞춘다', () => {
  const r = parseLabelText('마그네슘\n315 mg\n110%\n비타민B6\n1.5 mg\n100%', nutrients);
  assert.deepEqual(pick(r), ['magnesium:315mg', 'vitB6:1.5mg']);
});

test('영어 Supplement Facts (괄호 설명, IU 병기, mcg)', () => {
  const text = `Supplement Facts
Serving Size 1 Softgel
Amount Per Serving %DV
Vitamin D3 (as cholecalciferol) 125 mcg (5,000 IU) 625%
Vitamin K2 (as MK-7) 100 mcg 83%
Vitamin B12 (as methylcobalamin) 1,000 mcg 41,667%
Total Fat 1 g
Zinc (as zinc picolinate) 50 mg 455%`;
  const r = parseLabelText(text, nutrients);
  assert.deepEqual(pick(r), ['vitD:125μg', 'vitK:100μg', 'vitB12:1000μg', 'zinc:50mg']);
  assert.equal(r.servingCount, 1);
});

test('한 줄에 여러 성분이 붙어 읽혀도 나눈다', () => {
  const r = parseLabelText('비타민A 700μg RAE 100% 비타민E 11mg α-TE 100% 엽산 400μg DFE 100%', nutrients);
  assert.deepEqual(pick(r), ['vitA:700μg RAE', 'vitE:11mg α-TE', 'folate:400μg DFE']);
});

test('기준표에 없는 성분도 이름과 양을 남긴다', () => {
  const r = parseLabelText('Turmeric Root Extract 500 mg', nutrients);
  assert.deepEqual(r.ingredients, [{ name: 'Turmeric Root Extract', amount: 500, unit: 'mg', nutrientId: undefined }]);
});
