// 성분 합산과 기준 비교. 화면과 무관해 node로 테스트한다.
// 기준값(nutrients.json)은 검증 전 참고값이다. 음식으로 먹는 양은 포함하지 않는다.
import type { AgeBand, AppData, IngredientEntry, Profile, Sex, Supplement } from './types.ts';
import { normalize } from './search.ts';

export interface Nutrient {
  id: string;
  name: string;
  unit: string;
  aliases: string[];
  category: 'vitamin' | 'mineral' | 'functional';
  units: Record<string, number>; // 단위 → 기준 단위로 바꾸는 배수
  reference?: Record<Sex, Partial<Record<AgeBand, number>>>;
  ul?: Partial<Record<AgeBand, number>>;
  basis?: string;
}

export type Status = 'over' | 'under' | 'ok' | 'none';

export function findNutrient(name: string, nutrients: Nutrient[]): Nutrient | undefined {
  const q = normalize(name);
  if (!q) return undefined;
  return nutrients.find(n => [n.name, n.id, ...n.aliases].some(a => normalize(a) === q));
}

export function nutrientOf(entry: IngredientEntry, nutrients: Nutrient[]): Nutrient | undefined {
  return (entry.nutrientId && nutrients.find(n => n.id === entry.nutrientId)) || findNutrient(entry.name, nutrients);
}

/** 기준 단위로 바꾼 양. 바꿀 수 없는 단위면 null */
export function toBase(amount: number, unit: string, n: Nutrient): number | null {
  const f = n.units[unit];
  return f === undefined ? null : amount * f;
}

export function referenceFor(n: Nutrient, profile: Profile | null): { rni?: number; ul?: number } {
  if (!profile) return {};
  return { rni: n.reference?.[profile.sex]?.[profile.ageBand], ul: n.ul?.[profile.ageBand] };
}

export function statusOf(total: number, ref: { rni?: number; ul?: number }): Status {
  if (ref.ul !== undefined && total > ref.ul) return 'over';
  if (ref.rni !== undefined) return total < ref.rni ? 'under' : 'ok';
  return ref.ul !== undefined ? 'ok' : 'none';
}

export interface Contribution { supplementId: string; supplementName: string; amount: number }

export interface NutrientTotal {
  key: string;
  name: string;
  unit: string;
  total: number;
  rni?: number;
  ul?: number;
  pct?: number; // 권장량 대비 %
  status: Status;
  contributions: Contribution[];
}

const round = (x: number) => Math.round(x * 100) / 100;

/** 영양제 하나의 하루 섭취량 (1회 양 × 하루 횟수) */
export function supplementDaily(sup: Supplement, nutrients: Nutrient[], profile: Profile | null): NutrientTotal[] {
  const map = new Map<string, NutrientTotal>();
  const times = sup.slots.length;
  for (const e of sup.ingredients ?? []) {
    if (!(e.amount > 0)) continue;
    const n = nutrientOf(e, nutrients);
    const base = n ? toBase(e.amount, e.unit, n) : null;
    const key = n && base !== null ? n.id : `custom:${normalize(e.name)}:${e.unit}`;
    const amount = (base ?? e.amount) * times;
    const prev = map.get(key);
    if (prev) {
      prev.total += amount;
      prev.contributions[0].amount += amount;
      continue;
    }
    const ref = n && base !== null ? referenceFor(n, profile) : {};
    map.set(key, {
      key,
      name: n && base !== null ? n.name : e.name,
      unit: n && base !== null ? n.unit : e.unit,
      total: amount,
      ...ref,
      status: 'none',
      contributions: [{ supplementId: sup.id, supplementName: sup.name, amount }],
    });
  }
  return finish([...map.values()]);
}

/** 등록한 영양제 전체의 하루 합계 */
export function dailyTotals(data: AppData, nutrients: Nutrient[]): NutrientTotal[] {
  const map = new Map<string, NutrientTotal>();
  for (const sup of data.supplements.filter(s => !s.archived)) {
    for (const t of supplementDaily(sup, nutrients, data.profile)) {
      const prev = map.get(t.key);
      if (prev) {
        prev.total += t.total;
        prev.contributions.push(...t.contributions);
      } else {
        map.set(t.key, { ...t, contributions: [...t.contributions] });
      }
    }
  }
  return finish([...map.values()]);
}

const STATUS_ORDER: Record<Status, number> = { over: 0, ok: 1, under: 1, none: 2 };

/** 상태와 %를 채우고 정렬: 상한 초과 → 권장량 대비 % 큰 순 → 기준 없는 것(양 순) */
function finish(list: NutrientTotal[]): NutrientTotal[] {
  for (const t of list) {
    t.total = round(t.total);
    for (const c of t.contributions) c.amount = round(c.amount);
    t.contributions.sort((a, b) => b.amount - a.amount);
    t.pct = t.rni ? Math.round((t.total / t.rni) * 100) : undefined;
    t.status = statusOf(t.total, t);
  }
  return list.sort(
    (a, b) =>
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      (b.pct ?? -1) - (a.pct ?? -1) ||
      b.total - a.total,
  );
}

export function formatAmount(x: number): string {
  if (x >= 100) return Math.round(x).toLocaleString('ko-KR');
  return String(Math.round(x * 10) / 10);
}
