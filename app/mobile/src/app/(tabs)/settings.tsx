// 설정: 알림 시간, 내 정보, 내보내기, 전체 삭제, 앱 안내.
import { useState } from 'react';
import { Platform, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import Constants from 'expo-constants';
import { Screen, Title, Label, Card, Button, Note, confirmAsk } from '../../components/ui.tsx';
import { DewSays } from '../../components/Dew.tsx';
import { useStore } from '../../lib/store.tsx';
import { t } from '../../lib/copy.ts';
import { colors, options, slotLabel } from '../../lib/config.ts';
import { isValidTime } from '../../lib/logic.ts';
import type { SlotId } from '../../lib/types.ts';
import { sendTest } from '../../lib/notifications.ts';

export default function Settings() {
  const { data, update, resetAll } = useStore();
  const router = useRouter();
  const [drafts, setDrafts] = useState<Partial<Record<SlotId, string>>>({});
  const [message, setMessage] = useState('');
  const [testMsg, setTestMsg] = useState('');

  const setReminder = (slot: SlotId, patch: { enabled?: boolean; time?: string }) =>
    update(d => ({ ...d, reminders: d.reminders.map(r => (r.slot === slot ? { ...r, ...patch } : r)) }), { reschedule: true });

  const commitTime = (slot: SlotId) => {
    const v = drafts[slot];
    if (v === undefined) return;
    if (!isValidTime(v)) {
      setMessage(t('ui.settings.reminderInvalid'));
      return;
    }
    setMessage('');
    setReminder(slot, { time: v });
    setDrafts(d => ({ ...d, [slot]: undefined }));
  };

  const exportData = async () => {
    if (Platform.OS === 'web') return setMessage(t('ui.settings.exportWebNote'));
    const file = new File(Paths.cache, `export-${new Date().toISOString().slice(0, 10)}.json`);
    if (file.exists) file.delete();
    file.create();
    file.write(JSON.stringify(data, null, 2));
    await Sharing.shareAsync(file.uri, { mimeType: 'application/json' });
  };

  const deleteAll = async () => {
    const ok = await confirmAsk(t('ui.settings.deleteAllConfirm'), t('ui.settings.deleteAll'), t('ui.cancel'));
    if (!ok) return;
    await resetAll();
    router.replace('/onboarding');
  };

  const p = data.profile;
  const profileText = p
    ? [
        options.sex.find(o => o.id === p.sex)?.label,
        options.ageBand.find(o => o.id === p.ageBand)?.label,
        p.pregnancy !== 'not_asked' ? options.pregnancy.options.find(o => o.id === p.pregnancy)?.label : null,
      ].filter(Boolean).join(' · ')
    : '';

  return (
    <Screen>
      <Title>{t('ui.settings.title')}</Title>

      <Card>
        <Label>{t('ui.settings.reminders')}</Label>
        <Note>{t('ui.settings.reminderHint')}</Note>
        {Platform.OS === 'web' && <Note>{t('ui.settings.reminderWebNote')}</Note>}
        {Platform.OS !== 'web' && (
          <Button kind="ghost" label={t('ui.settings.testNotification')} onPress={async () => setTestMsg(t(await sendTest() ? 'ui.settings.testSent' : 'ui.settings.testDenied'))} />
        )}
        {!!testMsg && <Note>{testMsg}</Note>}
        {data.reminders.map(r => (
          <View key={r.slot} style={s.row}>
            <Text style={s.rowLabel}>{slotLabel(r.slot)}</Text>
            <TextInput
              style={s.time}
              value={drafts[r.slot] ?? r.time}
              onChangeText={v => setDrafts(d => ({ ...d, [r.slot]: v }))}
              onBlur={() => commitTime(r.slot)}
              onSubmitEditing={() => commitTime(r.slot)}
              maxLength={5}
              keyboardType="numbers-and-punctuation"
              accessibilityLabel={`${slotLabel(r.slot)} 알림 시간`}
            />
            <Switch
              value={r.enabled}
              onValueChange={v => setReminder(r.slot, { enabled: v })}
              trackColor={{ true: colors.accentPeach, false: '#E5DDD8' }}
              thumbColor="#FFFFFF"
              {...({ activeThumbColor: '#FFFFFF' } as object)}
              accessibilityLabel={`${slotLabel(r.slot)} 알림`}
            />
          </View>
        ))}
        {!!message && <Note tone="error">{message}</Note>}
      </Card>

      <Card>
        <Label>{t('ui.settings.profile')}</Label>
        <Text style={s.rowLabel}>{profileText}</Text>
        <Button kind="ghost" label={t('ui.settings.profileEdit')} onPress={() => router.push('/onboarding?edit=1')} />
      </Card>

      <Card>
        <DewSays text={t('dew.privacy')} size={44} />
        <Button kind="ghost" label={t('ui.settings.export')} onPress={exportData} />
        <Button kind="danger" label={t('ui.settings.deleteAll')} onPress={deleteAll} />
      </Card>

      <Note>{t('ui.settings.appInfo')}</Note>
      <Note>{t('notice.disclaimer.body')}</Note>
      <Note>{t('ui.settings.version')} {Constants.expoConfig?.version ?? ''}</Note>
    </Screen>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  rowLabel: { flex: 1, fontSize: 15, color: colors.text },
  time: { width: 70, borderWidth: 1, borderColor: colors.milkPeach, borderRadius: 10, paddingVertical: 6, paddingHorizontal: 8, textAlign: 'center', color: colors.text, backgroundColor: colors.background },
});
