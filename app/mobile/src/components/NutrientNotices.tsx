// 성분 합계 화면의 고정 안내. 경고·분석 화면이라 해요체, 유머 없음, 듀는 중립 표정으로 작게 (§34-4-5).
import { StyleSheet, Text, View } from 'react-native';
import { Dew } from './Dew.tsx';
import { colors, options } from '../lib/config.ts';
import { t } from '../lib/copy.ts';
import type { NutrientTotal } from '../lib/nutrition.ts';
import type { Profile } from '../lib/types.ts';

export function NutrientNotices({ profile, totals }: { profile: Profile | null; totals: NutrientTotal[] }) {
  const ageBand = options.ageBand.find(o => o.id === profile?.ageBand)?.label ?? '';
  const sex = options.sex.find(o => o.id === profile?.sex)?.label ?? '';
  const pregnant = profile && profile.pregnancy !== 'none' && profile.pregnancy !== 'not_asked';
  const anyOver = totals.some(x => x.status === 'over');
  return (
    <View style={s.box}>
      <View style={s.row}>
        <Dew size={28} mood="neutral" />
        <View style={{ flex: 1, gap: 4 }}>
          {anyOver && <Text style={[s.text, { color: colors.statusCheck, fontWeight: '700' }]}>{t('notice.nutrients.over')}</Text>}
          {pregnant && <Text style={[s.text, { fontWeight: '700' }]}>{t('notice.nutrients.pregnancy')}</Text>}
          <Text style={s.text}>{t('notice.nutrients.basis')}</Text>
          <Text style={s.text}>{t('notice.nutrients.reference', { ageBand, sex })}</Text>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  box: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 12, borderWidth: 1, borderColor: colors.milkPeach },
  row: { flexDirection: 'row', gap: 10 },
  text: { fontSize: 12, lineHeight: 18, color: colors.text },
});
