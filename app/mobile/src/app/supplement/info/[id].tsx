// 영양제 상세: 들어 있는 성분을 많이 들어 있는 순(권장량 대비)으로 막대그래프로 보여 준다.
import { Text } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Screen, Title, Card, Button, Note, Label } from '../../../components/ui.tsx';
import { NutrientBar } from '../../../components/NutrientBar.tsx';
import { NutrientNotices } from '../../../components/NutrientNotices.tsx';
import { useStore } from '../../../lib/store.tsx';
import { t } from '../../../lib/copy.ts';
import { colors, nutrients, slotLabel } from '../../../lib/config.ts';
import { supplementDaily } from '../../../lib/nutrition.ts';
import { SLOT_ORDER } from '../../../lib/logic.ts';

export default function SupplementInfo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data } = useStore();
  const router = useRouter();
  const sup = data.supplements.find(s => s.id === id);
  if (!sup) return <Screen><Note>-</Note></Screen>;
  const list = supplementDaily(sup, nutrients, data.profile);
  const slotsText = [...sup.slots].sort((a, b) => SLOT_ORDER.indexOf(a) - SLOT_ORDER.indexOf(b)).map(slotLabel).join(' · ');
  return (
    <Screen>
      <Stack.Screen options={{ title: sup.name }} />
      <Title>{sup.name}</Title>
      <Text style={{ color: colors.textSub }}>{t('ui.info.perDay', { times: sup.slots.length, amount: sup.amountPerTime || '-' })}</Text>
      <Text style={{ color: colors.textSub }}>{slotsText}</Text>
      {!!sup.memo && <Note>{sup.memo}</Note>}
      <Card>
        <Label>{t('ui.info.ingredientsTitle')}</Label>
        {list.length === 0 ? <Note>{t('ui.info.noIngredients')}</Note> : list.map(item => <NutrientBar key={item.key} item={item} showRefs />)}
      </Card>
      {list.length > 0 && <NutrientNotices profile={data.profile} totals={list} />}
      <Button kind="ghost" label={t('ui.info.edit')} onPress={() => router.push(`/supplement/${sup.id}`)} />
    </Screen>
  );
}
