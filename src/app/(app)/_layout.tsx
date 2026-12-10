import { Stack } from 'expo-router';
import { View } from 'react-native';

import { LiveLocationSharer } from '@/components/live-location-sharer';
import { NotificationBanner } from '@/components/notification-banner';
import { Fonts, Palette } from '@/constants/theme';

export default function AppLayout() {
  return (
    <View style={{ flex: 1 }}>
      <Stack
        screenOptions={{
          headerShadowVisible: false,
          headerStyle: { backgroundColor: Palette.paper },
          headerTintColor: Palette.overol,
          headerTitleStyle: { fontFamily: Fonts.display, fontSize: 22, color: Palette.ink },
          headerBackButtonDisplayMode: 'minimal',
          contentStyle: { backgroundColor: Palette.paper },
        }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="request/new" options={{ title: 'Pedir servicio', presentation: 'modal' }} />
        <Stack.Screen name="request/[id]" options={{ title: 'Tu pedido' }} />
        <Stack.Screen name="job/[id]" options={{ title: 'Pedido de trabajo' }} />
        <Stack.Screen name="chat/[id]" options={{ title: 'Chat' }} />
        <Stack.Screen name="map/[id]" options={{ title: 'Ubicaciones' }} />
      </Stack>
      <NotificationBanner />
      <LiveLocationSharer />
    </View>
  );
}
