import { Redirect, Tabs } from 'expo-router';
import { Text } from 'react-native';
import { useStore } from '../../lib/store.tsx';
import { colors } from '../../lib/config.ts';
import { t } from '../../lib/copy.ts';

const icon = (ch: string) => ({ color }: { color: import('react-native').ColorValue }) => <Text style={{ color, fontSize: 18 }}>{ch}</Text>;

export default function TabsLayout() {
  const { ready, data } = useStore();
  if (ready && !data.profile) return <Redirect href="/onboarding" />;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.text,
        tabBarInactiveTintColor: colors.textSub,
        tabBarStyle: { backgroundColor: '#FFFFFF', borderTopColor: colors.milkPeach },
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen name="today" options={{ title: t('ui.tabs.today'), tabBarIcon: icon('☀') }} />
      <Tabs.Screen name="supplements" options={{ title: t('ui.tabs.supplements'), tabBarIcon: icon('▤') }} />
      <Tabs.Screen name="settings" options={{ title: t('ui.tabs.settings'), tabBarIcon: icon('⚙') }} />
    </Tabs>
  );
}
