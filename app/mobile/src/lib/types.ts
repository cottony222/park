// 데이터 구조. app/shared/schema/*.schema.json과 같은 모양을 유지한다.
// 이 데이터는 모두 기기 안에만 저장하고 서버로 보내지 않는다.

export type SlotId = 'wake' | 'breakfast' | 'lunch' | 'dinner' | 'bedtime';
export type Sex = 'female' | 'male';
export type AgeBand = '15-18' | '19-29' | '30-49' | '50-64' | '65-74' | '75+';
export type Pregnancy = 'none' | 'preparing' | 'pregnant' | 'breastfeeding' | 'not_asked';

export interface Profile {
  ageConfirmed15: true;
  disclaimerAcceptedAt: string;
  sex: Sex;
  ageBand: AgeBand;
  pregnancy: Pregnancy;
}

/** 성분표 한 줄. 1회 섭취량(한 번에 먹는 양) 기준으로 적는다. */
export interface IngredientEntry {
  nutrientId?: string; // 기준표(nutrients.json)에 있는 성분이면 그 id
  name: string;
  amount: number;
  unit: string;
}

export interface Supplement {
  id: string;
  name: string;
  slots: SlotId[];
  amountPerTime: string;
  memo?: string;
  ingredients?: IngredientEntry[];
  archived?: boolean;
  createdAt: string;
}

export interface IntakeLog {
  date: string; // YYYY-MM-DD (기기 현지 날짜)
  kind: 'taken' | 'rest';
  slot?: SlotId;
  supplementId?: string;
  checkedAt?: string;
}

export interface Reminder {
  slot: SlotId;
  enabled: boolean;
  time: string; // HH:MM
}

export interface AppData {
  version: 1;
  profile: Profile | null;
  supplements: Supplement[];
  logs: IntakeLog[];
  reminders: Reminder[];
}
