import { Stack } from 'expo-router';

import { Fonts, Palette } from '@/constants/theme';

/** Panel del equipo de revisión. En producción sería un sitio web interno aparte, con su propio acceso. */
export default function ReviewLayout() {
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
      <Stack.Screen name="review/index" options={{ title: 'Solicitudes para trabajar' }} />
      <Stack.Screen name="review/[id]" options={{ title: 'Revisar solicitud' }} />
      <Stack.Screen name="review/outbox" options={{ title: 'Emails y SMS enviados' }} />
      <Stack.Screen name="review/reports" options={{ title: 'Denuncias' }} />
      <Stack.Screen name="review/providers" options={{ title: 'Prestadores' }} />
      <Stack.Screen name="review/provider/[id]" options={{ title: 'Prestador' }} />
    </Stack>
  );
}
