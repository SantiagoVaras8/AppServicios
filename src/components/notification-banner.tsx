import { MaterialCommunityIcons } from '@expo/vector-icons';
import { usePathname, useRouter, type Href } from 'expo-router';
import { useEffect, useState, type ComponentProps } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/text';
import { Fonts, MaxContentWidth, Palette, Radius } from '@/constants/theme';
import { useQuery } from '@/hooks/use-api';
import { api } from '@/lib/backend';
import type { AppNotification } from '@/lib/types';
import { useSession } from '@/providers/auth-provider';

const VISIBLE_MS = 6000;

const ICONS: Record<AppNotification['kind'], ComponentProps<typeof MaterialCommunityIcons>['name']> = {
  new_request: 'bell-ring-outline',
  new_offer: 'tag-outline',
  offer_accepted: 'handshake-outline',
  new_message: 'message-text-outline',
  provider_arrived: 'map-marker-check-outline',
};

function routeFor(n: AppNotification): Href {
  switch (n.kind) {
    case 'new_request':
      return `/job/${n.requestId}`;
    case 'new_offer':
      return `/request/${n.requestId}`;
    case 'offer_accepted':
    case 'new_message':
      return `/chat/${n.requestId}`;
    case 'provider_arrived':
      return `/map/${n.requestId}`;
  }
}

/**
 * Aviso in-app que representa la notificación push.
 * Si el usuario ya está mirando la pantalla de ese pedido, no se muestra.
 */
export function NotificationBanner() {
  const { token } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const [since] = useState(() => Date.now());
  const { data } = useQuery(api.listNotifications);
  const latest = data?.find((n) => !n.read && n.createdAt >= since) ?? null;
  const onSameScreen = !!latest && pathname.includes(latest.requestId);
  const shown = latest && !onSameScreen ? latest : null;

  const [offset] = useState(() => new Animated.Value(-160));

  useEffect(() => {
    if (latest && onSameScreen) api.markNotificationsRead(token, { ids: [latest.id] });
  }, [latest, onSameScreen, token]);

  useEffect(() => {
    if (!shown) return;
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (cancelled) return;
      if (reduce) offset.setValue(0);
      else Animated.spring(offset, { toValue: 0, useNativeDriver: false, bounciness: 4 }).start();
    });
    AccessibilityInfo.announceForAccessibility(`${shown.title}. ${shown.body}`);
    const timer = setTimeout(() => {
      api.markNotificationsRead(token, { ids: [shown.id] });
    }, VISIBLE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      offset.setValue(-160);
    };
  }, [shown, offset, token]);

  if (!shown) return null;

  const open = () => {
    api.markNotificationsRead(token, { ids: [shown.id] });
    router.push(routeFor(shown));
  };

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[styles.wrap, { top: insets.top + 8, transform: [{ translateY: offset }] }]}>
      <View style={styles.banner}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${shown.title}. ${shown.body}. Abrir`}
          onPress={open}
          style={({ pressed }) => [styles.content, pressed && { opacity: 0.85 }]}>
          <View style={styles.icon}>
            <MaterialCommunityIcons name={ICONS[shown.kind]} size={22} color={Palette.ink} />
          </View>
          <View style={styles.text}>
            <AppText style={styles.title} numberOfLines={1}>
              {shown.title}
            </AppText>
            <AppText variant="caption" color="#C9D3DF" numberOfLines={2}>
              {shown.body}
            </AppText>
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Descartar aviso"
          hitSlop={12}
          style={styles.close}
          onPress={() => api.markNotificationsRead(token, { ids: [shown.id] })}>
          <MaterialCommunityIcons name="close" size={20} color="#C9D3DF" />
        </Pressable>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 12, right: 12, zIndex: 100, alignItems: 'center' },
  banner: {
    width: '100%',
    maxWidth: MaxContentWidth,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Radius.card,
    backgroundColor: Palette.overol,
  },
  content: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
  close: { padding: 12 },
  icon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: Palette.senal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, gap: 2 },
  title: { fontFamily: Fonts.semibold, fontSize: 15, color: '#FFFFFF' },
});
