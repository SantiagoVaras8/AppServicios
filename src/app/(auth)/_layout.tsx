import { Stack } from 'expo-router';

import { Fonts, Palette } from '@/constants/theme';

export default function AuthLayout() {
  return (
    <Stack
      screenOptions={{
        headerShadowVisible: false,
        headerStyle: { backgroundColor: Palette.paper },
        headerTintColor: Palette.overol,
        headerTitleStyle: { fontFamily: Fonts.display, fontSize: 22, color: Palette.ink },
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: Palette.paper },
      }}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="login" options={{ title: 'Iniciar sesión' }} />
      <Stack.Screen name="register" options={{ title: 'Crear cuenta' }} />
    </Stack>
  );
}
