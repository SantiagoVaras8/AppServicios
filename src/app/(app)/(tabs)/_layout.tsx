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
 * - Cliente: Inicio (servicios), Pedidos, Perfil.
 * - Prestador: Inicio (pedidos que llegan), Trabajos, Perfil.
 */
export default function TabsLayout() {
  const { user } = useSession();
  const isProvider = user.mode === 'provider';
  const { data: notifications } = useQuery(api.listNotifications);
  const unread = notifications?.filter((n) => !n.read) ?? [];
  const requestBadge = unread.filter((n) => n.kind === 'new_offer').length;
  const homeBadge = isProvider ? unread.filter((n) => n.kind === 'new_request').length : 0;
  const jobsBadge = unread.filter((n) => n.kind === 'offer_accepted').length;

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
        <Tabs.Screen
          name="requests"
          options={{
            title: 'Mis pedidos',
            tabBarLabel: 'Pedidos',
            tabBarIcon: icon('clipboard-text-outline'),
            tabBarBadge: requestBadge || undefined,
          }}
        />
      </Tabs.Protected>
      <Tabs.Protected guard={isProvider}>
        <Tabs.Screen
          name="jobs"
          options={{
            title: 'Mis trabajos',
            tabBarLabel: 'Trabajos',
            tabBarIcon: icon('toolbox-outline'),
            tabBarBadge: jobsBadge || undefined,
          }}
        />
      </Tabs.Protected>
      <Tabs.Screen name="profile" options={{ title: 'Perfil', tabBarIcon: icon('account-circle-outline') }} />
    </Tabs>
  );
}
