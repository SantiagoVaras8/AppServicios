import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/text';
import { Fonts, Palette, Radius } from '@/constants/theme';
import { useAction } from '@/hooks/use-api';
import { api } from '@/lib/backend';
import type { AppMode } from '@/lib/types';
import { useSession } from '@/providers/auth-provider';

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

const OPTIONS: { mode: AppMode; label: string; icon: IconName }[] = [
  { mode: 'client', label: 'Pedir servicios', icon: 'account-search-outline' },
  { mode: 'provider', label: 'Trabajar', icon: 'toolbox-outline' },
];

/**
 * El interruptor entre modo cliente y modo prestador.
 * `tone="dark"` es para usarlo sobre el cartel azul del inicio del prestador.
 */
export function ModeSwitch({ tone = 'light' }: { tone?: 'light' | 'dark' }) {
  const router = useRouter();
  const { user } = useSession();
  const change = useAction(api.setMode);
  const dark = tone === 'dark';

  function select(mode: AppMode) {
    if (mode === user.mode || change.pending) return;
    // Sin oficios activos todavía no puede trabajar: lo llevamos a activarlos.
    if (mode === 'provider' && (!user.isProvider || user.trades.length === 0)) {
      router.navigate('/profile');
      return;
    }
    change.run(mode);
  }

  return (
    <View style={styles.wrap}>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel="Modo de la app"
        style={[styles.track, dark ? styles.trackDark : styles.trackLight]}>
        {OPTIONS.map((o) => {
          const selected = user.mode === o.mode;
          const color = selected ? (dark ? Palette.overol : '#FFFFFF') : dark ? '#FFFFFF' : Palette.overol;
          return (
            <Pressable
              key={o.mode}
              accessibilityRole="radio"
              accessibilityState={{ selected, busy: change.pending }}
              accessibilityLabel={`Modo ${o.label.toLowerCase()}`}
              accessibilityHint={
                o.mode === 'provider' && !user.isProvider ? 'Te lleva al perfil para activar tus oficios' : undefined
              }
              onPress={() => select(o.mode)}
              style={({ pressed }) => [
                styles.option,
                selected && (dark ? styles.selectedDark : styles.selectedLight),
                pressed && !selected && { opacity: 0.7 },
              ]}>
              <MaterialCommunityIcons name={o.icon} size={18} color={color} />
              <AppText style={[styles.label, { color }]}>{o.label}</AppText>
            </Pressable>
          );
        })}
      </View>
      {change.error ? (
        <AppText variant="caption" color={dark ? '#FFFFFF' : Palette.danger}>
          {change.error.message}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  track: { flexDirection: 'row', borderRadius: Radius.pill, padding: 4 },
  trackLight: { backgroundColor: Palette.surface, borderWidth: 1, borderColor: Palette.line },
  trackDark: { backgroundColor: 'rgba(255,255,255,0.12)' },
  option: {
    flex: 1,
    minHeight: 44,
    borderRadius: Radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
  },
  selectedLight: { backgroundColor: Palette.overol },
  selectedDark: { backgroundColor: '#FFFFFF' },
  label: { fontFamily: Fonts.semibold, fontSize: 15 },
});
