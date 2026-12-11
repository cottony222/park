// 화면과 무관한 계산. React Native를 불러오지 않아 node로 바로 테스트할 수 있다.
import type { AppData, IntakeLog, Reminder, SlotId, Supplement } from './types.ts';

export const SLOT_ORDER: SlotId[] = ['wake', 'breakfast', 'lunch', 'dinner', 'bedtime'];

export function dateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDays(d: Date, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

export function activeSupplements(data: AppData): Supplement[] {
  return data.supplements.filter(s => !s.archived);
}

export interface SlotItem { slot: SlotId; supplement: Supplement; taken: boolean }

/** 그날의 시간대별 섭취 항목. 등록일 이전 날짜에는 그 영양제를 넣지 않는다. */
export function itemsForDate(data: AppData, date: string): SlotItem[] {
  const items: SlotItem[] = [];
  for (const slot of SLOT_ORDER) {
    for (const s of activeSupplements(data)) {
      if (!s.slots.includes(slot)) continue;
      if (dateKey(new Date(s.createdAt)) > date) continue;
      items.push({ slot, supplement: s, taken: isTaken(data.logs, date, slot, s.id) });
    }
  }
  return items;
}

export function isTaken(logs: IntakeLog[], date: string, slot: SlotId, supplementId: string): boolean {
  return logs.some(l => l.kind === 'taken' && l.date === date && l.slot === slot && l.supplementId === supplementId);
}

export function isRestDay(logs: IntakeLog[], date: string): boolean {
  return logs.some(l => l.kind === 'rest' && l.date === date);
}

/** 체크를 켜고 끈다. 같은 항목은 한 번만 기록된다 (많이 누른다고 늘지 않음). */
export function toggleTaken(logs: IntakeLog[], date: string, slot: SlotId, supplementId: string, now: Date): IntakeLog[] {
  if (isTaken(logs, date, slot, supplementId)) {
    return logs.filter(l => !(l.kind === 'taken' && l.date === date && l.slot === slot && l.supplementId === supplementId));
  }
  return [...logs, { date, kind: 'taken', slot, supplementId, checkedAt: now.toISOString() }];
}

export function toggleRest(logs: IntakeLog[], date: string, now: Date): IntakeLog[] {
  if (isRestDay(logs, date)) return logs.filter(l => !(l.kind === 'rest' && l.date === date));
  return [...logs, { date, kind: 'rest', checkedAt: now.toISOString() }];
}

export type DayState = 'done' | 'rest' | 'partial' | 'none' | 'future';

export function dayState(data: AppData, date: string, today: string): DayState {
  if (date > today) return 'future';
  if (isRestDay(data.logs, date)) return 'rest';
  const items = itemsForDate(data, date);
  if (items.length === 0) return 'none';
  const done = items.filter(i => i.taken).length;
  if (done === items.length) return 'done';
  return done > 0 ? 'partial' : 'none';
}

/** 이번 주 월~일 상태 */
export function weekStates(data: AppData, now: Date): { date: string; state: DayState }[] {
  const today = dateKey(now);
  const mondayOffset = (now.getDay() + 6) % 7;
  const monday = addDays(now, -mondayOffset);
  return Array.from({ length: 7 }, (_, i) => {
    const date = dateKey(addDays(monday, i));
    return { date, state: dayState(data, date, today) };
  });
}

/**
 * 연속 기록 일수. 다 챙긴 날과 쉬어가기 한 날을 센다.
 * 오늘은 아직 진행 중이므로 오늘이 끝나지 않았어도 어제까지의 기록은 이어진다.
 */
export function streak(data: AppData, now: Date): number {
  const today = dateKey(now);
  let count = 0;
  let d = now;
  const todayState = dayState(data, today, today);
  if (todayState === 'done' || todayState === 'rest') count++;
  d = addDays(d, -1);
  for (let i = 0; i < 365; i++) {
    const s = dayState(data, dateKey(d), today);
    if (s !== 'done' && s !== 'rest') break;
    count++;
    d = addDays(d, -1);
  }
  return count;
}

/** 알림을 걸어야 하는 시간대: 알림이 켜져 있고 그 시간대에 영양제가 있는 것만 */
export function remindersToSchedule(data: AppData): Reminder[] {
  const used = new Set(activeSupplements(data).flatMap(s => s.slots));
  return data.reminders.filter(r => r.enabled && used.has(r.slot));
}

export function isValidTime(t: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
}

export function needsPregnancyQuestion(sex: string | undefined, ageBand: string | undefined, askBands: string[]): boolean {
  return sex === 'female' && !!ageBand && askBands.includes(ageBand);
}
