import { Stack } from 'expo-router';

import { Fonts, Palette } from '@/constants/theme';

export default function VerifyLayout() {
  return (
    <Stack
      screenOptions={{
        headerShadowVisible: false,
        headerStyle: { backgroundColor: Palette.paper },
        headerTitleStyle: { fontFamily: Fonts.display, fontSize: 22, color: Palette.ink },
        headerTintColor: Palette.overol,
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: Palette.paper },
      }}>
      <Stack.Screen name="index" options={{ title: 'Verificá tu cuenta' }} />
      <Stack.Screen name="delete" options={{ title: 'Borrar cuenta' }} />
    </Stack>
  );
}
