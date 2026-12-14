import {
  Barlow_400Regular,
  Barlow_500Medium,
  Barlow_600SemiBold,
  Barlow_700Bold,
  useFonts,
} from '@expo-google-fonts/barlow';
import { BarlowCondensed_600SemiBold, BarlowCondensed_700Bold } from '@expo-google-fonts/barlow-condensed';
import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { Fonts, Palette } from '@/constants/theme';
import { LEGAL_VERSION } from '@/lib/legal';
import { AuthProvider, useAuth } from '@/providers/auth-provider';

SplashScreen.preventAutoHideAsync();

const navigationTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: Palette.overol,
    background: Palette.paper,
    card: Palette.paper,
    text: Palette.ink,
    border: Palette.line,
    notification: Palette.senal,
  },
};

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Barlow_400Regular,
    Barlow_500Medium,
    Barlow_600SemiBold,
    Barlow_700Bold,
    BarlowCondensed_600SemiBold,
    BarlowCondensed_700Bold,
  });

  return (
    <ThemeProvider value={navigationTheme}>
      <AuthProvider>
        <StatusBar style="dark" />
        <RootNavigator fontsLoaded={fontsLoaded} />
      </AuthProvider>
    </ThemeProvider>
  );
}

function RootNavigator({ fontsLoaded }: { fontsLoaded: boolean }) {
  const { status, user } = useAuth();
  const ready = fontsLoaded && status === 'ready';

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  const signedIn = !!user;
  // DNI enviado y email y teléfono confirmados con código. El backend vuelve a exigirlo en cada operación.
  const verified =
    !!user?.identity &&
    !!user.emailVerifiedAt &&
    !!user.phoneVerifiedAt &&
    user.consent?.version === LEGAL_VERSION;
  const member = signedIn && user.role === 'user';
  const reviewer = signedIn && user.role === 'reviewer';
  return (
    <Stack screenOptions={{ headerShown: false }}>
      {/* Sin sesión (o sin verificar) no se puede entrar a ninguna pantalla de (app), ni siquiera por deep link. */}
      <Stack.Protected guard={member && verified}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      {/* Falta el DNI (cuentas viejas) o confirmar el email o el teléfono. */}
      <Stack.Protected guard={member && !verified}>
        <Stack.Screen name="(verify)" />
      </Stack.Protected>
      {/* Panel de revisión: solo cuentas del equipo. El backend vuelve a exigir el rol en cada operación. */}
      <Stack.Protected guard={reviewer}>
        <Stack.Screen name="(review)" />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      {/* Textos legales: públicos, se leen antes de registrarse y desde Cuenta > Legal. */}
      <Stack.Screen
        name="legal/[doc]"
        options={{
          headerShown: true,
          headerShadowVisible: false,
          headerStyle: { backgroundColor: Palette.paper },
          headerTintColor: Palette.overol,
          headerTitleStyle: { fontFamily: Fonts.display, fontSize: 22, color: Palette.ink },
          headerBackButtonDisplayMode: 'minimal',
          title: 'Legal',
        }}
      />
    </Stack>
  );
}
