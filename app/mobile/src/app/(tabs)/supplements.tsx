// 내 영양제: 맨 위에 하루 섭취 영양분 TOP 5, 아래에 등록한 영양제 목록.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Screen, Title, Card, Button, Fab, Note } from '../../components/ui.tsx';
import { DewSays } from '../../components/Dew.tsx';
import { NutrientBar } from '../../components/NutrientBar.tsx';
import { useStore } from '../../lib/store.tsx';
import { t } from '../../lib/copy.ts';
import { colors, nutrients, slotLabel } from '../../lib/config.ts';
import { activeSupplements, SLOT_ORDER } from '../../lib/logic.ts';
import { dailyTotals } from '../../lib/nutrition.ts';

export default function Supplements() {
  const { data } = useStore();
  const router = useRouter();
  const list = activeSupplements(data);
  const totals = dailyTotals(data, nutrients);
  return (
    <Screen floating={<Fab label={t('ui.fab.add')} onPress={() => router.push('/supplement/new')} />}>
      <Title>{t('ui.supplements.title')}</Title>
      {list.length === 0 && (
        <>
          <DewSays text={t('dew.empty')} />
          <Button label={t('ui.today.empty')} onPress={() => router.push('/supplement/new')} />
        </>
      )}
      {list.length > 0 && (
        <Card>
          <View style={s.head}>
            <Text style={s.cardTitle}>{t('ui.nutrients.top5Title')}</Text>
            {totals.length > 0 && (
              <Pressable accessibilityRole="button" onPress={() => router.push('/nutrients')} hitSlop={8}>
                <Text style={s.more}>{t('ui.nutrients.more')} ›</Text>
              </Pressable>
            )}
          </View>
          {totals.length === 0 ? <Note>{t('ui.nutrients.empty')}</Note> : totals.slice(0, 5).map(item => <NutrientBar key={item.key} item={item} />)}
        </Card>
      )}
      {list.map(sup => (
        <Pressable key={sup.id} onPress={() => router.push(`/supplement/info/${sup.id}`)} accessibilityRole="button">
          <Card>
            <Text style={s.name}>{sup.name}</Text>
            <Text style={s.sub}>
              {[...sup.slots].sort((a, b) => SLOT_ORDER.indexOf(a) - SLOT_ORDER.indexOf(b)).map(slotLabel).join(' · ')}
              {sup.amountPerTime ? `  |  ${sup.amountPerTime}` : ''}
            </Text>
            {!!sup.memo && <Text style={s.memo}>{sup.memo}</Text>}
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { fontSize: 16, fontWeight: '800', color: colors.text },
  more: { fontSize: 14, fontWeight: '700', color: colors.textSub },
  name: { fontSize: 16, fontWeight: '700', color: colors.text },
  sub: { fontSize: 13, color: colors.textSub },
  memo: { fontSize: 13, color: colors.text },
});
