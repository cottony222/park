// 하루 영양분 합계 전체. 성분마다 막대, 상태, 들어 있는 영양제를 보여 준다. 광고 없음.
import { StyleSheet, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { Screen, Card, Note } from '../components/ui.tsx';
import { NutrientBar } from '../components/NutrientBar.tsx';
import { NutrientNotices } from '../components/NutrientNotices.tsx';
import { useStore } from '../lib/store.tsx';
import { t } from '../lib/copy.ts';
import { colors, nutrients } from '../lib/config.ts';
import { dailyTotals, formatAmount } from '../lib/nutrition.ts';

export default function Nutrients() {
  const { data } = useStore();
  const totals = dailyTotals(data, nutrients);
  return (
    <Screen>
      <Stack.Screen options={{ title: t('ui.nutrients.title') }} />
      <NutrientNotices profile={data.profile} totals={totals} />
      {totals.length === 0 && <Note>{t('ui.nutrients.empty')}</Note>}
      {totals.map(item => (
        <Card key={item.key}>
          <NutrientBar item={item} showRefs />
          <Text style={s.fromLabel}>{t('ui.nutrients.from')}</Text>
          {item.contributions.map(c => (
            <View key={c.supplementId} style={s.from}>
              <Text style={s.fromName} numberOfLines={1}>{c.supplementName}</Text>
              <Text style={s.fromAmount}>{formatAmount(c.amount)} {item.unit}</Text>
            </View>
          ))}
        </Card>
      ))}
    </Screen>
  );
}

const s = StyleSheet.create({
  fromLabel: { fontSize: 12, color: colors.textSub, marginTop: 2 },
  from: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  fromName: { flex: 1, fontSize: 13, color: colors.text },
  fromAmount: { fontSize: 13, color: colors.textSub },
});
