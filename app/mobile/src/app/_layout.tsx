import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StoreProvider } from '../lib/store.tsx';
import { colors } from '../lib/config.ts';
import { t } from '../lib/copy.ts';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <StatusBar style="dark" />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.background },
            headerStyle: { backgroundColor: colors.background },
            headerTintColor: colors.text,
            headerBackTitle: t('ui.cancel'),
          }}
        >
          <Stack.Screen name="supplement/[id]" options={{ headerShown: true, title: t('ui.supplement.addTitle'), presentation: 'modal' }} />
          <Stack.Screen name="supplement/info/[id]" options={{ headerShown: true, title: '' }} />
          <Stack.Screen name="nutrients" options={{ headerShown: true, title: t('ui.nutrients.title') }} />
        </Stack>
      </StoreProvider>
    </SafeAreaProvider>
  );
}
