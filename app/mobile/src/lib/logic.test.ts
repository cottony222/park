import { test } from 'node:test';
import assert from 'node:assert/strict';
import { itemsForDate, toggleTaken, toggleRest, dayState, streak, weekStates, remindersToSchedule, dateKey, isValidTime, needsPregnancyQuestion } from './logic.ts';
import type { AppData } from './types.ts';

const base = (): AppData => ({
  version: 1,
  profile: null,
  supplements: [
    { id: 'a', name: '종합비타민', slots: ['breakfast'], amountPerTime: '1정', createdAt: new Date(2026, 10, 1).toISOString() },
    { id: 'b', name: '마그네슘', slots: ['bedtime', 'breakfast'], amountPerTime: '1정', createdAt: new Date(2026, 10, 1).toISOString() },
  ],
  logs: [],
  reminders: [
    { slot: 'wake', enabled: true, time: '07:00' },
    { slot: 'breakfast', enabled: true, time: '08:30' },
    { slot: 'bedtime', enabled: false, time: '22:30' },
  ],
});

const now = new Date(2026, 10, 25, 12, 0); // 2026-11-25 수요일
const today = dateKey(now);

test('시간대 순서대로 항목을 만든다', () => {
  const items = itemsForDate(base(), today);
  assert.deepEqual(items.map(i => `${i.slot}:${i.supplement.id}`), ['breakfast:a', 'breakfast:b', 'bedtime:b']);
});

test('등록 전 날짜에는 항목이 없다', () => {
  assert.equal(itemsForDate(base(), '2026-10-31').length, 0);
});

test('같은 항목을 두 번 누르면 체크가 풀린다 (기록이 늘지 않음)', () => {
  let logs = toggleTaken([], today, 'breakfast', 'a', now);
  assert.equal(logs.length, 1);
  logs = toggleTaken(logs, today, 'breakfast', 'a', now);
  assert.equal(logs.length, 0);
});

test('하루 상태: 일부, 전부, 쉬어가기', () => {
  const d = base();
  d.logs = toggleTaken(d.logs, today, 'breakfast', 'a', now);
  assert.equal(dayState(d, today, today), 'partial');
  d.logs = toggleTaken(d.logs, today, 'breakfast', 'b', now);
  d.logs = toggleTaken(d.logs, today, 'bedtime', 'b', now);
  assert.equal(dayState(d, today, today), 'done');
  const d2 = base();
  d2.logs = toggleRest([], today, now);
  assert.equal(dayState(d2, today, today), 'rest');
});

test('연속 기록: 쉬어가기는 끊지 않고, 오늘 진행 중이어도 어제까지 이어진다', () => {
  const d = base();
  const y1 = dateKey(new Date(2026, 10, 24));
  const y2 = dateKey(new Date(2026, 10, 23));
  for (const [slot, id] of [['breakfast', 'a'], ['breakfast', 'b'], ['bedtime', 'b']] as const) {
    d.logs = toggleTaken(d.logs, y1, slot, id, now);
  }
  d.logs = toggleRest(d.logs, y2, now);
  assert.equal(streak(d, now), 2);
});

test('이번 주는 월요일부터 7일, 오늘 이후는 future', () => {
  const w = weekStates(base(), now);
  assert.equal(w.length, 7);
  assert.equal(w[0].date, '2026-11-23');
  assert.equal(w[2].date, today);
  assert.equal(w[3].state, 'future');
});

test('알림은 켜져 있고 영양제가 있는 시간대만', () => {
  assert.deepEqual(remindersToSchedule(base()).map(r => r.slot), ['breakfast']);
});

test('시간 형식과 임신 질문 조건', () => {
  assert.ok(isValidTime('08:30'));
  assert.ok(!isValidTime('8:30'));
  assert.ok(!isValidTime('24:00'));
  assert.ok(needsPregnancyQuestion('female', '30-49', ['30-49']));
  assert.ok(!needsPregnancyQuestion('male', '30-49', ['30-49']));
  assert.ok(!needsPregnancyQuestion('female', '65-74', ['30-49']));
});

import { josa } from './josa.ts';
test('이름 뒤 조사가 받침에 맞게 붙는다', () => {
  assert.equal(josa('필듀', '은'), '필듀는');
  assert.equal(josa('잘챙', '은'), '잘챙은');
  assert.equal(josa('듀', '가'), '듀가');
  assert.equal(josa('알맞', '이'), '알맞이');
  assert.equal(josa('내필', '으로'), '내필로');
  assert.equal(josa('PillDue', '는'), 'PillDue는');
});
