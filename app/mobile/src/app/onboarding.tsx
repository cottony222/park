// 시작 동의(만 15세 이상, 면책)와 기본 정보. ?edit=1이면 기본 정보만 고친다.
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Screen, Title, Label, Note, Card, Button, Chip, ChipRow } from '../components/ui.tsx';
import { Dew, DewSays } from '../components/Dew.tsx';
import { useStore } from '../lib/store.tsx';
import { t } from '../lib/copy.ts';
import { colors, options } from '../lib/config.ts';
import { needsPregnancyQuestion } from '../lib/logic.ts';
import type { AgeBand, Pregnancy, Sex } from '../lib/types.ts';

export default function Onboarding() {
  const { edit } = useLocalSearchParams<{ edit?: string }>();
  const { data, update } = useStore();
  const router = useRouter();
  const [step, setStep] = useState<'consent' | 'profile'>(edit ? 'profile' : 'consent');
  const [age15, setAge15] = useState(false);
  const [disclaimer, setDisclaimer] = useState(false);
  const [sex, setSex] = useState<Sex | undefined>(data.profile?.sex);
  const [ageBand, setAgeBand] = useState<AgeBand | undefined>(data.profile?.ageBand);
  const [pregnancy, setPregnancy] = useState<Pregnancy | undefined>(
    data.profile?.pregnancy === 'not_asked' ? undefined : data.profile?.pregnancy,
  );
  const [error, setError] = useState('');

  const askPregnancy = needsPregnancyQuestion(sex, ageBand, options.pregnancy.askWhen.ageBand);

  if (step === 'consent') {
    return (
      <Screen>
        <View style={{ alignItems: 'center', marginTop: 24 }}>
          <Dew size={110} mood="happy" />
        </View>
        <Title>{t('ui.onboarding.title')}</Title>
        <DewSays text={t('dew.onboarding.hello')} size={48} />
        <Card>
          <Text style={s.noticeTitle}>{t('notice.disclaimer.title')}</Text>
          <Text style={s.noticeBody}>{t('notice.disclaimer.body')}</Text>
          <Check label={t('notice.disclaimer.agree')} on={disclaimer} onPress={() => setDisclaimer(v => !v)} />
        </Card>
        <Card>
          <Check label={t('ui.onboarding.ageCheck')} on={age15} onPress={() => setAge15(v => !v)} />
          <Note>{t('ui.onboarding.ageBlocked')}</Note>
        </Card>
        {!!error && <Note tone="error">{error}</Note>}
        <Button
          label={t('ui.onboarding.next')}
          onPress={() => {
            if (!age15) return setError(t('ui.onboarding.ageRequired'));
            if (!disclaimer) return setError(t('notice.disclaimer.title'));
            setError('');
            setStep('profile');
          }}
        />
      </Screen>
    );
  }

  const saveProfile = () => {
    if (!sex || !ageBand) return setError(t('ui.profile.required'));
    if (askPregnancy && !pregnancy) return setError(t('ui.profile.pregnancyRequired'));
    update(d => ({
      ...d,
      profile: {
        ageConfirmed15: true,
        disclaimerAcceptedAt: d.profile?.disclaimerAcceptedAt ?? new Date().toISOString(),
        sex,
        ageBand,
        pregnancy: askPregnancy ? pregnancy! : 'not_asked',
      },
    }));
    if (edit) router.back();
    else router.replace('/today');
  };

  return (
    <Screen>
      <Title>{t('ui.profile.title')}</Title>
      <DewSays text={t('dew.privacy')} size={48} />
      <Card>
        <Label>{t('ui.profile.sex')}</Label>
        <ChipRow>
          {options.sex.map(o => <Chip key={o.id} label={o.label} selected={sex === o.id} onPress={() => setSex(o.id as Sex)} />)}
        </ChipRow>
        <Label>{t('ui.profile.ageBand')}</Label>
        <ChipRow>
          {options.ageBand.map(o => <Chip key={o.id} label={o.label} selected={ageBand === o.id} onPress={() => setAgeBand(o.id as AgeBand)} />)}
        </ChipRow>
        {askPregnancy && (
          <>
            <Label>{t('ui.profile.pregnancy')}</Label>
            <ChipRow>
              {options.pregnancy.options.map(o => (
                <Chip key={o.id} label={o.label} selected={pregnancy === o.id} onPress={() => setPregnancy(o.id as Pregnancy)} />
              ))}
            </ChipRow>
            {pregnancy && pregnancy !== 'none' && (
              <View style={s.calm}>
                <Dew size={28} mood="neutral" />
                <Text style={s.calmText}>{t('notice.pregnancy.saved')}</Text>
              </View>
            )}
          </>
        )}
      </Card>
      <Note>{t('ui.profile.storageNote')}</Note>
      {!!error && <Note tone="error">{error}</Note>}
      <Button label={edit ? t('ui.profile.save') : t('ui.onboarding.start')} onPress={saveProfile} />
    </Screen>
  );
}

function Check({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} onPress={onPress} style={s.check}>
      <View style={[s.box, on && s.boxOn]}>{on && <Text style={s.tick}>✓</Text>}</View>
      <Text style={s.checkLabel}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  noticeTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  noticeBody: { fontSize: 14, lineHeight: 21, color: colors.text },
  check: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: colors.accentPeach, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.milkPeach },
  tick: { color: colors.text, fontWeight: '800' },
  checkLabel: { fontSize: 15, color: colors.text, fontWeight: '600' },
  calm: { flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: colors.background, borderRadius: 12, padding: 10 },
  calmText: { flex: 1, fontSize: 13, lineHeight: 19, color: colors.text },
});
