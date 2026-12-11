import { Redirect } from 'expo-router';
import { View } from 'react-native';
import { useStore } from '../lib/store.tsx';

export default function Index() {
  const { ready, data } = useStore();
  if (!ready) return <View />;
  return <Redirect href={data.profile ? '/today' : '/onboarding'} />;
}
