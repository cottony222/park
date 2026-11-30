// 오늘 화면: 5개 시간대 카드, 섭취 체크, 진행 바, 이번 주 기록, 쉬어가기. 광고 없음 (기획서 §23-3).
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Screen, Title, Card, Button, Note, Fab } from '../../components/ui.tsx';
import { DewSays } from '../../components/Dew.tsx';
import { useStore } from '../../lib/store.tsx';
import { t } from '../../lib/copy.ts';
import { colors, slotLabel } from '../../lib/config.ts';
import { dateKey, isRestDay, itemsForDate, SLOT_ORDER, streak, toggleRest, toggleTaken, weekStates, type DayState } from '../../lib/logic.ts';

const WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일'];

export default function Today() {
  const { data, update } = useStore();
  const router = useRouter();
  const [now, setNow] = useState(new Date());
  const [justChecked, setJustChecked] = useState(false);
  useFocusEffect(useCallback(() => setNow(new Date()), []));

  const today = dateKey(now);
  const items = itemsForDate(data, today);
  const done = items.filter(i => i.taken).length;
  const rest = isRestDay(data.logs, today);
  const days = streak(data, now);
  const week = weekStates(data, now);

  if (items.length === 0) {
    return (
      <Screen>
        <Title>{t('ui.today.title')}</Title>
        <DewSays text={t('dew.empty')} />
        <Button label={t('ui.today.empty')} onPress={() => router.push('/supplement/new')} />
      </Screen>
    );
  }

  let bubble = t('dew.progress');
  if (rest) bubble = t('dew.rest');
  else if (done === items.length) bubble = t('dew.allDone');
  else if (justChecked) bubble = t('dew.done');
  else if (days >= 2) bubble = t('dew.streak', { days });

  return (
    <Screen floating={<Fab label={t('ui.fab.add')} onPress={() => router.push('/supplement/new')} />}>
      <Title>{t('ui.today.title')} <Text style={s.date}>{now.getMonth() + 1}월 {now.getDate()}일</Text></Title>

      <Card>
        <DewSays text={bubble} mood={done === items.length || justChecked ? 'happy' : 'basic'} size={56} />
        <Text style={s.progressLabel}>{t('ui.today.progress', { done, total: items.length })}</Text>
        <View style={s.bar}><View style={[s.barFill, { width: `${(done / items.length) * 100}%` }]} /></View>
        <View style={s.week}>
          {week.map((w, i) => (
            <View key={w.date} style={s.weekDay}>
              <Text style={[s.weekLabel, w.date === today && { fontWeight: '800' }]}>{WEEKDAYS[i]}</Text>
              <WeekDot state={w.state} />
            </View>
          ))}
        </View>
      </Card>

      {rest && <Note>{t('ui.today.restOn')}</Note>}

      {SLOT_ORDER.map(slot => {
        const slotItems = items.filter(i => i.slot === slot);
        if (slotItems.length === 0) return null;
        const reminder = data.reminders.find(r => r.slot === slot);
        return (
          <Card key={slot}>
            <View style={s.slotHead}>
              <Text style={s.slotTitle}>{slotLabel(slot)}</Text>
              {reminder?.enabled && <Text style={s.slotTime}>{reminder.time}</Text>}
            </View>
            {slotItems.map(item => (
              <Pressable
                key={item.supplement.id}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: item.taken }}
                onPress={() => {
                  update(d => ({ ...d, logs: toggleTaken(d.logs, today, slot, item.supplement.id, new Date()) }));
                  setJustChecked(!item.taken);
                }}
                style={[s.item, item.taken && s.itemOn]}
              >
                <View style={[s.circle, item.taken && s.circleOn]}>{item.taken && <Text style={s.tick}>✓</Text>}</View>
                <View style={{ flex: 1 }}>
                  <Text style={[s.itemName, item.taken && s.itemNameOn]}>{item.supplement.name}</Text>
                  {!!item.supplement.amountPerTime && <Text style={s.itemSub}>{item.supplement.amountPerTime}</Text>}
                </View>
              </Pressable>
            ))}
          </Card>
        );
      })}

      <Button
        kind="ghost"
        label={rest ? t('ui.today.restUndo') : t('ui.today.restButton')}
        onPress={() => update(d => ({ ...d, logs: toggleRest(d.logs, today, new Date()) }))}
      />
    </Screen>
  );
}

function WeekDot({ state }: { state: DayState }) {
  const map: Record<DayState, { bg: string; text: string; label: string }> = {
    done: { bg: colors.accentPeach, text: '✓', label: t('ui.week.done') },
    partial: { bg: colors.milkPeach, text: '·', label: t('ui.week.partial') },
    rest: { bg: '#EFE7E1', text: '~', label: t('ui.week.rest') },
    none: { bg: '#FFFFFF', text: '', label: t('ui.week.none') },
    future: { bg: 'transparent', text: '', label: '' },
  };
  const m = map[state];
  return (
    <View accessibilityLabel={m.label} style={[s.dot, { backgroundColor: m.bg }, state === 'future' && { borderStyle: 'dashed' }]}>
      <Text style={s.dotText}>{m.text}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  date: { fontSize: 16, fontWeight: '600', color: colors.textSub },
  progressLabel: { fontSize: 14, fontWeight: '700', color: colors.text },
  bar: { height: 10, borderRadius: 5, backgroundColor: colors.background, overflow: 'hidden' },
  barFill: { height: 10, borderRadius: 5, backgroundColor: colors.accentPeach },
  week: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  weekDay: { alignItems: 'center', gap: 4 },
  weekLabel: { fontSize: 12, color: colors.textSub },
  dot: { width: 26, height: 26, borderRadius: 13, borderWidth: 1, borderColor: colors.milkPeach, alignItems: 'center', justifyContent: 'center' },
  dotText: { fontSize: 12, color: colors.text, fontWeight: '700' },
  slotHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  slotTitle: { fontSize: 16, fontWeight: '800', color: colors.text },
  slotTime: { fontSize: 13, color: colors.textSub },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 14, backgroundColor: colors.background },
  itemOn: { backgroundColor: colors.milkPeach },
  circle: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: colors.accentPeach, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  circleOn: { backgroundColor: colors.accentPeach },
  tick: { color: colors.text, fontWeight: '800' },
  itemName: { fontSize: 15, color: colors.text, fontWeight: '600' },
  itemNameOn: { color: colors.textSub },
  itemSub: { fontSize: 12, color: colors.textSub },
});
