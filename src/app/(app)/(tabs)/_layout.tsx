import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Tabs } from 'expo-router/js-tabs';
import type { ComponentProps } from 'react';
import type { ColorValue } from 'react-native';

import { Fonts, Palette } from '@/constants/theme';
import { useQuery } from '@/hooks/use-api';
import { api } from '@/lib/backend';
import { useSession } from '@/providers/auth-provider';

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

function icon(name: IconName) {
  return function TabIcon({ color, size }: { color: ColorValue; size: number }) {
    return <MaterialCommunityIcons name={name} size={size} color={color as string} />;
  };
}

/**
 * Pestañas según el modo:
 * - Cliente (como entra todo el mundo): Inicio, Servicios, Actividad (sus pedidos), Cuenta.
 * - Trabajando (se entra desde Cuenta > Ofrecer servicios): Inicio (pedidos que llegan), Actividad (ofertas y trabajos), Cuenta.
 */
export default function TabsLayout() {
  const { user } = useSession();
  const isProvider = user.mode === 'provider';
  const { data: notifications } = useQuery(api.listNotifications);
  const unread = notifications?.filter((n) => !n.read) ?? [];
  const homeBadge = isProvider ? unread.filter((n) => n.kind === 'new_request').length : 0;
  const activityBadge = unread.filter((n) => n.kind === (isProvider ? 'offer_accepted' : 'new_offer')).length;

  return (
    <Tabs
      screenOptions={{
        headerShadowVisible: false,
        headerStyle: { backgroundColor: Palette.paper },
        headerTitleStyle: { fontFamily: Fonts.display, fontSize: 26, color: Palette.ink },
        headerTitleAlign: 'left',
        tabBarActiveTintColor: Palette.overol,
        tabBarInactiveTintColor: Palette.muted,
        tabBarLabelStyle: { fontFamily: Fonts.medium, fontSize: 12 },
        tabBarStyle: { backgroundColor: Palette.surface, borderTopColor: Palette.line },
        tabBarBadgeStyle: { backgroundColor: Palette.senal, color: Palette.ink, fontFamily: Fonts.semibold },
        sceneStyle: { backgroundColor: Palette.paper },
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: 'Inicio',
          headerShown: false,
          tabBarIcon: icon('home-variant-outline'),
          tabBarBadge: homeBadge || undefined,
        }}
      />
      <Tabs.Protected guard={!isProvider}>
        <Tabs.Screen name="services" options={{ title: 'Servicios', tabBarIcon: icon('view-grid-outline') }} />
      </Tabs.Protected>
      <Tabs.Screen
        name="activity"
        options={{
          title: isProvider ? 'Tus trabajos' : 'Tus pedidos',
          tabBarLabel: 'Actividad',
          tabBarIcon: icon(isProvider ? 'toolbox-outline' : 'clipboard-text-outline'),
          tabBarBadge: activityBadge || undefined,
        }}
      />
      <Tabs.Screen name="account" options={{ title: 'Cuenta', tabBarIcon: icon('account-circle-outline') }} />
    </Tabs>
  );
}
