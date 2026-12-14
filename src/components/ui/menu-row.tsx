import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ComponentProps, ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Fonts, Palette, Radius, Spacing } from '@/constants/theme';

import { AppText } from './text';

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

type Props = {
  icon: IconName;
  title: string;
  subtitle?: string;
  onPress?: () => void;
  /** Etiqueta a la derecha (p. ej. "Activo", "Próximamente") */
  badge?: string;
  badgeTone?: 'ok' | 'muted' | 'accent';
  /** Sin acción todavía: se ve apagada y no se puede tocar */
  disabled?: boolean;
  /** Resalta la fila (la de generar ganancias) */
  highlight?: boolean;
};

const BADGE_TONES = {
  ok: { bg: Palette.okSoft, fg: Palette.ok },
  muted: { bg: Palette.paper, fg: Palette.muted },
  accent: { bg: Palette.senalSoft, fg: '#9A3A0B' },
};

export function MenuRow({ icon, title, subtitle, onPress, badge, badgeTone = 'muted', disabled, highlight }: Props) {
  const tone = BADGE_TONES[badgeTone];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[title, subtitle, badge].filter(Boolean).join('. ')}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled || !onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed, disabled && styles.disabled]}>
      <View style={[styles.icon, highlight && styles.iconHighlight]}>
        <MaterialCommunityIcons name={icon} size={22} color={highlight ? '#FFFFFF' : Palette.overol} />
      </View>
      <View style={styles.text}>
        <AppText style={styles.title}>{title}</AppText>
        {subtitle ? (
          <AppText variant="caption" numberOfLines={2}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {badge ? (
        <View style={[styles.badge, { backgroundColor: tone.bg }]}>
          <AppText style={[styles.badgeText, { color: tone.fg }]}>{badge}</AppText>
        </View>
      ) : null}
      {disabled ? null : <MaterialCommunityIcons name="chevron-right" size={22} color={Palette.muted} />}
    </Pressable>
  );
}

/** Agrupa filas en una tarjeta con divisores, con un título opcional arriba. */
export function MenuGroup({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      {title ? (
        <AppText variant="label" color={Palette.muted} style={styles.groupTitle}>
          {title.toUpperCase()}
        </AppText>
      ) : null}
      <View style={styles.card}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.sm },
  groupTitle: { letterSpacing: 0.8, fontSize: 13 },
  card: {
    backgroundColor: Palette.surface,
    borderRadius: Radius.card,
    borderWidth: 1,
    borderColor: Palette.line,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 64,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Palette.line,
  },
  pressed: { backgroundColor: Palette.paper },
  disabled: { opacity: 0.55 },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.overolSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconHighlight: { backgroundColor: Palette.senal },
  text: { flex: 1, gap: 2 },
  title: { fontFamily: Fonts.semibold, fontSize: 16, color: Palette.ink },
  badge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: Radius.pill },
  badgeText: { fontFamily: Fonts.semibold, fontSize: 12 },
});
