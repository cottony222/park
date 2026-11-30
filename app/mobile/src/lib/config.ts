// 앱 이름·마스코트 이름·색은 app/shared/config/app.json 한 곳에서만 정한다.
import appConfig from '../../../shared/config/app.json';
import slotsData from '../../../shared/data/slots.json';
import profileOptions from '../../../shared/data/profile_options.json';
import type { SlotId } from './types.ts';

export const config = appConfig;
export const colors = appConfig.colors;
export const slots = slotsData.slots as { id: SlotId; label: string; defaultTime: string }[];
export const options = profileOptions;

export function slotLabel(id: SlotId): string {
  return slots.find(s => s.id === id)?.label ?? id;
}
