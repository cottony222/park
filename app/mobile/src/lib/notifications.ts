// 시간대별 로컬 알림. 서버 푸시는 쓰지 않는다.
// 알림 내용에는 영양제 이름을 넣지 않는다 (잠금 화면에 건강정보가 보이지 않게).
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import type { AppData } from './types.ts';
import { remindersToSchedule } from './logic.ts';
import { t } from './copy.ts';

const CHANNEL = 'intake-reminder';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true, // 예전 버전 Expo Go 호환
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function ensurePermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: '섭취 알림',
      importance: Notifications.AndroidImportance.HIGH, // 화면 위 배너로 뜨게
    });
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  const asked = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } });
  return asked.granted;
}

/** 저장된 설정대로 알림을 모두 다시 건다. */
export async function reschedule(data: AppData): Promise<number> {
  if (Platform.OS === 'web') return 0;
  await Notifications.cancelAllScheduledNotificationsAsync();
  const list = remindersToSchedule(data);
  if (list.length === 0) return 0;
  if (!(await ensurePermission())) return 0;
  for (const r of list) {
    const [hour, minute] = r.time.split(':').map(Number);
    await Notifications.scheduleNotificationAsync({
      content: { title: t('ui.notification.title'), body: t('dew.reminder') },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour,
        minute,
        channelId: CHANNEL,
      },
    });
  }
  return list.length;
}

/** 설정 화면의 '알림 시험'. 5초 뒤 한 번 울린다 (앱을 닫고 기다려도 된다). */
export async function sendTest(): Promise<boolean> {
  if (Platform.OS === 'web' || !(await ensurePermission())) return false;
  await Notifications.scheduleNotificationAsync({
    content: { title: t('ui.notification.title'), body: t('dew.reminder') },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5, channelId: CHANNEL },
  });
  return true;
}
