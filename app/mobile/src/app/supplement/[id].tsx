// 영양제 등록·수정. 이름은 한두 글자만 쳐도 후보가 뜨고(휴대폰 안 검색), 섭취량은 알 수로 고른다.
import React, { useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Screen, Label, Card, Button, Chip, ChipRow, Note, confirmAsk } from '../../components/ui.tsx';
import { useStore } from '../../lib/store.tsx';
import { t } from '../../lib/copy.ts';
import { colors, slots, searchNames } from '../../lib/config.ts';
import { suggest, type NameItem } from '../../lib/search.ts';
import { IngredientEditor, type IngredientDraft } from '../../components/IngredientEditor.tsx';
import { LabelScan } from '../../components/LabelScan.tsx';
import type { ParsedLabel } from '../../lib/labelText.ts';
import type { IngredientEntry, SlotId } from '../../lib/types.ts';

const PILL_COUNTS = [1, 2, 3, 4];
const pillLabel = (n: number) => t('ui.supplement.pill', { n });

export default function SupplementEdit() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, update } = useStore();
  const router = useRouter();
  const existing = data.supplements.find(s => s.id === id);
  const initialPill = PILL_COUNTS.find(n => pillLabel(n) === (existing?.amountPerTime ?? pillLabel(1)));

  const [name, setName] = useState(existing?.name ?? '');
  const [pills, setPills] = useState<number | 'custom'>(existing ? initialPill ?? 'custom' : 1);
  const [customAmount, setCustomAmount] = useState(existing && !initialPill ? existing.amountPerTime : '');
  const [picked, setPicked] = useState<SlotId[]>(existing?.slots ?? []);
  const [memo, setMemo] = useState(existing?.memo ?? '');
  const [ingredients, setIngredients] = useState<IngredientDraft[]>(
    (existing?.ingredients ?? []).map((e, i) => ({ key: `i${i}`, name: e.name, amount: String(e.amount), unit: e.unit, nutrientId: e.nutrientId })),
  );
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [nameFocused, setNameFocused] = useState(false);
  const nameRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  // 내가 전에 등록한 이름 + 성분 이름 + 해외 제품 목록
  const pool = useMemo<NameItem[]>(() => {
    const mine = [...new Set(data.supplements.map(s => s.name))].map(n => ({ name: n, kind: 'mine' as const }));
    return [...mine, ...searchNames];
  }, [data.supplements]);
  const suggestions = nameFocused ? suggest(name, pool).filter(s => s.name !== name.trim()) : [];

  // 제품을 고르면 라벨 성분표로 채운다 (이미 적은 성분표가 있으면 그대로 둔다)
  const [scanMsg, setScanMsg] = useState('');
  // 라벨 글자에서 읽은 성분: 비어 있으면 채우고, 이미 있으면 없는 성분만 덧붙인다.
  const applyScan = (r: ParsedLabel) => {
    const filled = ingredients.filter(d => d.name.trim() || d.amount.trim());
    const has = (n: { name: string; nutrientId?: string }) => filled.some(d => (n.nutrientId && d.nutrientId === n.nutrientId) || d.name === n.name);
    const added = r.ingredients.filter(e => !has(e)).map((e, i) => ({ key: `s${Date.now()}${i}`, name: e.name, amount: String(e.amount), unit: e.unit, nutrientId: e.nutrientId }));
    setIngredients([...filled, ...added]);
    if (r.servingCount && PILL_COUNTS.includes(r.servingCount) && filled.length === 0) setPills(r.servingCount);
    setScanMsg(t('ui.scan.done', { n: added.length }));
  };

  const pickSuggestion = (item: NameItem) => {
    setName(item.name);
    setNameFocused(false);
    if (item.label && ingredients.length === 0) {
      setIngredients(item.label.ingredients.map((e, i) => ({ key: `l${i}`, name: e.name, amount: String(e.amount), unit: e.unit, nutrientId: e.nutrientId })));
      if (item.label.servingCount && PILL_COUNTS.includes(item.label.servingCount)) setPills(item.label.servingCount);
      setInfo(t('ui.ingredients.prefilled', { serving: item.label.servingCount ? t('ui.supplement.pill', { n: item.label.servingCount }) : item.label.servingSize }));
    }
  };

  const toggle = (slot: SlotId) => setPicked(p => (p.includes(slot) ? p.filter(x => x !== slot) : [...p, slot]));

  const resetForm = () => {
    setName('');
    setPills(1);
    setCustomAmount('');
    setPicked([]);
    setMemo('');
    setIngredients([]);
  };

  const save = (more: boolean) => {
    const trimmed = name.trim();
    if (!trimmed) return setError(t('ui.supplement.nameRequired'));
    if (picked.length === 0) return setError(t('ui.supplement.slotRequired'));
    setError('');
    const amountPerTime = pills === 'custom' ? customAmount.trim() : pillLabel(pills);
    const ingredientList: IngredientEntry[] = ingredients
      .map(r => ({ nutrientId: r.nutrientId, name: r.name.trim(), amount: Number(r.amount), unit: r.unit }))
      .filter(e => e.name && e.amount > 0)
      .map(e => (e.nutrientId ? e : { name: e.name, amount: e.amount, unit: e.unit }));
    update(
      d => {
        if (existing) {
          return { ...d, supplements: d.supplements.map(s => (s.id === existing.id ? { ...s, name: trimmed, amountPerTime, slots: picked, memo: memo.trim() || undefined, ingredients: ingredientList } : s)) };
        }
        const sup = {
          id: `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
          name: trimmed,
          amountPerTime,
          slots: picked,
          memo: memo.trim() || undefined,
          ingredients: ingredientList,
          createdAt: new Date().toISOString(),
        };
        return { ...d, supplements: [...d.supplements, sup] };
      },
      { reschedule: true },
    );
    if (more) {
      resetForm();
      setInfo(t('ui.supplement.added', { name: trimmed }));
      nameRef.current?.focus();
    } else {
      router.back();
    }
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
      {!!info && <Note>{info}</Note>}
      <Card>
        <Label>{t('ui.supplement.name')}</Label>
        <TextInput
          ref={nameRef}
          style={s.input}
          value={name}
          onChangeText={v => setName(v)}
          onFocus={() => setNameFocused(true)}
          onBlur={() => setTimeout(() => setNameFocused(false), 150)}
          placeholder={t('ui.supplement.namePlaceholder')}
          placeholderTextColor={colors.textSub}
          maxLength={40}
          autoCorrect={false}
          accessibilityLabel={t('ui.supplement.name')}
        />
        {suggestions.length > 0 && (
          <View style={s.suggestBox}>
            {suggestions.map(item => (
              <Pressable
                key={`${item.kind}:${item.name}`}
                accessibilityRole="button"
                onPress={() => pickSuggestion(item)}
                style={({ pressed }) => [s.suggestRow, pressed && { backgroundColor: colors.milkPeach }]}
              >
                <Text style={s.suggestIcon}>⌕</Text>
                <Text style={s.suggestName} numberOfLines={1}>{item.name}</Text>
                <Text style={s.suggestKind}>{t(`ui.search.kind.${item.kind}`)}</Text>
              </Pressable>
            ))}
          </View>
        )}

        <Label>{t('ui.supplement.amount')}</Label>
        <ChipRow>
          {PILL_COUNTS.map(n => <Chip key={n} label={pillLabel(n)} selected={pills === n} onPress={() => setPills(n)} />)}
          <Chip label={t('ui.supplement.amountCustom')} selected={pills === 'custom'} onPress={() => setPills('custom')} />
        </ChipRow>
        {pills === 'custom' && (
          <TextInput style={s.input} value={customAmount} onChangeText={setCustomAmount} placeholder={t('ui.supplement.amountCustomPlaceholder')} placeholderTextColor={colors.textSub} maxLength={20} />
        )}

        <Label>{t('ui.supplement.slots')}</Label>
        <ChipRow>
          {slots.map(sl => <Chip key={sl.id} label={sl.label} selected={picked.includes(sl.id)} onPress={() => toggle(sl.id)} />)}
        </ChipRow>
        <Label>{t('ui.supplement.memo')}</Label>
        <TextInput style={[s.input, { minHeight: 70, textAlignVertical: 'top' }]} value={memo} onChangeText={setMemo} multiline maxLength={200} />
      </Card>
      <Card>
        <Label>{t('ui.ingredients.title')}</Label>
        <LabelScan onParsed={applyScan} />
        {!!scanMsg && <Note>{scanMsg}</Note>}
        <IngredientEditor rows={ingredients} onChange={setIngredients} />
      </Card>
      {!!error && <Note tone="error">{error}</Note>}
      <Button label={t('ui.supplement.save')} onPress={() => save(false)} />
      {!existing && <Button kind="ghost" label={t('ui.supplement.saveAndMore')} onPress={() => save(true)} />}
      {existing && <Button kind="danger" label={t('ui.supplement.delete')} onPress={remove} />}
    </Screen>
  );
}

const s = StyleSheet.create({
  input: { borderWidth: 1, borderColor: colors.milkPeach, borderRadius: 12, padding: 12, fontSize: 15, color: colors.text, backgroundColor: colors.background },
  suggestBox: { borderWidth: 1, borderColor: colors.milkPeach, borderRadius: 12, backgroundColor: '#FFFFFF', overflow: 'hidden', marginTop: -4 },
  suggestRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 11, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: colors.background },
  suggestIcon: { color: colors.textSub, fontSize: 14 },
  suggestName: { flex: 1, fontSize: 15, color: colors.text },
  suggestKind: { fontSize: 11, color: colors.textSub },
});
