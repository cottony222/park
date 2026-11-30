import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Screen, Title, Card, Button } from '../../components/ui.tsx';
import { DewSays } from '../../components/Dew.tsx';
import { useStore } from '../../lib/store.tsx';
import { t } from '../../lib/copy.ts';
import { colors, slotLabel } from '../../lib/config.ts';
import { activeSupplements, SLOT_ORDER } from '../../lib/logic.ts';

export default function Supplements() {
  const { data } = useStore();
  const router = useRouter();
  const list = activeSupplements(data);
  return (
    <Screen>
      <View style={s.head}>
        <Title>{t('ui.supplements.title')}</Title>
        <Pressable accessibilityRole="button" onPress={() => router.push('/supplement/new')} style={s.add}>
          <Text style={s.addText}>{t('ui.supplements.add')}</Text>
        </Pressable>
      </View>
      {list.length === 0 && (
        <>
          <DewSays text={t('dew.empty')} />
          <Button label={t('ui.today.empty')} onPress={() => router.push('/supplement/new')} />
        </>
      )}
      {list.map(sup => (
        <Pressable key={sup.id} onPress={() => router.push(`/supplement/${sup.id}`)} accessibilityRole="button">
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
  add: { backgroundColor: colors.accentPeach, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16 },
  addText: { color: colors.text, fontWeight: '700' },
  name: { fontSize: 16, fontWeight: '700', color: colors.text },
  sub: { fontSize: 13, color: colors.textSub },
  memo: { fontSize: 13, color: colors.text },
});
