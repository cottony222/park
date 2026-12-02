// 마스코트 듀 임시 그림 (말랑 듀: 크림색 몸, 우유 피치 테두리, 오른쪽 시계 귀).
// 실제 컷 이미지(마스코트/dew_*.webp)가 준비되면 이 컴포넌트에서 이미지로 바꾼다.
// 경고·임신·면책 화면에서는 mood="neutral"로 작게만 쓴다 (기획서 §34-4-5).
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../lib/config.ts';

type Mood = 'basic' | 'happy' | 'neutral';

export function Dew({ size = 72, mood = 'basic' }: { size?: number; mood?: Mood }) {
  const s = size / 72;
  const eye = { width: 6 * s, height: mood === 'happy' ? 3 * s : 6 * s, borderRadius: 3 * s, backgroundColor: colors.text };
  return (
    <View style={{ width: size, height: size }} accessibilityLabel="마스코트" accessible>
      <View style={[styles.ear, { left: 6 * s, top: 0, width: 20 * s, height: 20 * s, borderRadius: 10 * s, borderWidth: 2 * s }]} />
      <View style={[styles.ear, { right: 6 * s, top: 0, width: 20 * s, height: 20 * s, borderRadius: 10 * s, borderWidth: 2 * s }]}>
        <View style={{ position: 'absolute', left: 8 * s, top: 3 * s, width: 1.5 * s, height: 6 * s, backgroundColor: colors.text }} />
        <View style={{ position: 'absolute', left: 8 * s, top: 8 * s, width: 5 * s, height: 1.5 * s, backgroundColor: colors.text }} />
      </View>
      <View style={[styles.body, { top: 10 * s, width: size, height: size - 10 * s, borderRadius: (size - 10 * s) / 2, borderWidth: 2.5 * s }]}>
        <View style={{ flexDirection: 'row', gap: 16 * s, marginTop: 20 * s }}>
          <View style={eye} />
          <View style={eye} />
        </View>
        {mood !== 'neutral' && (
          <View style={{ width: 12 * s, height: 6 * s, borderBottomLeftRadius: 6 * s, borderBottomRightRadius: 6 * s, borderWidth: 1.5 * s, borderTopWidth: 0, borderColor: colors.text, marginTop: 4 * s }} />
        )}
        {mood === 'neutral' && <View style={{ width: 10 * s, height: 1.5 * s, backgroundColor: colors.text, marginTop: 7 * s }} />}
        <View style={{ position: 'absolute', top: 30 * s, left: 9 * s, width: 10 * s, height: 6 * s, borderRadius: 3 * s, backgroundColor: colors.accentPeach, opacity: 0.45 }} />
        <View style={{ position: 'absolute', top: 30 * s, right: 9 * s, width: 10 * s, height: 6 * s, borderRadius: 3 * s, backgroundColor: colors.accentPeach, opacity: 0.45 }} />
      </View>
    </View>
  );
}

/** 듀 말풍선. 여기에는 dew.* 문구(반말)만 넣는다. */
export function DewSays({ text, mood = 'basic', size = 64 }: { text: string; mood?: Mood; size?: number }) {
  return (
    <View style={styles.row}>
      <Dew size={size} mood={mood} />
      <View style={styles.bubble}>
        <Text style={styles.bubbleText}>{text}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ear: { position: 'absolute', backgroundColor: '#FFFDF9', borderColor: colors.accentPeach, zIndex: 0 },
  body: { position: 'absolute', left: 0, backgroundColor: '#FFFDF9', borderColor: colors.accentPeach, alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  bubble: { flex: 1, backgroundColor: '#FFFFFF', borderRadius: 16, paddingVertical: 10, paddingHorizontal: 14, borderWidth: 1, borderColor: colors.milkPeach },
  bubbleText: { color: colors.text, fontSize: 15, lineHeight: 21 },
});
