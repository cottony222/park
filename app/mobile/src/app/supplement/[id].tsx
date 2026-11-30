// 영양제 직접 등록·수정. 검색·사진 등록은 다음 단계.
import { useState } from 'react';
import { StyleSheet, TextInput } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Screen, Label, Card, Button, Chip, ChipRow, Note, confirmAsk } from '../../components/ui.tsx';
import { useStore } from '../../lib/store.tsx';
import { t } from '../../lib/copy.ts';
import { colors, slots } from '../../lib/config.ts';
import type { SlotId } from '../../lib/types.ts';

export default function SupplementEdit() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, update } = useStore();
  const router = useRouter();
  const existing = data.supplements.find(s => s.id === id);
  const [name, setName] = useState(existing?.name ?? '');
  const [amount, setAmount] = useState(existing?.amountPerTime ?? '');
  const [picked, setPicked] = useState<SlotId[]>(existing?.slots ?? []);
  const [memo, setMemo] = useState(existing?.memo ?? '');
  const [error, setError] = useState('');

  const toggle = (slot: SlotId) => setPicked(p => (p.includes(slot) ? p.filter(x => x !== slot) : [...p, slot]));

  const save = () => {
    const trimmed = name.trim();
    if (!trimmed) return setError(t('ui.supplement.nameRequired'));
    if (picked.length === 0) return setError(t('ui.supplement.slotRequired'));
    update(
      d => {
        if (existing) {
          return { ...d, supplements: d.supplements.map(s => (s.id === existing.id ? { ...s, name: trimmed, amountPerTime: amount.trim(), slots: picked, memo: memo.trim() || undefined } : s)) };
        }
        const sup = {
          id: `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
          name: trimmed,
          amountPerTime: amount.trim(),
          slots: picked,
          memo: memo.trim() || undefined,
          createdAt: new Date().toISOString(),
        };
        return { ...d, supplements: [...d.supplements, sup] };
      },
      { reschedule: true },
    );
    router.back();
  };

  const remove = async () => {
    if (!existing) return;
    const ok = await confirmAsk(t('ui.supplement.deleteConfirm'), t('ui.supplement.delete'), t('ui.cancel'));
    if (!ok) return;
    // 지난 기록을 남기기 위해 지우지 않고 보관 처리한다.
    update(d => ({ ...d, supplements: d.supplements.map(s => (s.id === existing.id ? { ...s, archived: true } : s)) }), { reschedule: true });
    router.back();
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: existing ? t('ui.supplement.editTitle') : t('ui.supplement.addTitle') }} />
      <Card>
        <Label>{t('ui.supplement.name')}</Label>
        <TextInput style={s.input} value={name} onChangeText={setName} placeholder={t('ui.supplement.namePlaceholder')} placeholderTextColor={colors.textSub} maxLength={40} />
        <Label>{t('ui.supplement.amount')}</Label>
        <TextInput style={s.input} value={amount} onChangeText={setAmount} placeholder={t('ui.supplement.amountPlaceholder')} placeholderTextColor={colors.textSub} maxLength={20} />
        <Label>{t('ui.supplement.slots')}</Label>
        <ChipRow>
          {slots.map(sl => <Chip key={sl.id} label={sl.label} selected={picked.includes(sl.id)} onPress={() => toggle(sl.id)} />)}
        </ChipRow>
        <Label>{t('ui.supplement.memo')}</Label>
        <TextInput style={[s.input, { minHeight: 70, textAlignVertical: 'top' }]} value={memo} onChangeText={setMemo} multiline maxLength={200} />
      </Card>
      {!!error && <Note tone="error">{error}</Note>}
      <Button label={t('ui.supplement.save')} onPress={save} />
      {existing && <Button kind="danger" label={t('ui.supplement.delete')} onPress={remove} />}
    </Screen>
  );
}

const s = StyleSheet.create({
  input: { borderWidth: 1, borderColor: colors.milkPeach, borderRadius: 12, padding: 12, fontSize: 15, color: colors.text, backgroundColor: colors.background },
});
