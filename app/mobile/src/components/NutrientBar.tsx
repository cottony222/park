// 성분 한 줄: 이름, 양, 막대, 상태. 색만으로 구분하지 않고 아이콘과 글자를 함께 쓴다 (기획서 §34-2).
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../lib/config.ts';
import { t } from '../lib/copy.ts';
import { formatAmount, type NutrientTotal, type Status } from '../lib/nutrition.ts';

export const STATUS_STYLE: Record<Status, { color: string; icon: string }> = {
  over: { color: colors.statusCheck, icon: '▲' },
  under: { color: colors.statusAdjust, icon: '▽' },
  ok: { color: colors.statusOk, icon: '●' },
  none: { color: '#B9AAA2', icon: '–' },
};

export function StatusTag({ status }: { status: Status }) {
  const st = STATUS_STYLE[status];
  return (
    <View style={[s.tag, { borderColor: st.color }]}>
      <Text style={[s.tagText, { color: st.color }]}>{st.icon} {t(`ui.nutrients.status.${status}`)}</Text>
    </View>
  );
}

export function NutrientBar({ item, showRefs = false }: { item: NutrientTotal; showRefs?: boolean }) {
  const st = STATUS_STYLE[item.status];
  // 권장량 100%를 막대 끝으로 본다. 기준이 없으면 막대 없이 양만 보여 준다.
  const fill = item.pct !== undefined ? Math.min(item.pct, 100) : item.ul ? Math.min((item.total / item.ul) * 100, 100) : null;
  return (
    <View style={s.wrap} accessible accessibilityLabel={`${item.name} ${formatAmount(item.total)}${item.unit}, ${t(`ui.nutrients.status.${item.status}`)}`}>
      <View style={s.head}>
        <Text style={s.name} numberOfLines={1}>{item.name}</Text>
        <Text style={s.amount}>{formatAmount(item.total)} {item.unit}</Text>
      </View>
      {fill !== null && (
        <View style={s.track}>
          <View style={[s.fill, { width: `${Math.max(fill, 2)}%`, backgroundColor: st.color }]} />
        </View>
      )}
      <View style={s.foot}>
        <StatusTag status={item.status} />
        <Text style={s.sub}>
          {[
            item.pct !== undefined ? t('ui.nutrients.pct', { pct: item.pct.toLocaleString('ko-KR') }) : null,
            showRefs && item.rni !== undefined ? t('ui.nutrients.rni', { rni: `${formatAmount(item.rni)}${item.unit}` }) : null,
            showRefs && item.ul !== undefined ? t('ui.nutrients.ul', { ul: `${formatAmount(item.ul)}${item.unit}` }) : null,
          ].filter(Boolean).join(' · ')}
        </Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 6, paddingVertical: 6 },
  head: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  name: { flex: 1, fontSize: 15, fontWeight: '700', color: colors.text },
  amount: { fontSize: 14, color: colors.text },
  track: { height: 10, borderRadius: 5, backgroundColor: colors.background, overflow: 'hidden' },
  fill: { height: 10, borderRadius: 5 },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  sub: { fontSize: 12, color: colors.textSub },
  tag: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 7, paddingVertical: 2 },
  tagText: { fontSize: 11, fontWeight: '700' },
});
