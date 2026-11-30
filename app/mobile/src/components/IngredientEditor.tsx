// 성분표 입력. 성분 이름은 기준표에서 자동완성하고, 단위는 그 성분에 맞는 것만 버튼으로 보여 준다.
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Chip, ChipRow, Note } from './ui.tsx';
import { colors, nutrients } from '../lib/config.ts';
import { t } from '../lib/copy.ts';
import { suggest, type NameItem } from '../lib/search.ts';
import { findNutrient } from '../lib/nutrition.ts';

export interface IngredientDraft { key: string; name: string; amount: string; unit: string; nutrientId?: string }

const DEFAULT_UNITS = ['mg', 'μg', 'g', 'IU'];
const pool: NameItem[] = nutrients.map(n => ({ name: n.name, kind: 'ingredient', aliases: [n.id, ...n.aliases] }));

export function newDraft(): IngredientDraft {
  return { key: Math.random().toString(36).slice(2), name: '', amount: '', unit: 'mg' };
}

export function IngredientEditor({ rows, onChange }: { rows: IngredientDraft[]; onChange: (rows: IngredientDraft[]) => void }) {
  const [focused, setFocused] = useState<string | null>(null);
  const set = (key: string, patch: Partial<IngredientDraft>) => onChange(rows.map(r => (r.key === key ? { ...r, ...patch } : r)));

  const pickName = (row: IngredientDraft, name: string) => {
    const n = findNutrient(name, nutrients);
    set(row.key, { name, nutrientId: n?.id, unit: n ? (n.units[row.unit] !== undefined ? row.unit : n.unit) : row.unit });
    setFocused(null);
  };

  return (
    <View style={{ gap: 10 }}>
      <Note>{t('ui.ingredients.hint')}</Note>
      {rows.map(row => {
        const n = row.nutrientId ? nutrients.find(x => x.id === row.nutrientId) : findNutrient(row.name, nutrients);
        const units = (n ? Object.keys(n.units) : DEFAULT_UNITS).filter(u => !u.startsWith('mcg') || u === row.unit); // mcg은 μg와 같아서 칩에서 숨김
        const sugg = focused === row.key ? suggest(row.name, pool, 5).filter(x => x.name !== row.name) : [];
        return (
          <View key={row.key} style={s.row}>
            <View style={s.line}>
              <TextInput
                style={[s.input, { flex: 1, minWidth: 0 }]}
                value={row.name}
                placeholder={t('ui.ingredients.name')}
                placeholderTextColor={colors.textSub}
                onChangeText={v => set(row.key, { name: v, nutrientId: findNutrient(v, nutrients)?.id })}
                onFocus={() => setFocused(row.key)}
                onBlur={() => setTimeout(() => setFocused(f => (f === row.key ? null : f)), 150)}
                autoCorrect={false}
                accessibilityLabel={t('ui.ingredients.name')}
              />
              <TextInput
                style={[s.input, { width: 86, textAlign: 'right' }]}
                value={row.amount}
                placeholder={t('ui.ingredients.amount')}
                placeholderTextColor={colors.textSub}
                onChangeText={v => set(row.key, { amount: v.replace(/[^0-9.,]/g, '').replace(',', '.') })}
                keyboardType="decimal-pad"
                accessibilityLabel={`${row.name || t('ui.ingredients.name')} ${t('ui.ingredients.amount')}`}
              />
              <Pressable accessibilityRole="button" accessibilityLabel={t('ui.ingredients.remove')} onPress={() => onChange(rows.filter(r => r.key !== row.key))} hitSlop={8} style={s.remove}>
                <Text style={s.removeText}>✕</Text>
              </Pressable>
            </View>
            {sugg.length > 0 && (
              <View style={s.suggestBox}>
                {sugg.map(item => (
                  <Pressable key={item.name} onPress={() => pickName(row, item.name)} style={({ pressed }) => [s.suggestRow, pressed && { backgroundColor: colors.milkPeach }]}>
                    <Text style={s.suggestName}>{item.name}</Text>
                  </Pressable>
                ))}
              </View>
            )}
            <ChipRow>
              {units.map(u => <Chip key={u} label={u} selected={row.unit === u} onPress={() => set(row.key, { unit: u })} />)}
            </ChipRow>
          </View>
        );
      })}
      <Pressable accessibilityRole="button" onPress={() => onChange([...rows, newDraft()])} style={s.add}>
        <Text style={s.addText}>{t('ui.ingredients.add')}</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  row: { gap: 8, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: colors.background },
  line: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: { borderWidth: 1, borderColor: colors.milkPeach, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 10, fontSize: 15, color: colors.text, backgroundColor: colors.background },
  remove: { padding: 6 },
  removeText: { color: colors.textSub, fontSize: 16 },
  suggestBox: { borderWidth: 1, borderColor: colors.milkPeach, borderRadius: 10, backgroundColor: '#FFFFFF', overflow: 'hidden' },
  suggestRow: { paddingVertical: 9, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: colors.background },
  suggestName: { fontSize: 14, color: colors.text },
  add: { paddingVertical: 10, alignItems: 'center', borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.accentPeach },
  addText: { color: colors.text, fontWeight: '700' },
});
