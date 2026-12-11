// 라벨 글자로 성분표 채우기. 카메라 글자 읽기는 휴대폰 기본 기능(아이폰 '텍스트 스캔', 안드로이드 구글 렌즈)을 쓰고,
// 받은 글자는 기기 안에서만 성분표로 바꾼다. Expo Go에서도 돌아가도록 새 네이티브 모듈은 쓰지 않는다.
import { useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import { StyleSheet, TextInput, View } from 'react-native';
import { Button, Note } from './ui.tsx';
import { colors, nutrients } from '../lib/config.ts';
import { t } from '../lib/copy.ts';
import { parseLabelText, type ParsedLabel } from '../lib/labelText.ts';

export function LabelScan({ onParsed }: { onParsed: (r: ParsedLabel) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [msg, setMsg] = useState('');

  if (!open) return <Button kind="ghost" label={t('ui.scan.open')} onPress={() => { setOpen(true); setMsg(''); }} />;

  const apply = (src: string = text) => {
    const r = parseLabelText(src, nutrients);
    if (!r.ingredients.length) { setMsg(t('ui.scan.none')); return; }
    onParsed(r);
    setText('');
    setOpen(false);
  };

  // 사진 앱에서 복사한 글자를 바로 읽어 성분표로 바꾼다 (휴대폰 안에서만).
  const paste = async () => {
    const copied = await Clipboard.getStringAsync().catch(() => '');
    if (!copied.trim()) { setMsg(t('ui.scan.emptyClipboard')); return; }
    setText(copied);
    apply(copied);
  };

  return (
    <View style={s.box}>
      <Note>{t('ui.scan.hint')}</Note>
      <Note>{t('ui.scan.privacy')}</Note>
      <TextInput
        style={s.input}
        value={text}
        onChangeText={v => {
          // 텍스트 스캔은 글자를 한꺼번에 넣으므로, 크게 늘면 바로 성분표로 바꾼다.
          const jump = v.length - text.length > 20;
          setText(v);
          if (jump) apply(v);
        }}
        autoFocus
        multiline
        placeholder={t('ui.scan.placeholder')}
        placeholderTextColor={colors.textSub}
        autoCorrect={false}
        accessibilityLabel={t('ui.scan.placeholder')}
      />
      {!!msg && <Note>{msg}</Note>}
      <Button label={t('ui.scan.paste')} onPress={paste} />
      <Button kind="ghost" label={t('ui.scan.apply')} onPress={() => apply()} disabled={!text.trim()} />
      <Button kind="ghost" label={t('ui.scan.close')} onPress={() => setOpen(false)} />
    </View>
  );
}


const s = StyleSheet.create({
  box: { gap: 8, padding: 12, borderRadius: 12, backgroundColor: colors.background },
  input: { minHeight: 140, borderWidth: 1, borderColor: colors.milkPeach, borderRadius: 10, padding: 10, fontSize: 14, color: colors.text, backgroundColor: '#FFFFFF', textAlignVertical: 'top' },
});
