// 앱 이름·마스코트 이름·색은 app/shared/config/app.json 한 곳에서만 정한다.
import appConfig from '../../../shared/config/app.json';
import slotsData from '../../../shared/data/slots.json';
import profileOptions from '../../../shared/data/profile_options.json';
import searchData from '../../../shared/data/search_names.json';
import nutrientData from '../../../shared/data/nutrients.json';
import type { SlotId } from './types.ts';
import type { NameItem } from './search.ts';
import type { Nutrient } from './nutrition.ts';

export const config = appConfig;
export const colors = appConfig.colors;
export const slots = slotsData.slots as { id: SlotId; label: string; defaultTime: string }[];
export const options = profileOptions;

export function slotLabel(id: SlotId): string {
  return slots.find(s => s.id === id)?.label ?? id;
}

/** 이름 자동완성 후보 (성분 이름 + 해외 제품 목록 초안) */
export const searchNames = searchData.items as NameItem[];

/** 영양소 기준표 (검증 전 참고값) */
export const nutrients = nutrientData.nutrients as unknown as Nutrient[];
