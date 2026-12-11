// 기기 안 저장소. 서버로 보내는 코드는 없다.
// TODO(출시 전): 개발 빌드로 넘어가면 암호화 저장소(SQLCipher 또는 키체인/키스토어 키로 암호화)로 바꾼다 (기획서 §30-2).
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AppData } from './types.ts';
import { slots } from './config.ts';

const KEY = 'appdata.v1';

export function emptyData(): AppData {
  return {
    version: 1,
    profile: null,
    supplements: [],
    logs: [],
    reminders: slots.map(s => ({ slot: s.id, enabled: true, time: s.defaultTime })),
  };
}

export async function load(): Promise<AppData> {
  const raw = await AsyncStorage.getItem(KEY);
  if (!raw) return emptyData();
  try {
    return { ...emptyData(), ...JSON.parse(raw) } as AppData;
  } catch {
    return emptyData();
  }
}

export async function save(data: AppData): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(data));
}

export async function clear(): Promise<void> {
  await AsyncStorage.removeItem(KEY);
}
