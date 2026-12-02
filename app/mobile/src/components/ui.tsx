import type { ReactNode } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '../lib/config.ts';

export function Screen({ children, scroll = true, floating }: { children: ReactNode; scroll?: boolean; floating?: ReactNode }) {
  const content = [styles.content, floating ? { paddingBottom: 100 } : null];
  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      {scroll ? <ScrollView contentContainerStyle={content} keyboardShouldPersistTaps="handled">{children}</ScrollView> : <View style={content}>{children}</View>}
      {floating}
    </SafeAreaView>
  );
}

export function Title({ children }: { children: ReactNode }) {
  return <Text style={styles.title}>{children}</Text>;
}

export function Label({ children }: { children: ReactNode }) {
  return <Text style={styles.label}>{children}</Text>;
}

export function Note({ children, tone = 'sub' }: { children: ReactNode; tone?: 'sub' | 'error' }) {
  return <Text style={[styles.note, tone === 'error' && { color: colors.statusCheck }]}>{children}</Text>;
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Button({ label, onPress, kind = 'primary', disabled }: { label: string; onPress: () => void; kind?: 'primary' | 'ghost' | 'danger'; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.button, kind === 'ghost' && styles.ghost, kind === 'danger' && styles.danger, (pressed || disabled) && { opacity: 0.6 }]}
    >
      <Text style={[styles.buttonText, kind === 'danger' && { color: colors.statusCheck }]}>{label}</Text>
    </Pressable>
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={[styles.chip, selected && styles.chipOn]}
    >
      <Text style={[styles.chipText, selected && { fontWeight: '700' }]}>{selected ? '✓ ' : ''}{label}</Text>
    </Pressable>
  );
}

export function ChipRow({ children }: { children: ReactNode }) {
  return <View style={styles.chipRow}>{children}</View>;
}

/** 확인 창. 웹에서는 브라우저 확인 창을 쓴다. */
export function confirmAsk(message: string, okLabel: string, cancelLabel: string): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(globalThis.confirm?.(message) ?? false);
  return new Promise(resolve => {
    Alert.alert('', message, [
      { text: cancelLabel, style: 'cancel', onPress: () => resolve(false) },
      { text: okLabel, style: 'destructive', onPress: () => resolve(true) },
    ]);
  });
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 16, paddingBottom: 40 },
  title: { fontSize: 24, fontWeight: '800', color: colors.text },
  label: { fontSize: 15, fontWeight: '700', color: colors.text },
  note: { fontSize: 13, lineHeight: 19, color: colors.textSub },
  card: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 16, gap: 10, borderWidth: 1, borderColor: colors.milkPeach },
  button: { backgroundColor: colors.accentPeach, borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
  ghost: { backgroundColor: colors.milkPeach },
  danger: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: colors.statusCheck },
  // 피치 버튼 위에는 흰 글자 대신 진한 갈색 (기획서 §34-2)
  buttonText: { fontSize: 16, fontWeight: '700', color: colors.text },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 9, paddingHorizontal: 14, borderRadius: 20, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: colors.milkPeach },
  chipOn: { backgroundColor: colors.milkPeach, borderColor: colors.accentPeach },
  chipText: { fontSize: 14, color: colors.text },
});

/** 화면 오른쪽 아래에 떠 있는 + 버튼 */
export function Fab({ onPress, label }: { onPress: () => void; label: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [fabStyles.fab, pressed && { opacity: 0.8 }]}>
      <Text style={fabStyles.plus}>＋</Text>
    </Pressable>
  );
}

const fabStyles = StyleSheet.create({
  fab: {
    position: 'absolute', right: 20, bottom: 20, width: 60, height: 60, borderRadius: 30,
    backgroundColor: colors.accentPeach, alignItems: 'center', justifyContent: 'center',
    shadowColor: '#4A3228', shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 5,
  },
  plus: { fontSize: 30, lineHeight: 34, color: colors.text, fontWeight: '700' },
});
